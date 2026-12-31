/** Classic's settings tabs, with the address of each. Modern's names are used wherever it has the same page. */
export const SECTION_ADDRESS = {
  providers: 'assistant',
  notes: 'notes',
  prompts: 'prompts',
  fonts: 'appearance',
  study: 'study',
  system: 'system',
  mcp: 'sources',
  claude: 'claude',
} as const

export type ClassicSection = keyof typeof SECTION_ADDRESS

/** Pages that are separate in Modern, or had another name, and share a tab here. */
const ALSO: Record<string, ClassicSection> = {
  reading: 'fonts',
  look: 'fonts',
  theme: 'fonts',
  navigation: 'fonts',
  files: 'study',
  transcription: 'system',
  access: 'claude',
}

export function classicSection(address = ''): ClassicSection {
  const name = address.toLowerCase()
  const tabs = Object.keys(SECTION_ADDRESS) as ClassicSection[]
  return tabs.find((tab) => tab === name || SECTION_ADDRESS[tab] === name) ?? ALSO[name] ?? 'providers'
}
