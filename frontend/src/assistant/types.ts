export type ProviderGroup = 'subscription' | 'key' | 'aws' | 'local' | 'custom'
export type RunsOn = 'computer' | 'network' | 'cloud' | 'unknown' | ''
export type CheckState = 'ready' | 'attention' | 'unreachable' | 'unverified'

export interface CheckResult {
  state: CheckState
  message: string
  hint: string
  facts: { label: string; value: string }[]
  code?: string
  detail?: string
  checked_at?: string
}

export interface ProviderSettings {
  model?: string
  base_url?: string
  free_only?: boolean
  allow_remote?: boolean
  max_context?: number
  region?: string
  auth?: 'default' | 'profile' | 'temporary' | 'api_key'
  profile?: string
}

export interface Provider {
  id: string
  name: string
  group: ProviderGroup
  auth: 'oauth' | 'api_key' | 'aws' | 'optional_key' | 'none'
  summary: string
  billing: string
  /** Finishes "When you use it, ..." */
  data: string
  key_url: string
  docs_url: string
  reads_pdf: boolean
  default_model: string
  default_base_url: string
  fields: string[]
  config: ProviderSettings
  configured: boolean
  runs_on: RunsOn
  status: CheckResult | null
  key_set: boolean
  key_hint: string
  key_source: '' | 'saved' | 'environment'
  account?: ChatGPTAccount
  temporary_keys?: boolean
}

export interface ProviderList {
  active: string
  providers: Provider[]
  note?: string
}

export interface ProviderModel {
  id: string
  label: string
  note?: string
  runs_on: RunsOn
  free?: boolean
  loaded?: boolean
  context?: number
}

export interface ChatGPTAccount {
  signed_in: boolean
  email?: string
  name?: string
  plan_shared?: boolean
}

export interface ChatGPTLogin {
  status: 'idle' | 'waiting' | 'done' | 'failed' | 'cancelled'
  account: ChatGPTAccount
  error?: string
  hint?: string
  code?: string
}

export interface ProviderDraft extends ProviderSettings {
  api_key?: string
}
