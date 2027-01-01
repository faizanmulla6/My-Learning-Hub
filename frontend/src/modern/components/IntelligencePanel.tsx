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
import type { TranscriptionIntelligence } from '../../types';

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
    <div className="rounded-xl border border-line bg-surface p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-ink" title="Powered by Transcriptr Studio">
            Transcript intelligence
          </h3>
        </div>
        <button
          onClick={onAnalyze}
          disabled={analyzing || !hasTranscript}
          className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-on-accent hover:bg-accent-strong disabled:opacity-50"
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
        <div className="rounded-lg border border-bad-line bg-bad-soft px-3 py-2 text-xs text-bad-ink">
          {error}
        </div>
      )}

      {!hasAny ? (
        <div className="rounded-xl bg-sunken p-8 text-center text-xs text-ink-3 space-y-2">
          <p>
            {hasTranscript
              ? 'No intelligence report yet. Click Analyze with AI above (or enable AI Intelligence toggles when transcribing with AssemblyAI).'
              : 'Extract or add a transcript first to run intelligence analysis.'}
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5 border-b border-line pb-3">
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
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-2xs font-semibold transition ${
                    subTab === t.id
                      ? 'bg-info-soft text-info-ink'
                      : 'bg-sunken text-ink-2 hover:bg-subtle'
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
                <p className="text-xs text-ink-3">No chapters detected.</p>
              ) : (
                chapters.map((ch, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl bg-sunken p-3.5 space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-semibold text-ink" title={ch.gist || undefined}>
                          {ch.headline || ch.gist || `Chapter ${idx + 1}`}
                        </h4>
                      </div>
                      <button
                        onClick={() => onJump(ch.start)}
                        className="shrink-0 rounded bg-accent-soft px-2 py-0.5 tabular-nums text-2xs font-semibold text-accent-ink hover:bg-accent-line"
                      >
                        {formatTs(ch.start)}
                      </button>
                    </div>
                    <p className="text-xs text-ink-2 leading-relaxed">{ch.summary}</p>
                  </div>
                ))
              )}
            </div>
          )}

          {subTab === 'summary' && (
            <div className="rounded-xl bg-sunken p-4 text-xs leading-relaxed text-ink-2 whitespace-pre-line">
              {summary || 'No summary available. Enable Summarization in AssemblyAI or click Analyze with AI.'}
            </div>
          )}

          {subTab === 'sentiment' && (
            <div className="space-y-3">
              {sentiments.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-2xs font-medium">
                    <span className="text-ok-ink">
                      Positive {Math.round((posCount / sentTotal) * 100)}% ({posCount})
                    </span>
                    <span className="text-ink-2">
                      Neutral {Math.round((neuCount / sentTotal) * 100)}% ({neuCount})
                    </span>
                    <span className="text-bad-ink">
                      Negative {Math.round((negCount / sentTotal) * 100)}% ({negCount})
                    </span>
                  </div>
                  <div className="flex h-2.5 w-full overflow-hidden bg-subtle">
                    <div className="bg-ok" style={{ width: `${(posCount / sentTotal) * 100}%` }} />
                    <div className="bg-ink-3" style={{ width: `${(neuCount / sentTotal) * 100}%` }} />
                    <div className="bg-bad" style={{ width: `${(negCount / sentTotal) * 100}%` }} />
                  </div>
                </div>
              )}
              <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
                {sentiments.map((s, idx) => (
                  <div
                    key={idx}
                    className={`rounded-lg p-2.5 text-xs ${
                      s.sentiment === 'POSITIVE'
                        ? 'bg-ok-soft'
                        : s.sentiment === 'NEGATIVE'
                        ? 'bg-bad-soft'
                        : 'bg-sunken'
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-2xs font-semibold text-ink-2">
                        {readableLabel(s.sentiment)} ({Math.round((s.confidence || 0) * 100)}%)
                      </span>
                      <button
                        onClick={() => onJump(s.start)}
                        className="rounded bg-surface px-1.5 py-0.5 tabular-nums text-2xs font-semibold text-accent-ink border border-line"
                      >
                        {formatTs(s.start)}
                      </button>
                    </div>
                    <p className="text-ink-2">{s.text}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {subTab === 'entities' && (
            <div className="space-y-3">
              {Object.keys(groupedEntities).length === 0 ? (
                <p className="text-xs text-ink-3">No entities detected.</p>
              ) : (
                Object.entries(groupedEntities).map(([etype, items]) => (
                  <div key={etype} className="space-y-1.5">
                    <h4 className="text-2xs font-semibold text-ink-2">
                      {readableLabel(etype)} ({items.length})
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {items.map((e, i) => (
                        <button
                          key={i}
                          onClick={() => onJump(e.start)}
                          title={`Jump to ${formatTs(e.start)}`}
                          className="inline-flex items-center gap-1 rounded-sm border border-line-strong bg-surface px-2.5 py-1 text-2xs font-medium text-ink hover:bg-subtle"
                        >
                          <span>{e.text}</span>
                          <span className="tabular-nums text-2xs opacity-70">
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
                <p className="text-xs text-ink-3">No key phrases extracted.</p>
              ) : (
                phrases.map((kp, i) => (
                  <button
                    key={i}
                    onClick={() => kp.timestamps?.[0] && onJump(kp.timestamps[0].start)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-sunken px-3 py-1.5 text-xs font-medium text-ink hover:border-info-line hover:bg-subtle"
                  >
                    <span>{kp.text}</span>
                    <span className="tabular-nums text-2xs font-bold text-info-ink">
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
                  <p className="text-xs text-ink-3">No topics detected.</p>
                ) : (
                  sortedTopics.map(([topic, score]) => (
                    <div key={topic} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-ink">{topic}</span>
                        <span className="tabular-nums text-2xs text-ink-3">
                          {Math.round(score * 100)}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden bg-subtle">
                        <div
                          className="h-full bg-info"
                          style={{ width: `${Math.min(100, Math.round(score * 100))}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="flex items-center gap-2 rounded-lg bg-ok-soft px-3 py-2 text-xs text-ok-ink">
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
