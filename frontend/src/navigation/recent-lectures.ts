import type { Lecture } from '../types'

const KEY = 'mlh_recent_lectures'

export function readRecent(): number[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(raw) ? raw.filter((id): id is number => typeof id === 'number') : []
  } catch {
    return []
  }
}

export function rememberLecture(id: number): number[] {
  const next = [id, ...readRecent().filter((other) => other !== id)].slice(0, 8)
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // The list is a convenience. Losing it is harmless.
  }
  return next
}

export function recentLectures(ids: number[], lectures: Lecture[], count: number): Lecture[] {
  return ids
    .map((id) => lectures.find((lecture) => lecture.id === id))
    .filter((lecture): lecture is Lecture => lecture !== undefined)
    .slice(0, count)
}
