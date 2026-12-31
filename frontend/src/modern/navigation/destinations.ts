import {
  BookMarked,
  BookOpen,
  Brain,
  CalendarCheck,
  FileInput,
  GraduationCap,
  Layers,
  LayoutDashboard,
  Library,
  type LucideIcon,
  PlusCircle,
  Settings,
} from 'lucide-react'
import type { AppView } from './route'

export interface Destination {
  id: Exclude<AppView, 'studio'>
  label: string
  icon: LucideIcon
  /** Other words people might search for. */
  words: string
}

export const GROUPS: { name: string; items: Destination[] }[] = [
  {
    name: 'Study',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, words: 'home today progress' },
      { id: 'courses', label: 'Academic', icon: GraduationCap, words: 'courses lectures subjects videos' },
      { id: 'hifz', label: 'Hifz & Mutoon', icon: Brain, words: 'memorise memorize quran matn' },
      { id: 'flashcards', label: 'Flashcards', icon: Layers, words: 'revision quiz review cards' },
      { id: 'study_plan', label: 'Study plan', icon: CalendarCheck, words: 'schedule calendar timetable' },
    ],
  },
  {
    name: 'Library',
    items: [
      { id: 'library', label: 'Knowledge library', icon: BookOpen, words: 'notes search saved' },
      { id: 'books', label: 'Books library', icon: BookMarked, words: 'shamela pdf reader kitab' },
      { id: 'sources', label: 'Islamic sources', icon: Library, words: 'quran hadith fatwa tafsir' },
    ],
  },
  {
    name: 'Bring in',
    items: [
      { id: 'import', label: 'YouTube import', icon: PlusCircle, words: 'add video playlist audio upload' },
      { id: 'converter', label: 'PDF to Mutoon', icon: FileInput, words: 'convert matn scan' },
    ],
  },
]

export const SETTINGS: Destination = {
  id: 'settings',
  label: 'Settings',
  icon: Settings,
  words: 'preferences options theme provider',
}

export const DESTINATIONS: Destination[] = [...GROUPS.flatMap((group) => group.items), SETTINGS]
