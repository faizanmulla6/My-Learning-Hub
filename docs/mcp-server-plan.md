# Plan: let Claude read this library

**Status: plan only. Nothing is built.**

## Goal

Someone using Claude Desktop or Claude Code can ask "What did lesson 3 say about intention?" and get an answer from their own notes and transcripts, with the lecture and timestamp. They use their Claude app as normal. This app never touches their Claude sign-in.

## Shape

A small separate program, `server/library_mcp.py`, that Claude starts on the same computer and talks to over standard input and output (MCP "stdio").

- It opens `learning_hub.db` read-only, so the web app does not need to be running.
- It opens no network port and contacts no service.
- It uses the official [MCP Python SDK](https://py.sdk.modelcontextprotocol.io/v2/), version 2.

Rejected: a web address inside the Flask app. It would need its own access control, and would only work while the app runs.

## Tools in the first version

All are read-only and marked so (`readOnlyHint`).

| Tool | Gives back |
|---|---|
| `library_list_courses` | Subjects and courses with lecture counts and progress |
| `library_list_lectures` | Lectures, filtered by course or subject: id, title, whether it has notes or a transcript |
| `library_search` | Short matches from notes and transcripts, with lecture id and timestamp |
| `library_get_notes` | One lecture's notes: detailed, concise or personal |
| `library_get_transcript` | One lecture's transcript for a time range |
| `library_get_due_flashcards` | Cards due today |

Lists and long text come in pages. Every result carries the lecture title and id, so Claude can cite it.

## Safety

- **Secrets:** the same database holds API keys, sign-in sessions and password hashes. The program runs only fixed queries on named columns of study tables. There is no "run SQL" tool, and a test checks that no secret can appear in any result.
- **Read-only:** open with `mode=ro` and set `PRAGMA query_only`.
- **Privacy:** what Claude reads is sent to Anthropic under the person's own Claude account. Say so before they connect it. Personal notes stay hidden unless a setting allows them.
- **Text from outside:** transcripts and imported notes may contain text that looks like instructions. Return them as labelled quotations.
- **Arabic:** return Quran and hadith text exactly as stored. Never shorten inside a quotation.

## Steps

1. **Queries.** `server/library_queries.py`: read-only connection, the six queries, paging. Search starts with SQL `LIKE`, and ignores Arabic vowel marks. Add a full-text index only if it proves slow.
2. **Server.** `server/library_mcp.py`: the tools, clear errors ("No lecture 42. Use library_list_lectures.").
3. **Tests.** A sample library: each tool, paging, Arabic search, the secrets check, and that a write fails. Then try it with MCP Inspector.
4. **Connecting.** A section in Settings > Files and backup that shows the exact text to copy for each Claude app, using this computer's real paths. The app does not edit Claude's settings itself.
5. **Check it is useful.** Ten real questions about the sample library with known answers.

Claude Code connects with:

```bash
claude mcp add --transport stdio learning-hub -- /path/to/.venv/bin/python /path/to/server/library_mcp.py
```

Claude Desktop uses the same command and path in `claude_desktop_config.json` ([guide](https://modelcontextprotocol.io/docs/develop/connect-local-servers)).

## Left for later

- **Saving into the library**, such as notes or flashcards Claude writes. It needs its own design: preview, undo, and never replacing personal notes.
- **One-click install** for Claude Desktop ([.mcpb file](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop)).
- **The Windows .exe build**, which needs its own way to start the program.

## Decisions needed

1. **New package:** `mcp>=2.4,<3`. It needs Python 3.11, and the README promises 3.10. Suggestion: keep it in a separate `requirements-mcp.txt`, so the app itself still runs on 3.10.
2. **Personal notes:** hidden unless switched on (suggested), or included from the start.
