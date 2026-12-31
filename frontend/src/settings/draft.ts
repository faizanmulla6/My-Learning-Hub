import type { AppSettings } from '../types'

/** Settings changed on the page and not saved yet. */
export type Draft = Partial<AppSettings>

/**
 * Only the fields that differ. Saving the whole object instead would send back old values of
 * settings that another panel, tab or interface has changed since the page loaded.
 */
export function changedFields(before: Draft, after: Draft): Draft {
  return Object.fromEntries(Object.entries(after).filter(([key, value]) => value !== before[key as keyof AppSettings]))
}
