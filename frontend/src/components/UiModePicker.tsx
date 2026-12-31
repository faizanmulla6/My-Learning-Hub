import { LayoutTemplate, Sparkles } from 'lucide-react';
import { getUiMode, switchUiMode, type UiMode } from '../uiMode';

const OPTIONS: { id: UiMode; title: string; subtitle: string; badge: string }[] = [
  {
    id: 'classic',
    title: 'Classic UI',
    subtitle: 'Original white & cobalt layout with 4 optional Fahm themes, tabbed Settings, and all PR #1 features.',
    badge: 'Default',
  },
  {
    id: 'modern',
    title: 'Modern UI (PR #1)',
    subtitle: 'Full PR #1 redesign with 10 themes (Lapis, Parchment, Fajr, Zellij, Majlis, Isha, Astrolabe, etc.) and new layouts.',
    badge: 'New',
  },
];

export function UiModePicker() {
  const current = getUiMode();

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {OPTIONS.map((opt) => {
        const active = current === opt.id;
        const Icon = opt.id === 'classic' ? LayoutTemplate : Sparkles;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => {
              if (!active) switchUiMode(opt.id);
            }}
            className={`rounded-xl border p-4 text-left transition ${
              active
                ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600'
                : 'border-slate-200 bg-slate-50/60 hover:border-blue-300 hover:bg-slate-100'
            }`}
          >
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Icon className={`h-4 w-4 ${active ? 'text-blue-600' : 'text-slate-500'}`} />
                {opt.title}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  active ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-600'
                }`}
              >
                {active ? 'Active' : opt.badge}
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-600">{opt.subtitle}</p>
          </button>
        );
      })}
    </div>
  );
}
