"""Provider behaviour against fake servers. Nothing here contacts a real service."""

import json
import os
import time
import unittest
from unittest import mock

import support
from support import FakeServer, sse

import app as app_mod
from db import get_connection
from long_lecture import with_retry
from providers import bedrock, chatgpt_auth, endpoints, store
from providers.base import ChatRequest, ChatResult, ProviderError, redact
from providers.chatgpt import ChatGPTAdapter
from providers.registry import SPECS, complete, own_config, stream

HOST = {"Host": "localhost"}
ASK = ChatRequest("Be brief.", "Hello")


def run_stream(provider, cfg, req=ASK):
    result = ChatResult()
    return "".join(stream(provider, cfg, req, result)), result


class Library(unittest.TestCase):
    """Starts each test with empty provider settings."""

    def setUp(self):
        conn = get_connection()
        conn.execute("DELETE FROM settings WHERE key IN ('providers', 'provider_status', 'active_provider')")
        conn.commit()
        conn.close()
        bedrock.set_temporary_credentials("", "", "")
        self.web = app_mod.app.test_client()

    def call(self, method, path, body=None):
        return self.web.open(path, method=method, json=body, headers=HOST)

    def provider(self, name):
        rows = self.call("GET", "/api/providers").json["providers"]
        return next(p for p in rows if p["id"] == name)


class EndpointTest(unittest.TestCase):
    def classify(self, url, *addresses):
        with mock.patch.object(endpoints, "_resolve", return_value=list(addresses)):
            return endpoints.classify(url)

    def test_places(self):
        self.assertEqual(self.classify("http://localhost:11434", "127.0.0.1", "::1"), "computer")
        self.assertEqual(self.classify("http://box.lan:8000", "192.168.1.9"), "network")
        self.assertEqual(self.classify("https://models.example.com", "93.184.216.34"), "cloud")

    def test_refuses_unsafe_addresses(self):
        bad = [
            ("file:///etc/passwd", "127.0.0.1"),
            ("http://user:pass@localhost", "127.0.0.1"),
            ("http://169.254.169.254/latest", "169.254.169.254"),
            ("http://metadata.example.com", "169.254.169.254"),
            ("http://[::ffff:169.254.169.254]", "::ffff:169.254.169.254"),
            ("http://0.0.0.0:11434", "0.0.0.0"),
            ("http://models.example.com", "93.184.216.34"),
            ("https://mixed.example.com", "127.0.0.1", "169.254.169.254"),
        ]
        for url, *addresses in bad:
            with self.subTest(url), self.assertRaises(ProviderError):
                self.classify(url, *addresses)

    def test_a_name_with_any_public_address_is_cloud(self):
        self.assertEqual(self.classify("https://mixed.example.com", "127.0.0.1", "93.184.216.34"), "cloud")

    def test_redirects_are_not_followed(self):
        with FakeServer({"/v1/models": (302, "", {"Location": "http://169.254.169.254/"})}) as fake:
            with self.assertRaises(ProviderError) as caught:
                SPECS["custom"].adapter.list_models({"base_url": f"{fake.url}/v1"})
        self.assertEqual(caught.exception.code, "bad_endpoint")
        self.assertEqual(len(fake.seen), 1)


class CompatibleServerTest(unittest.TestCase):
    def cfg(self, fake, **extra):
        return {"base_url": f"{fake.url}/v1", "model": "m", "api_key": "secret-key-123456", **extra}

    def test_complete_and_truncation(self):
        body = {"model": "m-1", "choices": [{"message": {"content": " Salam "}, "finish_reason": "length"}]}
        with FakeServer({"/v1/chat/completions": (200, body)}) as fake:
            result = complete("custom", self.cfg(fake), ASK)
        self.assertEqual((result.text, result.truncated, result.model), ("Salam", True, "m-1"))
        self.assertEqual(fake.seen[0]["headers"]["Authorization"], "Bearer secret-key-123456")

    def test_stream_keeps_arabic_and_skips_comments(self):
        text = ": waiting\n\n" + sse({"choices": [{"delta": {"content": "بسم "}}]},
                                     {"choices": [{"delta": {"content": "الله"}}]}, "[DONE]")
        with FakeServer({"/v1/chat/completions": (200, text)}) as fake:
            self.assertEqual(run_stream("custom", self.cfg(fake))[0], "بسم الله")

    def test_stream_error_part_way(self):
        text = sse({"choices": [{"delta": {"content": "Half"}}]}, {"error": {"message": "overloaded"}})
        with FakeServer({"/v1/chat/completions": (200, text)}) as fake, self.assertRaises(ProviderError) as caught:
            run_stream("custom", self.cfg(fake))
        self.assertEqual(caught.exception.code, "interrupted")

    def test_errors_are_plain_and_hide_the_key(self):
        cases = {401: "invalid_credentials", 402: "quota_exhausted", 403: "forbidden", 404: "model_not_found",
                 429: "rate_limited", 500: "provider_down"}
        for status, code in cases.items():
            body = {"error": {"message": "bad key secret-key-123456"}}
            with self.subTest(status), FakeServer({"/v1/chat/completions": (status, body)}) as fake:
                with self.assertRaises(ProviderError) as caught:
                    complete("custom", self.cfg(fake), ASK)
                self.assertEqual(caught.exception.code, code)
                self.assertNotIn("secret-key", json.dumps(caught.exception.to_dict()))

    def test_retries_once_without_a_refused_parameter(self):
        adapter = type(SPECS["custom"].adapter)("Test", needs_key=False)
        body = {"error": {"message": "Unsupported value: 'temperature' does not support 0.2"}}
        with FakeServer({"/v1/chat/completions": (400, body)}) as fake:
            with self.assertRaises(ProviderError):
                adapter.complete(self.cfg(fake), ASK)
        self.assertIn("temperature", fake.seen[0]["json"])
        self.assertNotIn("temperature", fake.seen[1]["json"])
        self.assertEqual(len(fake.seen), 2)

    def test_only_retryable_failures_are_retried(self):
        for retryable, expected in ((True, 3), (False, 1)):
            calls = []

            def fail():
                calls.append(1)
                raise ProviderError("x", "x", retryable=retryable)

            with self.assertRaises(ProviderError):
                with_retry(fail, base_delay=0)
            self.assertEqual(len(calls), expected)


class OpenRouterFreeTest(Library):
    def test_paid_model_is_never_sent_in_free_mode(self):
        with FakeServer({}) as fake:
            cfg = {"base_url": f"{fake.url}/v1", "api_key": "k" * 20, "model": "openai/gpt-x", "free_only": True}
            for ask in (lambda: complete("openrouter", cfg, ASK), lambda: run_stream("openrouter", cfg)):
                with self.assertRaises(ProviderError) as caught:
                    ask()
                self.assertEqual(caught.exception.code, "paid_blocked")
        self.assertEqual(fake.seen, [])

    def test_free_request_names_one_model_and_no_fallback(self):
        body = {"model": "some/model:free", "choices": [{"message": {"content": "ok"}}]}
        with FakeServer({"/v1/chat/completions": (200, body)}) as fake:
            cfg = {"base_url": f"{fake.url}/v1", "api_key": "k" * 20}
            result = complete("openrouter", cfg, ASK)
        sent = fake.seen[0]["json"]
        self.assertEqual(sent["model"], "openrouter/free")
        self.assertFalse({"models", "route", "provider"} & set(sent))
        self.assertEqual(result.model, "some/model:free")

    def test_free_limit_does_not_switch_model(self):
        with FakeServer({"/v1/chat/completions": (429, {"error": {"message": "daily limit"}})}) as fake:
            with self.assertRaises(ProviderError) as caught:
                complete("openrouter", {"base_url": f"{fake.url}/v1", "api_key": "k" * 20}, ASK)
        self.assertEqual(caught.exception.code, "rate_limited")
        self.assertEqual(len(fake.seen), 1)

    def test_existing_choices_survive(self):
        old = store.with_defaults({"openrouter": {"model": store.OLD_FREE_DEFAULT, "api_key": "k"}})["openrouter"]
        self.assertEqual((old["model"], old["free_only"]), ("openrouter/free", True))
        paid = store.with_defaults({"openrouter": {"model": "openai/gpt-x", "api_key": "k"}})["openrouter"]
        self.assertEqual((paid["model"], paid["free_only"]), ("openai/gpt-x", False))


class LocalServerTest(unittest.TestCase):
    def routes(self, **extra):
        return {
            "/api/version": (200, {"version": "0.20.0"}),
            "/api/tags": (200, {"models": [{"name": "small:latest", "size": 2e9},
                                            {"name": "big-cloud", "remote_host": "https://ollama.com"}]}),
            "/api/ps": (200, {"models": []}),
            "/api/show": (200, {"model_info": {"llama.context_length": 8192}}),
            "/api/chat": (200, '{"message":{"content":"Sal"}}\n{"message":{"content":"am"},"done":true,"done_reason":"stop"}\n'),
            **extra,
        }

    def test_ollama_answers_with_enough_context(self):
        with FakeServer(self.routes()) as fake:
            result = complete("ollama", {"base_url": f"{fake.url}/v1", "model": "small:latest"},
                              ChatRequest("s", "x" * 12000, max_tokens=1000))
        self.assertEqual(result.text, "Salam")
        sent = next(r for r in fake.seen if r["path"] == "/api/chat")["json"]
        self.assertGreaterEqual(sent["options"]["num_ctx"], 12000 / 2.5)

    def test_ollama_refuses_rather_than_cutting_text(self):
        with FakeServer(self.routes()) as fake, self.assertRaises(ProviderError) as caught:
            complete("ollama", {"base_url": fake.url, "model": "small:latest"}, ChatRequest("s", "x" * 90000))
        self.assertEqual(caught.exception.code, "context_too_long")

    def test_cloud_model_is_not_used_as_local(self):
        cfg = {"model": "big", "allow_remote": False}
        remote = {"/api/show": (200, {"remote_host": "https://ollama.com", "model_info": {}})}
        with FakeServer(self.routes(**remote)) as fake:
            with self.assertRaises(ProviderError) as caught:
                complete("ollama", {**cfg, "base_url": fake.url}, ASK)
            self.assertEqual(caught.exception.code, "not_local")
            self.assertNotIn("/api/chat", [r["path"] for r in fake.seen])
            allowed = complete("ollama", {**cfg, "base_url": fake.url, "allow_remote": True}, ASK)
        self.assertEqual(allowed.text, "Salam")

    def test_public_address_is_refused_for_local_providers(self):
        with mock.patch.object(endpoints, "_resolve", return_value=["93.184.216.34"]):
            for name in ("ollama", "lmstudio", "llamacpp", "vllm"):
                with self.subTest(name), self.assertRaises(ProviderError) as caught:
                    complete(name, {"base_url": "https://models.example.com", "model": "m"}, ASK)
                self.assertEqual(caught.exception.code, "not_local")

    def test_states(self):
        check = SPECS["ollama"].adapter.check
        with FakeServer(self.routes()) as fake:
            self.assertEqual(check({"base_url": fake.url, "model": "small"}).state, "ready")
            self.assertIn("not installed", check({"base_url": fake.url, "model": "other"}).message)
            self.assertIn("not on this computer", check({"base_url": fake.url, "model": "big-cloud"}).message)
        with FakeServer(self.routes(**{"/api/tags": (200, {"models": []})})) as fake:
            self.assertIn("no models", check({"base_url": fake.url, "model": "small"}).message)
        with self.assertRaises(ProviderError) as caught:
            check({"base_url": fake.url, "model": "small"})  # The server has stopped.
        self.assertEqual(caught.exception.code, "not_running")

    def test_lm_studio_reports_unloaded_model(self):
        routes = {"/v1/models": (200, {"data": [{"id": "q"}, {"id": "text-embed"}]}),
                  "/api/v0/models": (200, {"data": [{"id": "q", "state": "not-loaded", "max_context_length": 4096}]})}
        with FakeServer(routes) as fake:
            cfg = {"base_url": fake.url, "model": "q"}
            models = SPECS["lmstudio"].adapter.list_models(cfg)
            self.assertEqual([(m.id, m.loaded, m.context) for m in models], [("q", False, 4096)])
            self.assertIn("slow", SPECS["lmstudio"].adapter.check(cfg).message)

    def test_llamacpp_still_loading(self):
        with FakeServer({"/health": (503, {"error": {"message": "Loading model"}})}) as fake:
            result = SPECS["llamacpp"].adapter.check({"base_url": fake.url, "model": "m"})
        self.assertEqual(result.state, "attention")


class AnthropicTest(unittest.TestCase):
    def test_subscription_token_is_refused(self):
        with self.assertRaises(ProviderError) as caught:
            complete("anthropic", {"api_key": "sk-ant-oat01-abcdef", "model": "m"}, ASK)
        self.assertEqual(caught.exception.code, "subscription_token")

    def test_stream(self):
        text = sse({"type": "content_block_delta", "delta": {"type": "thinking_delta", "thinking": "hmm"}},
                   {"type": "content_block_delta", "delta": {"type": "text_delta", "text": "Salam"}},
                   {"type": "message_delta", "delta": {"stop_reason": "max_tokens"}})
        with FakeServer({"/messages": (200, text)}) as fake, mock.patch("providers.anthropic.URL", fake.url):
            answer, result = run_stream("anthropic", {"api_key": "sk-ant-api-1", "model": "m"})
        self.assertEqual((answer, result.truncated), ("Salam", True))
        self.assertNotIn("temperature", fake.seen[0]["json"])


class GeminiTest(unittest.TestCase):
    def test_key_is_not_in_the_address(self):
        body = {"candidates": [{"content": {"parts": [{"text": "Salam"}]}, "finishReason": "MAX_TOKENS"}]}
        with FakeServer({"/models/g:generateContent": (200, body)}) as fake:
            result = complete("gemini", {"base_url": fake.url, "api_key": "AIzaSecretSecret", "model": "g"}, ASK)
        self.assertEqual((result.text, result.truncated), ("Salam", True))
        self.assertNotIn("AIza", fake.seen[0]["path"])


def aws_error(code, message="", name="ClientError"):
    from botocore.exceptions import ClientError

    return ClientError({"Error": {"Code": code, "Message": message}}, "Converse")


class BedrockTest(unittest.TestCase):
    CFG = {"region": "eu-west-1", "auth": "default", "model": "eu.anthropic.claude-x"}

    def test_errors_tell_sign_in_from_permission(self):
        cases = [
            (aws_error("UnrecognizedClientException"), "invalid_credentials"),
            (aws_error("ExpiredTokenException"), "expired_credentials"),
            (aws_error("AccessDeniedException", "not authorized to perform: bedrock:InvokeModel"), "forbidden"),
            (aws_error("AccessDeniedException", "aws-marketplace actions"), "model_access"),
            (aws_error("ThrottlingException", "Too many requests"), "rate_limited"),
            (aws_error("ThrottlingException", "Too many tokens per day"), "quota_exhausted"),
            (aws_error("ServiceQuotaExceededException"), "quota_exhausted"),
            (aws_error("ValidationException", "with on-demand throughput isn't supported"), "needs_inference_profile"),
            (aws_error("ValidationException", "The provided model identifier is invalid."), "model_not_found"),
        ]
        for error, code in cases:
            with self.subTest(code):
                self.assertEqual(bedrock.translate(error, self.CFG).code, code)

    def test_no_sign_in(self):
        with self.assertRaises(ProviderError) as caught:
            complete("bedrock", self.CFG, ASK)
        self.assertEqual(caught.exception.code, "missing_credentials")

    def test_missing_profile(self):
        with self.assertRaises(ProviderError) as caught:
            complete("bedrock", {**self.CFG, "auth": "profile", "profile": "nope"}, ASK)
        self.assertIn("nope", caught.exception.message)

    def test_converse_through_the_real_sdk(self):
        bedrock.set_temporary_credentials("ASIATESTTESTTEST", "secret", "token")
        cfg = {**self.CFG, "auth": "temporary"}
        client = bedrock._client(cfg, "bedrock-runtime")
        from botocore.stub import Stubber

        with Stubber(client) as stub, mock.patch.object(bedrock, "_client", return_value=client):
            stub.add_response("converse", {
                "output": {"message": {"role": "assistant", "content": [{"text": "Salam"}]}},
                "stopReason": "end_turn", "usage": {"inputTokens": 1, "outputTokens": 1, "totalTokens": 2},
                "metrics": {"latencyMs": 1},
            }, {"modelId": cfg["model"], "system": [{"text": "Be brief."}],
                "messages": [{"role": "user", "content": [{"text": "Hello"}]}],
                "inferenceConfig": {"maxTokens": 8192}})
            self.assertEqual(complete("bedrock", cfg, ASK).text, "Salam")

    def test_stream(self):
        client = mock.Mock()
        client.converse_stream.return_value = {"stream": [
            {"contentBlockDelta": {"delta": {"text": "Sal"}}}, {"contentBlockDelta": {"delta": {"text": "am"}}},
            {"messageStop": {"stopReason": "max_tokens"}}]}
        with mock.patch.object(bedrock, "_client", return_value=client):
            answer, result = run_stream("bedrock", self.CFG)
        self.assertEqual((answer, result.truncated), ("Salam", True))

    def test_api_key_stays_with_its_own_client(self):
        body = {"output": {"message": {"role": "assistant", "content": [{"text": "Salam"}]}}, "stopReason": "end_turn"}
        with FakeServer({"/model/m/converse": (200, body)}) as fake, \
                mock.patch.dict(os.environ, {"AWS_ENDPOINT_URL_BEDROCK_RUNTIME": fake.url}):
            cfg = {**self.CFG, "auth": "api_key", "api_key": "ABSKtest1234567890", "model": "m"}
            self.assertEqual(complete("bedrock", cfg, ASK).text, "Salam")
        self.assertEqual(fake.seen[0]["headers"]["Authorization"], "Bearer ABSKtest1234567890")
        self.assertNotIn("AWS_BEARER_TOKEN_BEDROCK", os.environ)

    def test_temporary_keys_are_not_written_to_disk(self):
        web = app_mod.app.test_client()
        body = {"access_key": "ASIATESTTESTTEST", "secret_key": "verysecretvalue", "session_token": "tokentoken"}
        self.assertEqual(web.post("/api/providers/bedrock/temporary", json=body, headers=HOST).status_code, 200)
        conn = get_connection()
        saved = " ".join(r["value"] for r in conn.execute("SELECT value FROM settings"))
        conn.close()
        self.assertNotIn("verysecretvalue", saved)
        body["session_token"] = ""
        self.assertEqual(web.post("/api/providers/bedrock/temporary", json=body, headers=HOST).status_code, 400)


class ChatGPTTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from cryptography.hazmat.primitives.asymmetric import rsa

        cls.key = rsa.generate_private_key(public_exponent=65537, key_size=2048)

    def setUp(self):
        import tempfile

        self.folder = tempfile.TemporaryDirectory()
        self.old = chatgpt_auth._store
        chatgpt_auth.configure(self.folder.name)

    def tearDown(self):
        chatgpt_auth.cancel_login()
        chatgpt_auth._store = self.old
        self.folder.cleanup()

    def keys(self):
        import jwt

        jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(self.key.public_key()))
        return {"keys": [{**jwk, "kid": "k1", "alg": "RS256", "use": "sig"}]}

    def id_token(self, nonce, **changes):
        import jwt

        now = int(time.time())
        claims = {"iss": chatgpt_auth.ISSUER, "aud": "oaiapp_1", "sub": "user-1", "nonce": nonce, "iat": now,
                  "exp": now + 600, "email": "student@example.com", **changes}
        return jwt.encode(claims, self.key, algorithm="RS256", headers={"kid": "k1"})

    def finish(self, attempt, token, scope=chatgpt_auth.SCOPES):
        tokens = {"access_token": "at-1", "refresh_token": "rt-1", "id_token": token, "scope": scope, "expires_in": 3600}
        discovery = {"jwks_uri": "https://auth.openai.com/keys"}
        reply = mock.Mock(json=lambda: self.keys())
        with mock.patch.object(chatgpt_auth, "_token_request", return_value=tokens) as asked, \
                mock.patch.object(chatgpt_auth, "_discovery", return_value=discovery), \
                mock.patch.object(chatgpt_auth, "send", return_value=reply):
            attempt.finish({"code": "c", "state": attempt.state, "client_id": "oaiapp_1"})
        return asked

    def attempt(self):
        from urllib.parse import parse_qs, urlsplit

        attempt = chatgpt_auth.LoginAttempt()
        self.addCleanup(attempt.server.server_close)
        return attempt, {k: v[0] for k, v in parse_qs(urlsplit(attempt.auth_url).query).items()}

    def test_first_and_returning_sign_in(self):
        attempt, sent = self.attempt()
        self.assertEqual(sent["client_id"], "dynamic_agent_client")
        self.assertEqual(sent["agent_name_hint"], "My Learning Hub")
        self.assertEqual(sent["code_challenge_method"], "S256")
        self.assertTrue(sent["redirect_uri"].startswith("http://127.0.0.1:"))
        self.finish(attempt, self.id_token(attempt.nonce))
        self.assertEqual(chatgpt_auth.account(), {"signed_in": True, "email": "student@example.com", "name": "",
                                                  "plan_shared": True})
        self.assertEqual(os.stat(chatgpt_auth.store().path).st_mode & 0o777, 0o600)
        _, again = self.attempt()
        self.assertEqual(again["client_id"], "oaiapp_1")
        self.assertNotIn("agent_name_hint", again)
        self.assertEqual(again["ext_agent_host_id"], sent["ext_agent_host_id"])

    def test_bad_identity_is_refused(self):
        bad = [{"nonce": "other"}, {"aud": "someone-else"}, {"iss": "https://evil.example"}, {"exp": 1}]
        for changes in bad:
            attempt, _ = self.attempt()
            with self.subTest(changes), self.assertRaises(ProviderError) as caught:
                self.finish(attempt, self.id_token(**{"nonce": attempt.nonce, **changes}))
            self.assertEqual(caught.exception.code, "bad_identity")
            self.assertFalse(chatgpt_auth.account()["signed_in"])

    def test_callback_needs_the_right_state(self):
        import requests

        url = chatgpt_auth.start_login()
        self.assertIn("auth.openai.com", url)
        base = chatgpt_auth._attempt.redirect_uri
        self.assertEqual(requests.get(f"{base}?code=x&state=wrong", timeout=5).status_code, 400)
        self.assertEqual(chatgpt_auth.login_status()["status"], "waiting")
        page = requests.get(f"{base}?error=access_denied&state={chatgpt_auth._attempt.state}", timeout=5)
        self.assertEqual(page.status_code, 200)
        self.assertEqual(chatgpt_auth.login_status()["code"], "declined")

    def test_plan_permission_is_required(self):
        attempt, _ = self.attempt()
        self.finish(attempt, self.id_token(attempt.nonce), scope="openid email")
        with self.assertRaises(ProviderError) as caught:
            chatgpt_auth.access_token()
        self.assertEqual(caught.exception.code, "plan_not_shared")

    def saved(self, **changes):
        chatgpt_auth.store().write({"client_id": "oaiapp_1", "access_token": "at", "refresh_token": "rt", "id_token": "i",
                                    "scopes": [chatgpt_auth.PLAN_SCOPE], "expires_at": time.time() + 3600, **changes})

    def test_refresh_replaces_both_tokens(self):
        self.saved(expires_at=0)
        with mock.patch.object(chatgpt_auth, "_token_request",
                               return_value={"access_token": "at2", "refresh_token": "rt2", "expires_in": 3600}):
            self.assertEqual(chatgpt_auth.access_token(), "at2")
        self.assertEqual(chatgpt_auth.store().read()["refresh_token"], "rt2")

    def test_network_trouble_keeps_tokens_but_a_dead_one_is_cleared(self):
        for code, kept in (("unreachable", True), ("expired_credentials", False)):
            self.saved(expires_at=0)
            with mock.patch.object(chatgpt_auth, "_token_request", side_effect=ProviderError(code, "x")):
                with self.assertRaises(ProviderError):
                    chatgpt_auth.access_token()
            self.assertEqual("refresh_token" in chatgpt_auth.store().read(), kept)

    def test_request_shape_and_limits(self):
        self.saved()
        done = sse({"type": "response.output_text.delta", "delta": "Salam"}, {"type": "response.completed"})
        limit = {"error": {"code": "subscription_sharing_usage_limit_exceeded", "message": "limit"}}
        adapter = ChatGPTAdapter()
        with FakeServer({"/responses": (200, done)}) as fake, mock.patch("providers.chatgpt.URL", fake.url):
            self.assertEqual(adapter.complete({"model": "gpt"}, ASK).text, "Salam")
        sent = fake.seen[0]["json"]
        self.assertEqual((sent["store"], sent["stream"]), (False, True))
        self.assertFalse({"temperature", "max_output_tokens", "metadata", "user"} & set(sent))
        with FakeServer({"/responses": (429, limit)}) as fake, mock.patch("providers.chatgpt.URL", fake.url):
            with self.assertRaises(ProviderError) as caught:
                adapter.complete({"model": "gpt"}, ASK)
        self.assertEqual(caught.exception.code, "quota_exhausted")
        self.assertFalse(caught.exception.retryable)
        with FakeServer({"/responses": (200, sse({"type": "response.output_text.delta", "delta": "Ha"}))}) as fake, \
                mock.patch("providers.chatgpt.URL", fake.url), self.assertRaises(ProviderError):
            adapter.complete({"model": "gpt"}, ASK)

    def test_sign_out_deletes_tokens_even_offline(self):
        self.saved()
        with mock.patch.object(chatgpt_auth, "_discovery", side_effect=ProviderError("unreachable", "x")):
            self.assertFalse(chatgpt_auth.sign_out())
        left = chatgpt_auth.store().read()
        self.assertFalse({"access_token", "refresh_token", "id_token"} & set(left))
        self.assertEqual(left["client_id"], "oaiapp_1")


class SettingsApiTest(Library):
    def test_keys_go_in_but_never_out(self):
        self.call("PUT", "/api/providers/openai", {"api_key": "sk-supersecret-9876"})
        for path in ("/api/providers", "/api/settings"):
            self.assertNotIn(b"supersecret", self.call("GET", path).data)
        shown = self.provider("openai")
        self.assertEqual((shown["key_set"], shown["key_hint"], shown["key_source"]), (True, "9876", "saved"))

    def test_saving_without_a_key_keeps_it_and_disconnect_removes_it(self):
        self.call("PUT", "/api/providers/openai", {"api_key": "sk-supersecret-9876"})
        self.call("PUT", "/api/settings", {"providers": {"openai": {"model": "new", "api_key": ""}}})
        self.assertEqual(self.provider("openai")["config"]["model"], "new")
        self.assertTrue(self.provider("openai")["key_set"])
        self.call("POST", "/api/providers/active", {"provider": "openai"})
        gone = self.call("DELETE", "/api/providers/openai/credentials").json
        self.assertEqual(gone["active"], "")
        self.assertFalse(self.provider("openai")["key_set"])

    def test_key_does_not_follow_a_changed_address(self):
        self.call("PUT", "/api/providers/custom", {"base_url": "https://one.example/v1", "api_key": "sk-one-1234567"})
        self.call("PUT", "/api/providers/custom", {"base_url": "https://two.example/v1"})
        self.assertFalse(self.provider("custom")["key_set"])

    def test_environment_key_is_used_but_not_saved_or_redirected(self):
        with mock.patch.dict(os.environ, {"GROQ_API_KEY": "gsk_environment99"}):
            self.assertEqual(self.provider("groq")["key_source"], "environment")
            self.call("PUT", "/api/providers/groq", {"model": "x"})
            conn = get_connection()
            self.assertEqual(store.saved_providers(conn)["groq"].get("api_key", ""), "")
            conn.close()
            self.call("PUT", "/api/providers/groq", {"base_url": "https://elsewhere.example/v1"})
            self.assertFalse(self.provider("groq")["key_set"])

    def test_settings_never_cross_providers(self):
        self.call("PUT", "/api/providers/openai", {"region": "eu-west-1", "free_only": True, "model": "m"})
        conn = get_connection()
        self.assertEqual(set(store.saved_providers(conn)["openai"]), {"model"})
        conn.close()
        self.assertNotIn("free_only", own_config(SPECS["openai"], {"free_only": True}))

    def test_no_assistant_gives_a_helpful_answer(self):
        with self.assertRaises(ProviderError) as caught:
            complete("", {}, ASK)
        self.assertEqual(caught.exception.code, "no_provider")

    def test_check_is_saved_only_for_saved_settings(self):
        with FakeServer({"/v1/models": (200, {"data": [{"id": "m"}]})}) as fake:
            draft = self.call("POST", "/api/providers/custom/check", {"base_url": f"{fake.url}/v1", "model": "m"})
            self.assertEqual(draft.json["state"], "ready")
            self.assertIsNone(self.provider("custom")["status"])
            self.call("PUT", "/api/providers/custom", {"base_url": f"{fake.url}/v1", "model": "m"})
            self.call("POST", "/api/providers/custom/check", {})
        self.assertEqual(self.provider("custom")["status"]["state"], "ready")

    def test_mcp_keys_are_kept_but_hidden(self):
        server = {"id": "x", "name": "X", "url": "https://x.example/mcp", "enabled": True}
        self.call("PUT", "/api/settings", {"mcp_servers": [{**server, "api_key": "mcp-secret-123456"}]})
        reply = self.call("PUT", "/api/settings", {"mcp_servers": [{**server, "enabled": False}]})
        self.assertNotIn(b"mcp-secret", reply.data)
        shown = next(s for s in reply.json["mcp_servers"] if s["id"] == "x")
        self.assertTrue(shown["key_set"])
        moved = self.call("PUT", "/api/settings", {"mcp_servers": [{**server, "url": "https://y.example/mcp"}]})
        self.assertFalse(next(s for s in moved.json["mcp_servers"] if s["id"] == "x")["key_set"])

    def test_removing_the_qaf_key_removes_both_copies(self):
        qaf = {"id": "qaf-ai", "name": "Qaf", "url": "https://api.qaf.ai/v1", "enabled": True}

        def stored():
            conn = get_connection()
            try:
                return conn.execute("SELECT value FROM settings WHERE key = 'mcp_api_key'").fetchone()["value"]
            finally:
                conn.close()

        for removal in ([{**qaf, "clear_key": True}], [], [{**qaf, "url": "https://other.example/mcp"}]):
            self.call("PUT", "/api/settings", {"mcp_servers": [{**qaf, "api_key": "qaf-secret-123456"}]})
            self.assertEqual(stored(), "qaf-secret-123456")
            self.call("PUT", "/api/settings", {"mcp_servers": [{**qaf, "enabled": False}]})
            self.assertEqual(stored(), "qaf-secret-123456")
            self.call("PUT", "/api/settings", {"mcp_servers": removal})
            self.assertEqual(stored(), "")
            reply = self.call("GET", "/api/settings").json
            self.assertFalse(any(s["key_set"] for s in reply["mcp_servers"] if s["id"] == "qaf-ai"))

    def test_the_qaf_key_is_only_shared_with_qaf(self):
        qaf = {"id": "qaf-ai", "name": "Qaf", "url": "https://api.qaf.ai/v1", "enabled": True}

        def own_key(value=None):
            conn = get_connection()
            try:
                if value is not None:
                    conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('mcp_api_key', ?)", (value,))
                    conn.commit()
                row = conn.execute("SELECT value FROM settings WHERE key = 'mcp_api_key'").fetchone()
                return row["value"] if row else ""
            finally:
                conn.close()

        for url in ("https://other.example/mcp", "https://api.qaf.ai.evil.example/v1", "https://evil.example/api.qaf.ai/v1"):
            self.call("PUT", "/api/settings", {"mcp_servers": [{**qaf, "url": url, "api_key": "other-secret-123"}]})
            self.assertEqual(own_key(), "", url)

        # A key kept only on its own survives unrelated edits, and goes when the address changes.
        self.call("PUT", "/api/settings", {"mcp_servers": [qaf]})
        own_key("qaf-secret-123456")
        self.call("PUT", "/api/settings", {"mcp_servers": [{**qaf, "enabled": False}]})
        self.assertEqual(own_key(), "qaf-secret-123456")
        self.call("PUT", "/api/settings", {"mcp_servers": [{**qaf, "url": "https://other.example/mcp"}]})
        self.assertEqual(own_key(), "")

    def test_an_empty_site_list_never_searches_the_whole_web(self):
        reply = self.web.get("/api/sources/fatwa/search?q=witr&lang=custom&engine=duckduckgo", headers=HOST)
        self.assertEqual(reply.status_code, 400)
        self.assertIn("turned on", reply.json["error"])

    def test_other_websites_are_blocked(self):
        reply = self.web.get("/api/providers", headers={**HOST, "Origin": "https://evil.example"})
        self.assertEqual(reply.status_code, 403)

    def test_redaction(self):
        text = redact("key=AIzaSyABCDEFGHIJKLMN and sk-abcdef123456 and eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig")
        for part in ("AIza", "sk-abc", "eyJ"):
            self.assertNotIn(part, text)


class ChatStreamTest(Library):
    def setUp(self):
        super().setUp()
        conn = get_connection()
        cur = conn.execute("INSERT INTO lectures (title, url, youtube_video_id, created_at, updated_at) VALUES ('L', 'u', ?, 'n', 'n')",
                           (self.id(),))
        self.lecture = cur.lastrowid
        conn.execute("INSERT INTO transcript_segments (lecture_id, seq_index, start_seconds, duration_seconds, "
                     "timestamp_str, text) VALUES (?, 0, 0, 5, '00:00:00', 'Intentions matter.')", (self.lecture,))
        conn.commit()
        conn.close()

    def events(self, question="What?"):
        reply = self.call("POST", f"/api/lectures/{self.lecture}/chat/stream", {"question": question})
        return reply.status_code, [json.loads(line[6:]) for line in reply.text.splitlines() if line.startswith("data: ")]

    def test_default_provider_without_a_key_is_not_active(self):
        conn = get_connection()
        conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('active_provider', 'gemini')")
        conn.commit()
        conn.close()
        self.assertEqual(self.call("GET", "/api/providers").json["active"], "")

    def test_streams_from_the_active_provider(self):
        text = sse({"model": "m", "choices": [{"delta": {"content": "Int"}}]}, {"choices": [{"delta": {"content": "ent"}}]}, "[DONE]")
        with FakeServer({"/v1/chat/completions": (200, text)}) as fake:
            self.call("PUT", "/api/providers/custom", {"base_url": f"{fake.url}/v1", "model": "m"})
            self.call("POST", "/api/providers/active", {"provider": "custom"})
            _, events = self.events()
        self.assertEqual("".join(e.get("text", "") for e in events), "Intent")
        self.assertTrue(events[-1]["done"])

    def test_failure_is_reported_in_the_stream(self):
        self.call("POST", "/api/providers/active", {"provider": ""})
        _, events = self.events()
        self.assertEqual(events[-1]["code"], "no_provider")
        self.assertEqual(self.events("")[0], 400)


if __name__ == "__main__":
    unittest.main()
