# Interface: themes, navigation, setup

## Themes

Colours are in `frontend/src/styles/themes.css` and the list is in `frontend/src/theme/themes.ts`. Each theme sets about a dozen colours. The rest are mixed from them.

To add one, add a block and a list entry, then run `npm test` in `frontend`. The test checks text, field edges, the focus ring and the navigation against WCAG AA in every theme.

Theme ids are saved on people's devices, so never rename one. `classic`, `light`, `dark` and `emerald` date from before the redesign and now show as Lapis, Parchment, Grove and Sanctuary.

Use tokens (`bg-surface`, `text-ink-2`, `border-line`) in components. Tailwind's own palette is switched off, so `bg-blue-500` does nothing.

- `ink`, `ink-2`, `ink-3`: text, strongest first
- `canvas`, `surface`, `raised`, `sunken`, `subtle`: backgrounds
- `accent`: the main action. `rubric`: the second ink, used sparingly
- `ok`, `warn`, `bad`, `info`: status only, never decoration

## Navigation

`NavigationShell` draws one bar (side, top or taskbar) and one `<main>`. Moving the bar never remounts the page, so typed text, playback and scroll stay.

People can drag the handle to an edge, press it for a menu, or use Settings > Appearance. Below 768px there is a menu button instead.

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
