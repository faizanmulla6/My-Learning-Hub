import { useCallback, useEffect, useState } from 'react';

interface SubjectData {
  subjects: string[];
  courses: { subject: string; course: string }[];
}

export function useSubjects() {
  const [data, setData] = useState<SubjectData>({ subjects: [], courses: [] });

  const reload = useCallback(() => {
    fetch('/api/subjects')
      .then((r) => r.json())
      .then(setData)
      .catch(() => {});
  }, []);

  useEffect(reload, [reload]);

  const add = async () => {
    const name = window.prompt('New subject name:')?.trim();
    if (!name) return '';
    const res = await fetch('/api/subjects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) return '';
    reload();
    return name;
  };

  return { ...data, add, reload };
}

export function SubjectSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { subjects, add } = useSubjects();
  const options = subjects.includes(value) || !value ? subjects : [...subjects, value];
  return (
    <select
      value={value}
      onChange={async (e) => {
        if (e.target.value !== '__new__') return onChange(e.target.value);
        const name = await add();
        if (name) onChange(name);
      }}
      className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm focus:border-accent focus:outline-none"
    >
      {options.map((s) => (
        <option key={s} value={s}>{s}</option>
      ))}
      <option value="__new__">+ New subject…</option>
    </select>
  );
}
