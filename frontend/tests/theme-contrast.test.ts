import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { THEMES } from '../src/theme/themes.ts'
import { UI_THEME_OPTIONS } from '../src/uiTheme.ts'

type Rgb = [number, number, number]

function read(file: string) {
  const css = readFileSync(new URL(file, import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@media print[\s\S]*$/, '')
  const blocks = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selector: selector.trim(),
    values: [...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()] as const),
  }))
  return { css, blocks }
}
type Sheet = ReturnType<typeof read>

const modern = read('../src/styles/themes.css')
/** Classic has its own values for the same names, because it shares components with Modern. */
const classic = read('../src/index.css')

/** Every token of a theme, later blocks winning as they do in the browser. */
function tokensOf(id: string, { blocks }: Sheet): Map<string, string> {
  const own = `[data-ui-theme="${id}"]`
  const applies = (selector: string) => {
    if (selector.includes(':not(')) return !selector.includes(own)
    return selector.split(',').some((s) => [':root', '[data-ui-theme]', own, `html${own}`].includes(s.trim()))
  }
  // Classic doubles as :root, so its own block is only the default for the others.
  return new Map(blocks.filter((b) => applies(b.selector)).flatMap((b) => b.values))
}

function colour(value: string, tokens: Map<string, string>): Rgb {
  const variable = value.match(/^var\((--[\w-]+)\)$/)
  if (variable) return colour(tokens.get(variable[1]) ?? '', tokens)
  const mix = value.match(/^color-mix\(in srgb, (var\([^)]+\)) (\d+)%, (var\([^)]+\))\)$/)
  if (mix) {
    const [a, b, share] = [colour(mix[1], tokens), colour(mix[3], tokens), Number(mix[2]) / 100]
    return a.map((part, i) => part * share + b[i] * (1 - share)) as Rgb
  }
  const clear = value.match(/^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/)
  if (clear) {
    const [under, share] = [colour('var(--surface)', tokens), Number(clear[4])]
    return under.map((part, i) => Number(clear[i + 1]) * share + part * (1 - share)) as Rgb
  }
  assert.match(value, /^#[0-9a-f]{6}$/i, `cannot read the colour "${value}"`)
  return [1, 3, 5].map((at) => Number.parseInt(value.slice(at, at + 2), 16)) as Rgb
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((part) => {
    const c = part / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

const pages = ['canvas', 'surface', 'sunken', 'raised']
/** WCAG AA: 4.5 for text, 3 for the edge of a field and the focus ring. */
const PAIRS: [front: string, backs: string[], least: number][] = [
  ['ink', [...pages, 'subtle'], 4.5],
  ['ink-2', [...pages, 'subtle'], 4.5],
  ['ink-3', pages, 4.5],
  ['accent-ink', [...pages, 'accent-soft'], 4.5],
  ['on-accent', ['accent', 'accent-strong'], 4.5],
  ['on-inverse', ['inverse'], 4.5],
  ['on-fill', ['ok', 'warn', 'bad', 'info'], 4.5],
  ['ok-ink', ['surface', 'canvas', 'ok-soft'], 4.5],
  ['warn-ink', ['surface', 'canvas', 'warn-soft'], 4.5],
  ['bad-ink', ['surface', 'canvas', 'bad-soft'], 4.5],
  ['info-ink', ['surface', 'canvas', 'info-soft'], 4.5],
  ['nav-ink', ['nav', 'nav-hover'], 4.5],
  ['nav-strong', ['nav', 'nav-hover'], 4.5],
  ['nav-active-ink', ['nav-active'], 4.5],
  ['line-strong', ['surface', 'canvas'], 3],
  ['focus', ['surface', 'canvas'], 3],
]

function poorPairs(tokens: Map<string, string>, pairs = PAIRS): string[] {
  return pairs.flatMap(([front, backs, least]) =>
    backs.flatMap((back) => {
      const ratio = contrast(colour(`var(--${front})`, tokens), colour(`var(--${back})`, tokens))
      return ratio < least ? [`${front} on ${back}: ${ratio.toFixed(2)}, needs ${least}`] : []
    }),
  )
}

for (const theme of THEMES) {
  test(`${theme.name} is readable`, () => {
    assert.ok(modern.css.includes(`[data-ui-theme="${theme.id}"]`), 'theme has no colours')
    assert.deepEqual(poorPairs(tokensOf(theme.id, modern)), [])
  })
}

// Classic never puts text on a solid status colour, and draws its field edges in a pale grey throughout.
const CLASSIC_PAIRS = PAIRS.filter(([front]) => front !== 'line-strong' && front !== 'on-fill')
for (const theme of UI_THEME_OPTIONS) {
  test(`Classic, ${theme.name} is readable`, () => {
    assert.deepEqual(poorPairs(tokensOf(theme.id, classic), CLASSIC_PAIRS), [])
  })
}
