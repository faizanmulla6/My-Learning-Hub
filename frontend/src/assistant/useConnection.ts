import { useCallback, useEffect, useRef, useState } from 'react'
import { type ApiError, asApiError } from '../http'
import { providerApi } from './provider-api'
import { refreshProviders, setProviders, useProviders } from './provider-store'
import type { CheckResult, Provider, ProviderDraft } from './types'

/** Everything a provider's panel can do, with one busy flag and one error. */
export function useConnection(provider: Provider) {
  const { list } = useProviders()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState<ApiError | null>(null)
  const [result, setResult] = useState<CheckResult | null>(null)
  const [reply, setReply] = useState('')
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const run = useCallback(async (name: string, work: () => Promise<void>) => {
    setBusy(name)
    setError(null)
    setReply('')
    try {
      await work()
    } catch (caught) {
      if (alive.current) setError(asApiError(caught))
    } finally {
      if (alive.current) setBusy('')
    }
  }, [])

  const { id } = provider
  const recheck = async () => {
    const check = await providerApi.check(id)
    setResult(check)
    await refreshProviders()
    return check
  }

  /** The first assistant someone connects is the one they mean to use. Never replaces another. */
  const adoptIfFirst = async (check: CheckResult) => {
    if (!list?.active && (check.state === 'ready' || check.state === 'unverified'))
      setProviders(await providerApi.activate(id))
  }

  return {
    busy,
    error,
    result,
    reply,
    run,
    /** Try the settings first and only keep them if the provider accepts them. Returns whether they were saved. */
    connect: async (draft: ProviderDraft, anyway = false): Promise<boolean> => {
      let saved = false
      await run('connect', async () => {
        if (!anyway) {
          const check = await providerApi.check(id, draft)
          setResult(check)
          if (check.state === 'unreachable' || (check.state === 'attention' && check.code)) return
        }
        setProviders(await providerApi.save(id, draft))
        saved = true
        await adoptIfFirst(await recheck())
      })
      return saved
    },
    change: (draft: ProviderDraft) =>
      run('change', async () => {
        setProviders(await providerApi.save(id, draft))
        await adoptIfFirst(await recheck())
      }),
    check: () => run('check', async () => void (await recheck())),
    tryIt: () =>
      run('try', async () => {
        const answer = await providerApi.tryIt(id)
        setReply(answer.reply)
        setResult(answer.status)
        await refreshProviders()
      }),
    activate: () => run('activate', async () => setProviders(await providerApi.activate(id))),
    /** Leaves the app without an assistant. The sign-in or address stays. */
    stopUsing: () => run('activate', async () => setProviders(await providerApi.activate(''))),
    disconnect: (forget = false) =>
      run('disconnect', async () => {
        const next = await providerApi.disconnect(id, forget)
        setResult(null)
        setProviders(next)
        if (next.note) setReply(next.note)
      }),
  }
}

export type Connection = ReturnType<typeof useConnection>
