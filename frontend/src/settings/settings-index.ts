import {
  BookType,
  Bot,
  CalendarCheck,
  FolderArchive,
  Library,
  type LucideIcon,
  Mic,
  NotebookPen,
  Palette,
  Stethoscope,
} from 'lucide-react'

export const SECTIONS = [
  { id: 'appearance', label: 'Appearance', about: 'Theme and where the navigation sits', icon: Palette },
  { id: 'assistant', label: 'AI assistant', about: 'Who writes your notes and answers questions', icon: Bot },
  { id: 'transcription', label: 'Transcription', about: 'Turning audio and pictures into text', icon: Mic },
  { id: 'notes', label: 'Notes and prompts', about: 'Depth, style, contents and instructions', icon: NotebookPen },
  { id: 'reading', label: 'Reading and fonts', about: 'Fonts for each language, and book colours', icon: BookType },
  { id: 'study', label: 'Study goals', about: 'Daily targets and notes language', icon: CalendarCheck },
  { id: 'sources', label: 'Sources and references', about: 'Libraries used to check quotations', icon: Library },
  { id: 'files', label: 'Files and backup', about: 'Backup, Obsidian, Claude and deleting data', icon: FolderArchive },
  { id: 'system', label: 'System check', about: 'What is installed and working', icon: Stethoscope },
] as const satisfies readonly { id: string; label: string; about: string; icon: LucideIcon }[]

export type SectionId = (typeof SECTIONS)[number]['id']

export function isSection(id: string): id is SectionId {
  return SECTIONS.some((section) => section.id === id)
}

/** Everything settings search can find. Add a line here when you add a setting. */
export const SETTINGS_ENTRIES: { section: SectionId; label: string; words: string }[] = [
  { section: 'appearance', label: 'Theme', words: 'colour color dark light mode night lapis parchment fajr zellij majlis proof grove sanctuary isha astrolabe contrast' },
  { section: 'appearance', label: 'Match the system theme', words: 'automatic dark light' },
  { section: 'appearance', label: 'Navigation position', words: 'sidebar taskbar bottom top right left dock move menu' },
  { section: 'appearance', label: 'Icons only navigation', words: 'compact collapse sidebar' },
  { section: 'assistant', label: 'ChatGPT plan', words: 'openai codex subscription sign in plus pro' },
  { section: 'assistant', label: 'Free models with OpenRouter', words: 'openrouter free api key' },
  { section: 'assistant', label: 'Google Gemini', words: 'api key google' },
  { section: 'assistant', label: 'Claude API', words: 'anthropic api key' },
  { section: 'assistant', label: 'OpenAI API', words: 'gpt api key' },
  { section: 'assistant', label: 'Groq, Hugging Face and Ollama Cloud', words: 'api key open models' },
  { section: 'assistant', label: 'Amazon Bedrock', words: 'aws profile region iam' },
  { section: 'assistant', label: 'Models on this computer', words: 'local offline ollama lm studio llama.cpp vllm server' },
  { section: 'assistant', label: 'Custom server', words: 'openai compatible base url endpoint' },
  { section: 'assistant', label: 'Model', words: 'choose change model id' },
  { section: 'transcription', label: 'Whisper', words: 'offline audio speech text' },
  { section: 'transcription', label: 'AssemblyAI', words: 'cloud audio speech key cli tool assembly' },
  { section: 'transcription', label: 'Reading text in pictures', words: 'ocr image photo upload' },
  { section: 'notes', label: 'Notes depth, level and style', words: 'brief exhaustive beginner advanced bullets' },
  { section: 'notes', label: 'What notes include', words: 'mind map tables definitions questions takeaways timestamps' },
  { section: 'notes', label: 'Detailed notes prompt', words: 'template eight sections' },
  { section: 'notes', label: 'Revision notes prompt', words: 'concise template' },
  { section: 'notes', label: 'Rules for each language', words: 'urdu roman arabic english prompt' },
  { section: 'reading', label: 'Fonts for notes', words: 'english urdu arabic quran hadith heading body nastaliq' },
  { section: 'reading', label: 'Fonts and size for exams', words: 'exam text size' },
  { section: 'reading', label: 'Book reading colours', words: 'sepia night sage reader shamela' },
  { section: 'study', label: 'Daily minutes', words: 'target goal time' },
  { section: 'study', label: 'Daily flashcards', words: 'target goal cards' },
  { section: 'study', label: 'Notes language', words: 'default output english urdu arabic' },
  { section: 'sources', label: 'Checking quotations', words: 'mcp verification asbab tafsir hadith grading cached' },
  { section: 'sources', label: 'Connected libraries', words: 'mcp server qaf dalail shamela add' },
  { section: 'files', label: 'Back up and restore', words: 'download zip export' },
  { section: 'files', label: 'Obsidian folder', words: 'vault sync markdown' },
  { section: 'files', label: 'Read this library from Claude', words: 'mcp server connect desktop code personal notes' },
  { section: 'files', label: 'Delete study data', words: 'reset clear erase' },
  { section: 'system', label: 'System check', words: 'ffmpeg pdf youtube yt-dlp installed status' },
  { section: 'system', label: 'Run setup again', words: 'wizard guide onboarding' },
]
