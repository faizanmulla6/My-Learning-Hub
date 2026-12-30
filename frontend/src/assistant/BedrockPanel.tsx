import { type FormEvent, useEffect, useState } from 'react'
import { asApiError, type ApiError } from '../http'
import { Choices, Field, SecretInput } from '../ui/fields'
import { ErrorNotice, Notice } from '../ui/Notice'
import { OutsideLink, Spinner } from './ConnectionResult'
import { ModelPicker } from './ModelPicker'
import { providerApi } from './provider-api'
import { setProviders } from './provider-store'
import type { Provider, ProviderSettings } from './types'
import type { Connection } from './useConnection'

type Auth = NonNullable<ProviderSettings['auth']>
const EMPTY = { access_key: '', secret_key: '', session_token: '' }

export function BedrockPanel({ provider, connection }: { provider: Provider; connection: Connection }) {
  const { config } = provider
  const [auth, setAuth] = useState<Auth>(config.auth ?? 'default')
  const [region, setRegion] = useState(config.region ?? 'us-east-1')
  const [profile, setProfile] = useState(config.profile ?? '')
  const [key, setKey] = useState('')
  const [temporary, setTemporary] = useState(EMPTY)
  const [options, setOptions] = useState<{ profiles: string[]; regions: string[] }>({ profiles: [], regions: [] })
  const [missing, setMissing] = useState<ApiError | null>(null)
  const { busy } = connection
  const signedIn = Boolean(provider.status?.facts.length || connection.result?.facts.length)

  useEffect(() => {
    providerApi.bedrockOptions().then(setOptions, (error) => setMissing(asApiError(error)))
  }, [])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void connection.run('connect', async () => {
      if (auth === 'temporary' && temporary.access_key) {
        setProviders(await providerApi.bedrockTemporary(temporary))
        setTemporary(EMPTY)
      }
      await connection.change({ auth, region, profile, ...(auth === 'api_key' && key.trim() ? { api_key: key.trim() } : {}) })
      setKey('')
    })
  }

  if (missing) return <ErrorNotice error={missing} />
  return (
    <div className="space-y-5">
      <Notice tone="warn" title="AWS charges your account for every request">
        Prices depend on the model.{' '}
        <OutsideLink href="https://aws.amazon.com/bedrock/pricing/">See Bedrock prices</OutsideLink>
      </Notice>
      <form className="space-y-4" onSubmit={submit}>
        <Choices<Auth>
          label="How you sign in to AWS"
          value={auth}
          onChange={setAuth}
          options={[
            { value: 'default', label: 'This computer’s AWS setup' },
            { value: 'profile', label: 'A named profile' },
            { value: 'temporary', label: 'Temporary keys' },
            { value: 'api_key', label: 'Bedrock API key' },
          ]}
        />
        {auth === 'default' && <p className="hint">Uses whatever the AWS tools here already use: environment variables, your default profile or single sign-on.</p>}
        {auth === 'profile' && (
          <Field
            label="Profile"
            hint={options.profiles.length ? 'From the AWS files on this computer. If it uses single sign-on, run aws sso login first.' : 'No profiles were found. Run aws configure to make one, then reload.'}
          >
            {(ids) => (
              <select {...ids} className="field" value={profile} onChange={(e) => setProfile(e.target.value)}>
                <option value="">Choose a profile</option>
                {options.profiles.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            )}
          </Field>
        )}
        {auth === 'temporary' && (
          <div className="space-y-3">
            <p className="hint">
              {provider.temporary_keys ? 'Temporary keys are in use. Paste new ones when they expire.' : 'Kept in memory only. They are gone when the app restarts.'}
            </p>
            {(
              [
                ['access_key', 'Access key ID'],
                ['secret_key', 'Secret access key'],
                ['session_token', 'Session token'],
              ] as const
            ).map(([name, label]) => (
              <Field key={name} label={label}>
                {(ids) => <SecretInput {...ids} value={temporary[name]} onChange={(e) => setTemporary({ ...temporary, [name]: e.target.value })} />}
              </Field>
            ))}
          </div>
        )}
        {auth === 'api_key' && (
          <Field label="Bedrock API key" hint={provider.key_set ? `A key ending in ${provider.key_hint || '…'} is saved.` : <OutsideLink href={provider.key_url}>Make one in the AWS console</OutsideLink>}>
            {(ids) => <SecretInput {...ids} value={key} onChange={(e) => setKey(e.target.value)} />}
          </Field>
        )}
        <Field label="Region" hint="Your lecture text is processed here, or in nearby regions if you pick a cross-region model.">
          {(ids) => (
            <select {...ids} className="field max-w-60" value={region} onChange={(e) => setRegion(e.target.value)}>
              {[...new Set([region, ...options.regions])].sort().map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          )}
        </Field>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={!!busy || (auth === 'profile' && !profile) || (auth === 'api_key' && !key.trim() && !provider.key_set) || (auth === 'temporary' && !temporary.access_key && !provider.temporary_keys)}
        >
          {(busy === 'connect' || busy === 'change') && <Spinner />}
          Save and check sign-in
        </button>
      </form>
      {(signedIn || config.model || provider.key_set) && (
        <>
          <ModelPicker provider={provider} value={config.model ?? ''} disabled={!!busy} onPick={(model) => connection.change({ model })} />
          <p className="hint">
            Being signed in does not mean your account may use every model.{' '}
            <OutsideLink href={provider.docs_url}>How model access works</OutsideLink>
          </p>
        </>
      )}
    </div>
  )
}
