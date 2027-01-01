import { getAuthToken } from './api.ts'

/** What the server says when something fails: plain words first, details for those who want them. */
export class ApiError extends Error {
  code: string
  hint: string
  detail: string
  retryable: boolean

  constructor(message: string, extra: { code?: string; hint?: string; detail?: string; retryable?: boolean } = {}) {
    super(message)
    this.name = 'ApiError'
    this.code = extra.code ?? ''
    this.hint = extra.hint ?? ''
    this.detail = extra.detail ?? ''
    this.retryable = extra.retryable ?? false
  }
}

export function asApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  return new ApiError(error instanceof Error ? error.message : 'Something went wrong.')
}

async function send(url: string, options: RequestInit): Promise<Response> {
  const headers = new Headers(options.headers)
  const token = getAuthToken()
  if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`)
  try {
    return await fetch(url, { ...options, headers })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError('The app cannot reach its server.', {
      code: 'server_down',
      hint: 'Check that it is still running, then try again.',
      retryable: true,
    })
  }
}

async function failure(res: Response): Promise<ApiError> {
  const data = await res.json().catch(() => null)
  if (data?.error) return new ApiError(data.error, data)
  // The dev proxy answers 500 or 502 with no body when the server is not running.
  if (res.status >= 500)
    return new ApiError('The app’s server did not answer properly.', {
      code: 'server_down',
      hint: 'Check that it is still running, then try again.',
      detail: `HTTP ${res.status}`,
      retryable: true,
    })
  return new ApiError(`Request failed (${res.status}).`)
}

export async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await send(url, options)
  if (!res.ok) throw await failure(res)
  return (await res.json().catch(() => ({}))) as T
}

export function json(method: string, body?: unknown): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }
}

/** Reads a server-sent event stream. Each event is one JSON object. */
export async function* streamEvents<T>(url: string, options: RequestInit): AsyncGenerator<T> {
  const res = await send(url, options)
  if (!res.ok) throw await failure(res)
  if (!res.body) return
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) return
      buffer += value
      const parts = buffer.split('\n\n')
      buffer = parts.pop() ?? ''
      for (const part of parts) if (part.startsWith('data: ')) yield JSON.parse(part.slice(6)) as T
    }
  } finally {
    void reader.cancel().catch(() => {})
  }
}
