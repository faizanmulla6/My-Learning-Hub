import { json, request } from '../http'

export type CheckState = 'ready' | 'attention' | 'missing' | 'off' | 'skipped'

export interface SystemCheckItem {
  id: string
  name: string
  state: CheckState
  meaning: string
  use: string
  action: string
  technical: string
  runs: string
}

export type SetupStep = 'look' | 'assistant' | 'transcription' | 'study' | 'assemblyai_tool' | 'whisper'
export type SetupProgress = Partial<Record<SetupStep, 'done' | 'skipped'>>

export interface SetupStatus {
  checks: SystemCheckItem[]
  progress: SetupProgress
  system: string
}

export type ToolState =
  | 'not_installed'
  | 'unsupported_system'
  | 'broken'
  | 'incompatible'
  | 'signed_out'
  | 'key_rejected'
  | 'offline'
  | 'ready'

export interface AssemblyTool {
  state: ToolState
  installed: boolean
  path: string
  on_path: boolean
  version: string
  compatible: boolean | null
  signed_in: boolean | null
  reachable: boolean | null
  detail: string
  minimum_version: string
  others: { command: string; path: string; note: string }[]
  supported_system: boolean
}

export interface InstallMethod {
  id: string
  name: string
  needs: string[]
  missing: string[]
  blocked: string
  installs: string
  available: boolean
  commands: string[]
  source: string
}

export interface SetupJob {
  id: string
  kind: 'install' | 'login'
  status: 'running' | 'done' | 'failed' | 'cancelled'
  step: number
  steps: string[]
  seconds: number
  log: string[]
  error?: { error: string; hint: string; detail: string; code: string }
}

export interface AssemblyStatus {
  tool: AssemblyTool
  methods: InstallMethod[]
  job: SetupJob | null
  key_set: boolean
  key_hint: string
  key_source: '' | 'saved' | 'environment'
}

const root = '/api/setup'

export const setupApi = {
  status: () => request<SetupStatus>(`${root}/status`),
  assembly: () => request<AssemblyStatus>(`${root}/assemblyai`),
  job: () => request<{ job: SetupJob | null }>(`${root}/assemblyai/job`),
  cancel: () => request<{ job: SetupJob | null }>(`${root}/assemblyai/job`, { method: 'DELETE' }),
  install: (method: string) =>
    request<{ job: SetupJob }>(`${root}/assemblyai/install`, json('POST', { method, agreed: true })),
  login: () => request<{ job: SetupJob }>(`${root}/assemblyai/login`, json('POST')),
  logout: () => request<{ tool: AssemblyTool }>(`${root}/assemblyai/logout`, json('POST')),
  checkKey: (api_key?: string) => request<{ ok: boolean }>(`${root}/assemblyai/check-key`, json('POST', api_key ? { api_key } : {})),
}
