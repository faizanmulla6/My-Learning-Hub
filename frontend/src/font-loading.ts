/** Families that are not shipped with the app, and the weights the notes use. */
const GOOGLE_FAMILIES: Record<string, string> = {
  Cairo: ':wght@400;600;700',
  Harmattan: ':wght@400;700',
  Inter: ':wght@400;500;600;700',
  Lateef: ':wght@400;600;700',
  Lora: ':ital,wght@0,400;0,600;0,700;1,400',
  Merriweather: ':wght@400;700',
  Mirza: ':wght@400;600;700',
  'Noto Sans Arabic': ':wght@400;500;600;700',
  'Playfair Display': ':wght@500;700',
  Poppins: ':wght@400;500;600;700',
  'Reem Kufi': ':wght@400;600;700',
  'Roboto Slab': ':wght@400;600;700',
  'Source Serif 4': ':ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,400',
  Tajawal: ':wght@400;500;700',
}
const requested = new Set<string>()

/** Fetch only the families someone has chosen. Offline, the shipped fallbacks are used. */
export function loadFonts(names: string[]) {
  for (const name of new Set(names)) {
    if (!(name in GOOGLE_FAMILIES) || requested.has(name)) continue
    requested.add(name)
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = `https://fonts.googleapis.com/css2?family=${name.replace(/ /g, '+')}${GOOGLE_FAMILIES[name]}&display=swap`
    document.head.append(link)
  }
}
