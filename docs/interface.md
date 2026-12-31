# Interface: Classic and Modern, themes, navigation, setup

## Two interfaces

| | Classic (default) | Modern |
|---|---|---|
| Page | `frontend/index.html` | `frontend/modern.html` |
| Starts in | `src/main.tsx` | `src/modern/main.tsx` |
| Styles | `src/index.css`, Tailwind's palette and tokens | `src/modern/index.css`, tokens only |
| Saving settings | Press Save | Automatic |

Both are built by `npm run build` and use the same server, library and settings. The choice is saved in the browser as `mlh_ui_mode`. A short script in each page sends people to the one they chose before anything loads.

**Share by default.** `src/modern` holds only what really differs. If a file would be the same in both, keep it in `src` and import it. A test fails when a file in `src/modern` is an exact copy.

**A setting has one record.** Both interfaces read and write the same store. Never keep a second copy in the browser, and send only the fields that changed. An interface that cannot show a saved value may show another one, but must not save it.

Where to find each setting:

| Modern | Classic |
|---|---|
| Appearance, Reading and fonts | Fonts & Appearance |
| AI assistant | AI Providers |
| Transcription, System check | System & Audio |
| Notes and prompts | Notes Settings, Note Prompts |
| Study goals, Files and backup | Study, Files & Backup |
| Sources and references | MCP Verification |
| Files and backup (the part about Claude) | Claude Access |

## Themes

Classic's four themes are in `frontend/src/index.css` and `frontend/src/themes/fahm.css`, listed in `frontend/src/uiTheme.ts`. A theme only Modern has shows as Cobalt in Classic and stays saved.

Modern's colours are in `frontend/src/styles/themes.css` and the list is in `frontend/src/theme/themes.ts`. Each theme sets about a dozen colours. The rest are mixed from them.

To add one to Modern, add a block and a list entry, then run `npm test` in `frontend`. The test checks text, field edges, the focus ring and the navigation against WCAG AA in every theme. In Classic it checks text and the focus ring.

Theme ids are saved on people's devices, so never rename one. `classic`, `light`, `dark` and `emerald` date from before the redesign and now show as Lapis, Parchment, Grove and Sanctuary.

Use tokens (`bg-surface`, `text-ink-2`, `border-line`) in Modern and in shared components. Tailwind's own palette is switched off in Modern, so `bg-blue-500` does nothing there.

- `ink`, `ink-2`, `ink-3`: text, strongest first
- `canvas`, `surface`, `raised`, `sunken`, `subtle`: backgrounds
- `accent`: the main action. `rubric`: the second ink, used sparingly
- `ok`, `warn`, `bad`, `info`: status only, never decoration

## Navigation

`NavigationShell` draws one bar (side, top or taskbar) and one `<main>`. Moving the bar never remounts the page, so typed text, playback and scroll stay.

People can drag the handle to an edge, press it for a menu, or use Settings. Below 768px there is a menu button instead.

Theme and navigation are saved in the browser, so they apply before the first paint, and on the server, so they follow the library.

Pages have addresses: `#/lecture/12`, `#/settings/assistant`, `#/courses/Fiqh`.

## Setup and System check

`SetupGuide` has four steps. Each can be skipped, and the guide returns to the first unfinished one. The steps reuse the Settings panels.

`server/assemblyai_cli.py` finds, installs and signs in to AssemblyAI's own tool ([source](https://github.com/AssemblyAI/cli)). The page can only choose from a fixed list of install methods, never send a command. Nothing runs until the box beside the shown command is ticked. The tool is not offered on Windows, where a key does the same job. A key is enough on every system.

## Tests

```bash
python -m unittest discover -s tests
cd frontend && npm test
```

The Python tests use stand-in servers and programs. They contact no real service and ignore keys on your computer.
