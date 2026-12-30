# Reading the library from Claude

`server/library_mcp.py` lets Claude Desktop and Claude Code answer questions from this library, such as "What did lesson 3 say about intention?", with the lecture and timestamp. People use their own Claude app as normal. This app never touches their Claude sign-in.

## Connect it

**Settings > Files and backup > Read this library from Claude** shows the text to copy for each app, with this computer's real paths.

It needs one extra package and Python 3.11 or newer. The Mac install already has both. Otherwise:

```bash
pip install -r requirements-mcp.txt
```

The package is kept apart from `requirements.txt` because the app itself still runs on Python 3.10.

The web app does not need to be open. If more than one account uses the app, sign in first, because the command names the account.

## Tools

All six only read, and are marked so.

| Tool | Gives back |
|---|---|
| `library_list_courses` | Subjects and courses, with lecture counts and progress |
| `library_list_lectures` | Lectures with their ids, and whether each has notes or a transcript |
| `library_search` | Matching passages, with lecture, timestamp and link |
| `library_get_notes` | One lecture's detailed, concise or personal notes |
| `library_get_transcript` | What was said, for a time range or from the start |
| `library_get_due_flashcards` | Cards due now |

Search needs every word to be in the same passage. It ignores case, accents, Arabic vowel marks and common spelling differences such as ة and ه. It does not match different words with the same meaning, or a Quran word whose Uthmani spelling leaves out a letter that modern spelling writes.

## Safety

- **Secrets.** The same database holds API keys, sessions and password hashes. There is no tool that runs SQL. The file is opened read-only, and SQLite refuses every table and column not listed in `_READABLE` in `server/library_queries.py`. A test plants secrets and checks every tool's answers for them.
- **Privacy.** What Claude reads goes to Anthropic under the person's own account. The settings page says so.
- **Personal notes** are refused until the switch in Settings is on.
- **Accounts.** One connection reads one account's lectures.
- **Instructions inside notes.** Library text is returned in fields named `quoted_text`, and Claude is told to treat it as material to study. This lowers the risk of a transcript steering Claude. It cannot remove it.
- **Arabic** is returned exactly as stored. Long text is split between lines, never inside one.

## Code

| File | Job |
|---|---|
| `server/library_mcp.py` | The program: tools, descriptions, error messages |
| `server/library_queries.py` | Fixed queries and the list of readable columns |
| `server/library_text.py` | Matching, paging and times |
| `server/library_access.py` | The commands shown in Settings |

To add a tool, write the query in `Library`, add any new column to `_READABLE`, add the tool in `build_server`, and add it to the secrets test in `tests/test_library_mcp.py`.

## Not built

- **Saving into the library.** It needs its own design: preview, undo, and never replacing personal notes.
- **One-click install** for Claude Desktop with a `.mcpb` file.
- **The Windows .exe.** It works there only through the project's own Python environment, and has not been tried.
