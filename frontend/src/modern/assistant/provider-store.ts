import { useSyncExternalStore } from 'react'
import { type ApiError, asApiError } from '../http'
import { providerApi } from './provider-api'
import type { Provider, ProviderList } from './types'

interface State {
  list: ProviderList | null
  error: ApiError | null
}

let state: State = { list: null, error: null }
const listeners = new Set<() => void>()

function set(next: State) {
  state = next
  listeners.forEach((listener) => listener())
}

export function setProviders(list: ProviderList) {
  set({ list, error: null })
}

export async function refreshProviders(): Promise<void> {
  try {
    setProviders(await providerApi.list())
  } catch (error) {
    set({ ...state, error: asApiError(error) })
  }
}

export function useProviders() {
  const { list, error } = useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, () => state)
  const active: Provider | null = list?.providers.find((p) => p.id === list.active) ?? null
  return { list, error, active }
}
