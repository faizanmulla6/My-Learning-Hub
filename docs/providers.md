# AI providers

How the app talks to AI services, how to set each one up, and how to add another.

## How it fits together

```
registry.py   one ProviderSpec per provider: name, cost, what leaves the device, allowed fields
store.py      reads and saves settings, decides which provider is active, hides keys
routes.py     /api/providers, used by Settings > AI assistant
base.py       Adapter, ChatRequest, ChatResult, Check, ProviderError
endpoints.py  where an address may point
```

An adapter gets only its own settings. A field that is not in the provider's `fields` is dropped before saving, so a key, model name or option cannot reach another provider.

Every failure is a `ProviderError`, sent as `{code, error, hint, detail, retryable}`. `error` says what happened, `hint` says what to do, and `detail` is technical text with keys removed.

The app never changes provider when a request fails.

### Add a provider

1. If it uses the OpenAI chat format, reuse `OpenAICompatAdapter`. Otherwise subclass `Adapter` and write `stream`, `list_models` and, if listing models does not prove the sign-in works, `check`.
2. Add a `ProviderSpec` to `registry.py`.
3. Add its id to a group in `frontend/src/assistant/AssistantPanel.tsx`.
4. Add a test against `FakeServer` in `tests/test_providers.py`.

`check` must be free. A real message is only sent when someone presses **Send a test message**.

## Set each one up

All of these are in **Settings > AI assistant**.

| Provider | What you need |
|---|---|
| ChatGPT plan | Press **Continue with ChatGPT** and sign in on OpenAI's page. OpenAI sends you back to this computer, so sign in on the computer that runs the app. |
| OpenRouter | A key from <https://openrouter.ai/keys>. **Free models only** is on to begin with and uses `openrouter/free`. |
| Google Gemini, Groq, OpenAI API, Claude API, Hugging Face, Ollama Cloud | A key from the provider. Each panel links to the right page. |
| Amazon Bedrock | See below. |
| Ollama, LM Studio, llama.cpp, vLLM | Start the server, then press **Look on this computer**. |
| Custom server | Any address that speaks the OpenAI chat format. |

Keys can also come from environment variables (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY` and so on, see `.env.example`). A key saved in Settings wins.

### OpenRouter free models

With **Free models only** on, the backend refuses any model that is not `openrouter/free` or does not end in `:free`, whatever the page sends. There is no paid fallback: at a limit the request stops with a message. [Free limits](https://openrouter.ai/docs/api/reference/limits): 20 requests a minute, 50 a day, or 1,000 a day once 10 credits have been bought.

### Amazon Bedrock

AWS charges for every request. The app never creates AWS resources, changes permissions or accepts model terms.

1. Choose how to sign in: this computer's AWS setup, a named profile, temporary keys (kept in memory until the app closes) or a Bedrock API key.
2. Choose a region and press **Save and check sign-in**. This proves who you are. It does not prove you may use a model.
3. Choose a foundation model or an inference profile.
4. Press **Send a test message**. This is the only full proof, and AWS charges for it.

The AWS identity needs `bedrock:InvokeModel`, `bedrock:InvokeModelWithResponseStream`, `bedrock:ListFoundationModels` and `bedrock:ListInferenceProfiles`. Some Anthropic models also need a use-case form in the AWS console. See [model access](https://docs.aws.amazon.com/bedrock/latest/userguide/model-access.html).

### Local servers

`endpoints.py` allows a local provider to point at this computer or a private network address. It refuses link-local and cloud metadata addresses, addresses containing a password, and redirects. Ollama models that run on Ollama's servers are refused unless **Allow Ollama models that run in the cloud** is on.

## Where secrets are kept

| Secret | Place |
|---|---|
| API keys | `learning_hub.db`, not encrypted, readable by anyone who can open your files |
| ChatGPT sign-in | `.credentials/`, readable only by your user account, never in a backup |
| Temporary AWS keys | Memory only |
| AWS profiles | Stay in your AWS setup. The app stores only the profile name |
| AssemblyAI tool sign-in | Kept by the tool |

The page is told that a key exists and its last characters. It never receives the key.

## ChatGPT sign-in: why it is allowed

OpenAI supports ChatGPT plan use in open-source apps that people run themselves: [token sharing for open source](https://developers.openai.com/siwc/token-sharing-open-source), [terms](https://openai.com/policies/sign-in-with-chatgpt-terms/), [interface rules](https://developers.openai.com/siwc/ui-ux-guidelines). The conditions the app follows: tokens stay on the device, it uses its own name, it charges nothing and accounts are not pooled.

This repository has no LICENSE file. Add an open-source licence before sharing a build with this sign-in in it.
