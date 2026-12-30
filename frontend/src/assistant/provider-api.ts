import { json, request } from '../http'
import type { ChatGPTLogin, CheckResult, ProviderDraft, ProviderList, ProviderModel } from './types'

const root = '/api/providers'

export const providerApi = {
  list: () => request<ProviderList>(root),
  save: (id: string, changes: ProviderDraft) => request<ProviderList>(`${root}/${id}`, json('PUT', changes)),
  /** With no draft this checks, and remembers, the saved settings. */
  check: (id: string, draft?: ProviderDraft) => request<CheckResult>(`${root}/${id}/check`, json('POST', draft)),
  models: (id: string, draft?: ProviderDraft) =>
    request<{ models: ProviderModel[] }>(`${root}/${id}/models`, json('POST', draft)),
  /** Sends one real message. May cost money, so always ask first where billing applies. */
  tryIt: (id: string) =>
    request<{ reply: string; model: string; status: CheckResult }>(`${root}/${id}/try`, json('POST')),
  activate: (id: string) => request<ProviderList>(`${root}/active`, json('POST', { provider: id })),
  disconnect: (id: string, forget = false) =>
    request<ProviderList>(`${root}/${id}/credentials${forget ? '?forget=1' : ''}`, { method: 'DELETE' }),
  scanLocal: () => request<{ found: { provider: string; base_url: string }[] }>(`${root}/local/scan`),
  startLogin: (newAccount = false) =>
    request<{ auth_url: string }>(`${root}/chatgpt/login`, json('POST', { new_account: newAccount })),
  loginStatus: () => request<ChatGPTLogin>(`${root}/chatgpt/login`),
  cancelLogin: () => request<{ status: string }>(`${root}/chatgpt/login`, { method: 'DELETE' }),
  bedrockOptions: () => request<{ profiles: string[]; regions: string[] }>(`${root}/bedrock/options`),
  bedrockTemporary: (keys: { access_key: string; secret_key: string; session_token: string }) =>
    request<ProviderList>(`${root}/bedrock/temporary`, json('POST', keys)),
}
