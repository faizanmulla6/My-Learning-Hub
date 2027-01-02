import { useState } from 'react';
import {
  Activity,
  BookOpen,
  FileText,
  Hash,
  Lightbulb,
  Loader2,
  ShieldCheck,
  Tag,
  Users,
} from 'lucide-react';
import type { TranscriptionIntelligence } from '../types';

interface Props {
  intelligence?: TranscriptionIntelligence;
  hasTranscript: boolean;
  analyzing: boolean;
  error: string;
  onAnalyze: () => void;
  onJump: (seconds: number) => void;
}

type IntelSubTab = 'summary' | 'chapters' | 'sentiment' | 'entities' | 'phrases' | 'topics';

function formatTs(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return h > 0
    ? `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${rem.toString().padStart(2, '0')}`
    : `${m.toString().padStart(2, '0')}:${rem.toString().padStart(2, '0')}`;
}

// Turns raw API keys such as "person_name" or "POSITIVE" into "Person name" / "Positive".
function readableLabel(raw: string): string {
  const text = (raw || '').replace(/_/g, ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export default function IntelligencePanel({
  intelligence,
  hasTranscript,
  analyzing,
  error,
  onAnalyze,
  onJump,
}: Props) {
  const [subTab, setSubTab] = useState<IntelSubTab>('chapters');

  const intel = intelligence || {};
  const chapters = intel.chapters || [];
  const summary = intel.summary || '';
  const sentiments = intel.sentimentAnalysis || [];
  const entities = intel.entities || [];
  const phrases = intel.keyPhrases || [];
  const topicSummary = (intel.topics?.summary || {}) as Record<string, number>;
  const safetyResults = intel.contentSafety?.results || [];
  const hasAny =
    Boolean(summary) ||
    chapters.length > 0 ||
    sentiments.length > 0 ||
    entities.length > 0 ||
    phrases.length > 0 ||
    Object.keys(topicSummary).length > 0;

  const posCount = sentiments.filter((s) => s.sentiment === 'POSITIVE').length;
  const neuCount = sentiments.filter((s) => s.sentiment === 'NEUTRAL').length;
  const negCount = sentiments.filter((s) => s.sentiment === 'NEGATIVE').length;
  const sentTotal = Math.max(1, sentiments.length);

  const groupedEntities = entities.reduce<Record<string, typeof entities>>((acc, e) => {
    const key = e.entityType || 'OTHER';
    if (!acc[key]) acc[key] = [];
    acc[key].push(e);
    return acc;
  }, {});

  const sortedTopics = Object.entries(topicSummary)
    .map(([k, v]) => [k, Number(v) || 0] as [string, number])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-ink" title="Powered by Transcriptr Studio">
            Transcript intelligence
          </h3>
        </div>
        <button
          onClick={onAnalyze}
          disabled={analyzing || !hasTranscript}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {analyzing ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Analyzing...
            </>
          ) : (
            <>
              <Lightbulb className="h-3.5 w-3.5" />
              {hasAny ? 'Re-analyze with AI' : 'Analyze with AI'}
            </>
          )}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {!hasAny ? (
        <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 space-y-2">
          <p>
            {hasTranscript
              ? 'No intelligence report yet. Click Analyze with AI above (or enable AI Intelligence toggles when transcribing with AssemblyAI).'
              : 'Extract or add a transcript first to run intelligence analysis.'}
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5 border-b border-slate-100 pb-3">
            {[
              { id: 'chapters', label: `Chapters (${chapters.length})`, icon: BookOpen },
              { id: 'summary', label: 'Summary', icon: FileText },
              { id: 'sentiment', label: `Sentiment (${sentiments.length})`, icon: Activity },
              { id: 'entities', label: `Entities (${entities.length})`, icon: Users },
              { id: 'phrases', label: `Key phrases (${phrases.length})`, icon: Hash },
              { id: 'topics', label: `Topics (${sortedTopics.length})`, icon: Tag },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setSubTab(t.id as IntelSubTab)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                    subTab === t.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {subTab === 'chapters' && (
            <div className="space-y-2.5">
              {chapters.length === 0 ? (
                <p className="text-xs text-slate-500">No chapters detected.</p>
              ) : (
                chapters.map((ch, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-semibold text-ink" title={ch.gist || undefined}>
                          {ch.headline || ch.gist || `Chapter ${idx + 1}`}
                        </h4>
                      </div>
                      <button
                        onClick={() => onJump(ch.start)}
                        className="shrink-0 rounded bg-blue-50 px-2 py-0.5 font-mono-ts text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        {formatTs(ch.start)}
                      </button>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{ch.summary}</p>
                  </div>
                ))
              )}
            </div>
          )}

          {subTab === 'summary' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs leading-relaxed text-slate-700 whitespace-pre-line">
              {summary || 'No summary available. Enable Summarization in AssemblyAI or click Analyze with AI.'}
            </div>
          )}

          {subTab === 'sentiment' && (
            <div className="space-y-3">
              {sentiments.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-medium">
                    <span className="text-emerald-700">
                      Positive {Math.round((posCount / sentTotal) * 100)}% ({posCount})
                    </span>
                    <span className="text-slate-600">
                      Neutral {Math.round((neuCount / sentTotal) * 100)}% ({neuCount})
                    </span>
                    <span className="text-rose-700">
                      Negative {Math.round((negCount / sentTotal) * 100)}% ({negCount})
                    </span>
                  </div>
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className="bg-emerald-500" style={{ width: `${(posCount / sentTotal) * 100}%` }} />
                    <div className="bg-slate-400" style={{ width: `${(neuCount / sentTotal) * 100}%` }} />
                    <div className="bg-rose-500" style={{ width: `${(negCount / sentTotal) * 100}%` }} />
                  </div>
                </div>
              )}
              <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
                {sentiments.map((s, idx) => (
                  <div
                    key={idx}
                    className={`rounded-lg border p-2.5 text-xs ${
                      s.sentiment === 'POSITIVE'
                        ? 'border-emerald-200 bg-emerald-50/50'
                        : s.sentiment === 'NEGATIVE'
                        ? 'border-rose-200 bg-rose-50/50'
                        : 'border-slate-200 bg-slate-50/50'
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-[10px] font-bold text-slate-700">
                        {readableLabel(s.sentiment)} ({Math.round((s.confidence || 0) * 100)}%)
                      </span>
                      <button
                        onClick={() => onJump(s.start)}
                        className="rounded bg-white px-1.5 py-0.5 font-mono-ts text-[10px] font-semibold text-blue-700 border border-slate-200"
                      >
                        {formatTs(s.start)}
                      </button>
                    </div>
                    <p className="text-slate-700">{s.text}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {subTab === 'entities' && (
            <div className="space-y-3">
              {Object.keys(groupedEntities).length === 0 ? (
                <p className="text-xs text-slate-500">No entities detected.</p>
              ) : (
                Object.entries(groupedEntities).map(([etype, items]) => (
                  <div key={etype} className="space-y-1.5">
                    <h4 className="text-[11px] font-bold text-slate-500">
                      {readableLabel(etype)} ({items.length})
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {items.map((e, i) => (
                        <button
                          key={i}
                          onClick={() => onJump(e.start)}
                          title={`Jump to ${formatTs(e.start)}`}
                          className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-800 hover:bg-indigo-100"
                        >
                          <span>{e.text}</span>
                          <span className="font-mono-ts text-[10px] opacity-70">
                            {formatTs(e.start)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {subTab === 'phrases' && (
            <div className="flex flex-wrap gap-2">
              {phrases.length === 0 ? (
                <p className="text-xs text-slate-500">No key phrases extracted.</p>
              ) : (
                phrases.map((kp, i) => (
                  <button
                    key={i}
                    onClick={() => kp.timestamps?.[0] && onJump(kp.timestamps[0].start)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:border-indigo-300 hover:bg-indigo-50"
                  >
                    <span>{kp.text}</span>
                    <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 border border-slate-200">
                      ×{kp.count}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}

          {subTab === 'topics' && (
            <div className="space-y-4">
              <div className="space-y-2">
                {sortedTopics.length === 0 ? (
                  <p className="text-xs text-slate-500">No topics detected.</p>
                ) : (
                  sortedTopics.map(([topic, score]) => (
                    <div key={topic} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800">{topic}</span>
                        <span className="font-mono-ts text-[11px] text-slate-500">
                          {Math.round(score * 100)}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-indigo-500"
                          style={{ width: `${Math.min(100, Math.round(score * 100))}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs text-emerald-800">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                {safetyResults.length === 0
                  ? 'Content moderation: no unsafe content flagged.'
                  : `Content moderation: ${safetyResults.length} segment(s) flagged for review.`}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
