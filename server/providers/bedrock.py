"""Amazon Bedrock through the official AWS SDK (boto3) and its Converse API.

Credentials come from the standard AWS sources. This app never writes AWS secrets to disk:
temporary keys pasted in Settings are held in memory until it restarts. A Bedrock API key is
stored like any other provider key.
"""

import os
import threading
from typing import Any, Dict, Iterator, List, Optional

from .base import Adapter, ChatRequest, ChatResult, Check, Config, ModelInfo, ProviderError, redact

LABEL = "Amazon Bedrock"
DEFAULT_REGION = "us-east-1"

_lock = threading.Lock()
_temporary: Dict[str, str] = {}


def set_temporary_credentials(access_key: str, secret_key: str, session_token: str) -> None:
    with _lock:
        _temporary.clear()
        if access_key:
            _temporary.update(aws_access_key_id=access_key, aws_secret_access_key=secret_key,
                              aws_session_token=session_token)


def has_temporary_credentials() -> bool:
    return bool(_temporary)


def _boto3():
    try:
        import boto3
        import botocore
    except ImportError as exc:
        raise ProviderError("missing_library", "The AWS library is not installed yet.",
                            "Run: pip install -r requirements.txt, then restart the app.") from exc
    return boto3, botocore


def profiles() -> List[str]:
    boto3, _ = _boto3()
    return boto3.Session().available_profiles


def regions() -> List[str]:
    boto3, _ = _boto3()
    # The SDK lists regions for "bedrock" but has none for "bedrock-runtime".
    return sorted(boto3.Session().get_available_regions("bedrock"))


def _session(cfg: Config):
    boto3, botocore = _boto3()
    region = cfg.get("region") or None
    try:
        if cfg.get("auth") == "temporary":
            if not _temporary:
                raise ProviderError("missing_credentials", "The temporary AWS keys are gone.",
                                    "They are kept only until the app restarts. Paste them again in Settings.")
            session = boto3.Session(region_name=region, **_temporary)
        elif cfg.get("auth") == "profile":
            session = boto3.Session(profile_name=cfg.get("profile") or "default", region_name=region)
        else:
            session = boto3.Session(region_name=region)
    except botocore.exceptions.ProfileNotFound as exc:
        raise ProviderError("missing_credentials", f"There is no AWS profile called {cfg.get('profile')}.",
                            "Choose another profile in Settings.") from exc
    return session


def _client(cfg: Config, service: str):
    _, botocore = _boto3()
    from botocore import UNSIGNED
    from botocore.config import Config as BotoConfig

    options: Dict[str, Any] = {
        "connect_timeout": 10, "read_timeout": 180, "retries": {"max_attempts": 2, "mode": "standard"},
    }
    session = _session(cfg)
    region = session.region_name or DEFAULT_REGION
    if cfg.get("auth") != "api_key":
        return session.client(service, region_name=region, config=BotoConfig(**options))

    key = (cfg.get("api_key") or "").strip()
    if not key:
        raise ProviderError("missing_credentials", f"{LABEL} needs an API key.", "Add it in Settings.")
    # Attached to this client only. AWS_BEARER_TOKEN_BEDROCK would leak it to the whole process.
    client = session.client(service, region_name=region,
                            config=BotoConfig(signature_version=UNSIGNED, **options))
    client.meta.events.register(
        "before-send", lambda request, **_: request.headers.__setitem__("Authorization", f"Bearer {key}"))
    return client


def translate(exc: Exception, cfg: Config) -> ProviderError:
    """Separate 'AWS does not know you' from 'you may not use this model'."""
    if isinstance(exc, ProviderError):
        return exc
    name = type(exc).__name__
    response = getattr(exc, "response", None) or {}
    code = (response.get("Error") or {}).get("Code") or name
    text = str((response.get("Error") or {}).get("Message") or exc)
    low = text.lower()
    detail = redact(f"{code}: {text}", cfg.get("api_key") or "", *_temporary.values())
    model = cfg.get("model") or "This model"
    region = cfg.get("region") or DEFAULT_REGION

    def make(kind, message, hint="", retryable=False):
        return ProviderError(kind, message, hint, detail, retryable)

    if name in ("NoCredentialsError", "PartialCredentialsError", "CredentialRetrievalError"):
        return make("missing_credentials", "No AWS sign-in was found on this computer.",
                    "Run aws login or aws configure sso in a terminal, or choose another way to sign in.")
    if code in ("ExpiredToken", "ExpiredTokenException", "TokenRefreshRequired", "UnauthorizedSSOTokenError",
                "SSOTokenLoadError", "LoginRefreshRequired") or "expired" in low:
        return make("expired_credentials", "Your AWS sign-in has expired.",
                    "Sign in to AWS again, for example with aws login or aws sso login, then retry.")
    if code in ("UnrecognizedClientException", "InvalidSignatureException", "InvalidClientTokenId",
                "SignatureDoesNotMatch", "InvalidAccessKeyId"):
        return make("invalid_credentials", "AWS did not accept these credentials.",
                    "Check them, or sign in to AWS again.")
    if code in ("AccessDeniedException", "AccessDenied"):
        if "marketplace" in low or "agreement" in low or "use case" in low or "model access" in low:
            return make("model_access", f"AWS knows who you are, but your account cannot use {model} yet.",
                        "Open the model in the Bedrock console to accept its terms or fill in its use case form.")
        return make("forbidden", "AWS knows who you are, but you do not have permission for this.",
                    "Ask your AWS administrator to allow bedrock:InvokeModel and "
                    "bedrock:InvokeModelWithResponseStream.")
    if code == "ServiceQuotaExceededException" or "too many tokens per day" in low:
        return make("quota_exhausted", "Your AWS account has reached its Bedrock quota.",
                    "Wait for it to reset, or request an increase in Service Quotas.")
    if code in ("ThrottlingException", "TooManyRequestsException"):
        return make("rate_limited", "AWS is limiting how often you can ask.", "Wait a minute and try again.", True)
    if code == "ValidationException" and "on-demand throughput" in low:
        return make("needs_inference_profile", f"{model} can only be used through an inference profile.",
                    "Choose the version marked Inference profile in the model list.")
    if code == "ValidationException" and ("too long" in low or "maximum" in low and "token" in low):
        return make("context_too_long", f"This is too long for {model} to read at once.",
                    "Choose a model with a larger context.")
    if code == "ResourceNotFoundException" or code == "ValidationException" and "model identifier" in low:
        return make("model_not_found", f"{model} is not available in {region}.",
                    "Choose another model or region.")
    if code in ("ModelNotReadyException", "ModelTimeoutException", "ServiceUnavailableException",
                "InternalServerException", "ModelErrorException", "ModelStreamErrorException"):
        return make("provider_down", f"{LABEL} is having trouble with {model}.", "Try again in a few minutes.", True)
    if name in ("EndpointConnectionError", "ConnectTimeoutError", "ReadTimeoutError", "ConnectionClosedError"):
        return make("unreachable", f"Could not reach {LABEL} in {region}.",
                    "Check your connection and that the region is correct.", True)
    return make("bad_request", f"{LABEL} rejected the request.", redact(text)[:240])


class BedrockAdapter(Adapter):
    def _request(self, cfg: Config, req: ChatRequest) -> Dict[str, Any]:
        if not cfg.get("model"):
            raise ProviderError("missing_model", f"No model is chosen for {LABEL}.", "Choose one in Settings.")
        content: List[Dict[str, Any]] = [{"text": req.prompt}]
        if req.pdf_bytes:
            if len(req.pdf_bytes) > 4_500_000:
                raise ProviderError("too_large", f"{LABEL} reads PDFs up to 4.5 MB.", "Convert fewer pages at a time.")
            content.append({"document": {"format": "pdf", "name": "document", "source": {"bytes": req.pdf_bytes}}})
        # No temperature: several current models on Bedrock refuse it.
        return {
            "modelId": cfg["model"],
            "system": [{"text": req.system}],
            "messages": [{"role": "user", "content": content}],
            "inferenceConfig": {"maxTokens": req.max_tokens},
        }

    @staticmethod
    def _stop(reason: Optional[str], result: ChatResult) -> None:
        if reason == "max_tokens":
            result.truncated = True
        elif reason in ("guardrail_intervened", "content_filtered"):
            raise ProviderError("content_blocked", "A content filter stopped this answer.", "Try rephrasing.")

    def complete(self, cfg: Config, req: ChatRequest) -> ChatResult:
        try:
            data = _client(cfg, "bedrock-runtime").converse(**self._request(cfg, req))
        except Exception as exc:
            raise translate(exc, cfg) from exc
        result = ChatResult(model=cfg["model"])
        self._stop(data.get("stopReason"), result)
        blocks = (data.get("output") or {}).get("message", {}).get("content", [])
        result.text = "".join(b.get("text", "") for b in blocks).strip()
        return result

    def stream(self, cfg: Config, req: ChatRequest, result: ChatResult) -> Iterator[str]:
        result.model = cfg.get("model") or ""
        try:
            for event in _client(cfg, "bedrock-runtime").converse_stream(**self._request(cfg, req))["stream"]:
                text = event.get("contentBlockDelta", {}).get("delta", {}).get("text")
                if text:
                    yield text
                self._stop(event.get("messageStop", {}).get("stopReason"), result)
        except Exception as exc:
            raise translate(exc, cfg) from exc

    def list_models(self, cfg: Config) -> List[ModelInfo]:
        try:
            client = _client(cfg, "bedrock")
            rows = client.list_foundation_models(byOutputModality="TEXT")["modelSummaries"]
            found: List[ModelInfo] = []
            token = None
            while True:
                page = client.list_inference_profiles(maxResults=1000, **({"nextToken": token} if token else {}))
                for p in page.get("inferenceProfileSummaries", []):
                    if p.get("status", "ACTIVE") == "ACTIVE":
                        found.append(ModelInfo(p["inferenceProfileId"], p.get("inferenceProfileName", ""),
                                               "Inference profile"))
                token = page.get("nextToken")
                if not token:
                    break
        except Exception as exc:
            raise translate(exc, cfg) from exc
        for m in rows:
            active = (m.get("modelLifecycle") or {}).get("status", "ACTIVE") == "ACTIVE"
            if active and "ON_DEMAND" in m.get("inferenceTypesSupported", []) and "TEXT" in m.get("inputModalities", []):
                found.append(ModelInfo(m["modelId"], f"{m.get('providerName', '')} {m.get('modelName', '')}".strip()))
        return found

    def _identity(self, cfg: Config) -> List[Dict[str, str]]:
        if cfg.get("auth") == "api_key" or os.environ.get("AWS_BEARER_TOKEN_BEDROCK"):
            return []
        me = _client(cfg, "sts").get_caller_identity()
        return [{"label": "AWS account", "value": me["Account"]},
                {"label": "Signed in as", "value": me["Arn"].split(":", 5)[-1]}]

    def _model_access(self, cfg: Config) -> Optional[Check]:
        """Ask AWS whether this account may use the model, without running it."""
        base = cfg["model"].split(".", 1)[1] if cfg["model"].split(".", 1)[0] in (
            "us", "eu", "apac", "global", "jp", "au", "ca", "us-gov") else cfg["model"]
        try:
            info = _client(cfg, "bedrock").get_foundation_model_availability(modelId=base)
        except Exception:
            return None  # Needs its own permission. Not having it says nothing about the model.
        if info.get("regionAvailability") == "NOT_AVAILABLE":
            return Check("attention", f"Signed in, but {cfg['model']} is not offered in this region.",
                         "Choose another model or region.")
        if info.get("authorizationStatus") == "NOT_AUTHORIZED":
            return Check("attention", f"Signed in, but your account is not allowed to use {cfg['model']}.",
                         "Open the model in the Bedrock console to see what it needs.")
        if (info.get("agreementAvailability") or {}).get("status") in ("NOT_AVAILABLE", "ERROR"):
            return Check("attention", f"Signed in, but the terms for {cfg['model']} have not been accepted.",
                         "Accept them in the Bedrock console.")
        return None

    def check(self, cfg: Config) -> Check:
        try:
            facts = self._identity(cfg)
        except Exception as exc:
            raise translate(exc, cfg) from exc
        if not cfg.get("model"):
            return Check("attention", "Signed in to AWS. Choose a model to finish.", facts=facts)
        try:
            listed = {m.id for m in self.list_models(cfg)}
        except ProviderError as exc:
            if exc.code != "forbidden":
                raise
            return Check("unverified", "Signed in to AWS, but you are not allowed to list models.",
                         "You may still be able to use one. Send a test message to find out.", facts)
        problem = self._model_access(cfg)
        if problem:
            problem.facts = facts
            return problem
        if cfg["model"] not in listed and not cfg["model"].startswith("arn:"):
            return Check("attention", f"Signed in, but {cfg['model']} is not in this region's list.",
                         "Choose another model or region.", facts)
        return Check("unverified", f"Signed in, and {cfg['model']} is offered in this region.",
                     "Only a test message can prove you may use it. AWS charges a fraction of a cent for one.", facts)
