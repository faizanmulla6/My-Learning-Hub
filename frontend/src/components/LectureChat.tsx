import { Send, Square } from 'lucide-react'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Spinner } from '../assistant/ConnectionResult'
import { useProviders } from '../assistant/provider-store'
import { type ApiError, asApiError, ApiError as Failure, json, streamEvents } from '../http'
import { routeHash } from '../navigation/route'
import type { ChatMessage } from '../types'
import { ErrorNotice, Notice } from '../ui/Notice'

const STARTERS = ['Summarize the main argument in 5 bullets', 'What Quran or Hadith references were mentioned?', 'Explain the key concepts simply']
const USAGE = 'https://chatgpt.com/settings/usage'

type Event = { text?: string; done?: boolean; truncated?: boolean; error?: string; code?: string; hint?: string; detail?: string }

interface Props {
  lectureId: number
  messages: ChatMessage[]
  onMessages: (messages: ChatMessage[]) => void
}

export function LectureChat({ lectureId, messages, onMessages }: Props) {
  const { active } = useProviders()
  const [input, setInput] = useState('')
  const [answer, setAnswer] = useState<string | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [cut, setCut] = useState(false)
  const running = useRef<AbortController | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const onPlan = active?.id === 'chatgpt'

  useEffect(() => () => running.current?.abort(), [])
  // Braces matter: newer browsers return a promise here, and React would call it as clean-up.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [messages.length, answer])

  const ask = async (event: FormEvent) => {
    event.preventDefault()
    const question = input.trim()
    if (!question || answer !== null) return
    const control = new AbortController()
    running.current = control
    const asked: ChatMessage[] = [...messages, { role: 'user', content: question }]
    onMessages(asked)
    setInput('')
    setAnswer('')
    setError(null)
    setCut(false)
    let text = ''
    try {
      const request = { ...json('POST', { question, history: messages }), signal: control.signal }
      for await (const part of streamEvents<Event>(`/api/lectures/${lectureId}/chat/stream`, request)) {
        if (part.error) throw new Failure(part.error, part)
        if (part.text) setAnswer((text += part.text))
        if (part.truncated) setCut(true)
      }
    } catch (caught) {
      if (!control.signal.aborted) {
        setError(asApiError(caught))
        if (!text) setInput(question)
      }
    } finally {
      if (text) onMessages([...asked, { role: 'assistant', content: text }])
      else onMessages(messages)
      setAnswer(null)
    }
  }

  return (
    <div className="flex min-h-[26rem] flex-col gap-3 rounded-lg border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="sheet-title">Ask about this lecture</h3>
          <p className="hint">Answers come from the transcript, the study notes and your own notes. Check anything important in the source.</p>
        </div>
        {messages.length > 0 && answer === null && (
          <button type="button" className="btn" onClick={() => onMessages([])}>
            Clear chat
          </button>
        )}
      </div>

      <div className="max-h-[55dvh] flex-1 space-y-4 overflow-y-auto rounded-sm bg-sunken p-4" role="log" aria-label="Conversation" tabIndex={0}>
        {messages.length === 0 && (
          <ul className="space-y-1">
            {STARTERS.map((text) => (
              <li key={text}>
                <button type="button" className="link text-start text-sm" onClick={() => setInput(text)}>
                  {text}
                </button>
              </li>
            ))}
          </ul>
        )}
        {messages.map((message, index) =>
          message.role === 'user' ? (
            <p key={index} dir="auto" className="ms-auto w-fit max-w-[85%] rounded-md border border-line bg-surface px-3.5 py-2 text-sm whitespace-pre-wrap">
              {message.content}
            </p>
          ) : (
            <div key={index} dir="auto" className="study-prose max-w-prose text-sm">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
            </div>
          ),
        )}
        {answer !== null && (
          <div dir="auto" className="study-prose max-w-prose text-sm" aria-busy="true">
            {answer ? (
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{answer}</ReactMarkdown>
            ) : (
              <span className="hint inline-flex items-center gap-2">
                <Spinner /> Reading the lecture
              </span>
            )}
          </div>
        )}
        <div ref={end} />
      </div>

      {cut && <Notice tone="warn">The answer reached the model’s length limit and stops early.</Notice>}
      {error && (
        <ErrorNotice
          error={error}
          actions={
            onPlan && error.code === 'quota_exhausted' ? (
              <a className="btn btn-primary" href={USAGE} target="_blank" rel="noreferrer">
                Manage usage
              </a>
            ) : (
              <a className="btn" href={routeHash('settings', 'assistant')}>
                AI assistant settings
              </a>
            )
          }
        />
      )}

      <form onSubmit={ask} className="flex items-center gap-2">
        <input className="field" dir="auto" aria-label="Your question" placeholder="Ask about this lecture" value={input} onChange={(e) => setInput(e.target.value)} />
        {answer !== null ? (
          <button type="button" className="btn shrink-0" onClick={() => running.current?.abort()}>
            <Square className="h-3.5 w-3.5" />
            Stop
          </button>
        ) : (
          <button type="submit" className="btn btn-primary shrink-0" disabled={!input.trim() || !active}>
            <Send className="h-4 w-4" />
            Send
          </button>
        )}
      </form>
      <p className="hint">
        {active ? (
          <>
            {onPlan ? 'Using ChatGPT plan' : `Answered by ${active.name}${active.config.model ? `, ${active.config.model}` : ''}`}.{' '}
            {onPlan && (
              <a className="link" href={USAGE} target="_blank" rel="noreferrer">
                Manage usage
              </a>
            )}
          </>
        ) : (
          <a className="link" href={routeHash('settings', 'assistant')}>
            Choose an AI assistant to ask questions
          </a>
        )}
      </p>
    </div>
  )
}
