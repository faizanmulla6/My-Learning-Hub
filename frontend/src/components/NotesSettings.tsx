import type { NotePrefs } from '../types';

const DEFAULTS: NotePrefs = {
  depth: 'standard', level: 'intermediate', style: 'balanced', takeaways: 0, questions: 0,
  definitions: true, comparisons: true, practical_lessons: false, memorise: false,
  mindmap: true, timestamps: true, completeness_check: false, extra: '',
};

const CHOICES = [
  { key: 'depth', label: 'Depth (detailed notes)', options: [['brief', 'Brief'], ['standard', 'Standard'], ['exhaustive', 'Exhaustive']] },
  { key: 'level', label: 'Reader level', options: [['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced student']] },
  { key: 'style', label: 'Writing style (detailed notes)', options: [['bullets', 'Bullets'], ['balanced', 'Balanced'], ['paragraphs', 'Paragraphs']] },
] as const;

const TOGGLES = [
  ['completeness_check', 'Completeness check', 'A second AI pass compares the notes with the transcript and adds what was missed. Uses about twice the API quota or more, and is slower.'],
  ['definitions', 'Definitions and terms', ''],
  ['comparisons', 'Comparison tables', ''],
  ['practical_lessons', 'Practical lessons', 'Only advice the lecturer actually gave.'],
  ['memorise', 'To memorise list', 'Ayat, Ahadith, Duas, definitions and classifications.'],
  ['mindmap', 'Mind map (revision notes)', ''],
  ['timestamps', 'Timestamps (revision notes)', ''],
] as const;

export function NotesSettings({ value, onChange }: { value?: NotePrefs; onChange: (v: NotePrefs) => void }) {
  const prefs = { ...DEFAULTS, ...value };
  const set = (patch: Partial<NotePrefs>) => onChange({ ...prefs, ...patch });
  const button = 'rounded-lg border px-3 py-1.5 text-xs font-semibold';

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">Applies to the next notes you generate. Press Save Settings to keep changes.</p>
        <div className="flex gap-2">
          <button type="button" className={`${button} border-blue-600 text-blue-700`}
            onClick={() => set({ depth: 'exhaustive', completeness_check: true, memorise: true, questions: 10 })}>
            Use best quality
          </button>
          <button type="button" className={`${button} border-slate-200 text-slate-600`} onClick={() => onChange(DEFAULTS)}>
            Reset to default
          </button>
        </div>
      </div>

      {CHOICES.map((c) => (
        <fieldset key={c.key}>
          <legend className="mb-2 text-xs font-semibold text-slate-900">{c.label}</legend>
          <div className="flex flex-wrap gap-2">
            {c.options.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={prefs[c.key] === id}
                onClick={() => set({ [c.key]: id })}
                className={`${button} ${prefs[c.key] === id ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600'}`}>
                {label}
              </button>
            ))}
          </div>
        </fieldset>
      ))}

      <div className="flex flex-wrap gap-6">
        {([['takeaways', 'Key takeaways', [0, 5, 7, 10, 15]], ['questions', 'Revision questions', [0, 5, 10, 15, 20]]] as const).map(
          ([key, label, numbers]) => (
            <label key={key} className="text-xs font-semibold text-slate-900">
              {label}
              <select value={prefs[key]} onChange={(e) => set({ [key]: Number(e.target.value) })}
                className="ml-2 rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-normal">
                {numbers.map((n) => <option key={n} value={n}>{n || 'Automatic'}</option>)}
              </select>
            </label>
          ),
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {TOGGLES.map(([key, label, help]) => (
          <label key={key} className="flex items-start gap-2 text-xs">
            <input type="checkbox" checked={prefs[key]} onChange={(e) => set({ [key]: e.target.checked })} className="mt-0.5" />
            <span>
              <span className="font-semibold text-slate-900">{label}</span>
              {help && <span className="block text-slate-500">{help}</span>}
            </span>
          </label>
        ))}
      </div>

      <label className="block text-xs font-semibold text-slate-900">
        Your own instructions for every set of notes
        <textarea rows={3} maxLength={2000} value={prefs.extra} onChange={(e) => set({ extra: e.target.value })}
          placeholder="Example: Show differences between the madhahib in a table."
          className="mt-2 w-full rounded-xl border border-slate-300 p-3 font-normal" />
      </label>
    </div>
  );
}
