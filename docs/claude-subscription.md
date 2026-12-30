# Claude subscription sign-in: findings

**Status: not built. Waiting for an answer from Anthropic and the owner's decision.** Checked on 30 December 2026.

## Answer

The app may not offer its own claude.ai sign-in, or send requests with someone's Free, Pro, Max or Ultra sign-in. A Claude API key is allowed and already supported.

One route may be allowed: starting the Claude Code program that the person installed and signed in to themselves. Anthropic's page supports it in one place and appears to rule it out in another, so ask before building it.

## What the official pages say

[Claude Code legal and compliance](https://code.claude.com/docs/en/legal-and-compliance) is the main source.

- **Against:** other developers may not add Claude.ai sign-in to their apps, route requests through plan sign-ins for their users, or handle those sign-ins at all. Developers should use API keys.
- **For:** a product may run Claude Code if it accepts the Commercial Terms, does not modify the program, does not restrict its sign-in methods, and each person uses their own key or subscription.
- **Contact:** the page sends questions about permitted sign-in to [Anthropic's sales team](https://www.anthropic.com/contact-sales).

Other pages:

- [Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview): no claude.ai sign-in in other products "unless previously approved".
- [Agent SDK with your Claude plan](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan): how SDK use counts against plans.
- [Consumer terms](https://www.anthropic.com/legal/consumer-terms) and [commercial terms](https://www.anthropic.com/legal/commercial-terms).

## What to ask

1. May a free, open-source app that people run on their own computer start the unmodified Claude Code program they installed, using their own subscription, to write study notes?
2. Does the answer change if the app uses the Agent SDK instead?
3. Who accepts the Commercial Terms when there is no company behind the app: the maintainer, each person, or both?
4. If this needs approval, how is it requested?

## If the answer is yes

Add a provider that runs the person's own `claude` program with its tools switched off. The app would never read, store or show the sign-in. It would say that notes count towards the person's plan limits.

## What works today

- **Claude API key**, or Claude through **Amazon Bedrock**.
- **The other way round:** Claude Desktop or Claude Code can read the library. See [mcp-server.md](mcp-server.md).
