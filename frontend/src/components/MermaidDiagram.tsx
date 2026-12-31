import { useEffect, useState } from 'react';
import mermaid from 'mermaid';

mermaid.initialize({
  startOnLoad: false,
  theme: 'neutral',
  securityLevel: 'strict',
  flowchart: { useMaxWidth: true },
  mindmap: { useMaxWidth: true },
});

export function sanitizeMermaidCode(raw: string): string {
  let normalized = (raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/\t/g, '  ')
    // Convert Unicode arrows (from LaTeX cleanup or AI output) back to ASCII Mermaid arrows
    .replace(/[\u27f6\u2192\u2794\u27a1]/g, '-->')
    .replace(/[\u21d2\u27f9]/g, '==>')
    .replace(/[\u27f5\u2190]/g, '<--')
    .replace(/[\u2194\u27f7]/g, '<-->')
    .replace(/\u2014|\u2013/g, '-')
    .trim();

  if (!/^mindmap\b/i.test(normalized)) {
    // Auto-quote unquoted flowchart/graph node labels containing punctuation like : ' / ( ) ,
    normalized = normalized.replace(
      /([A-Za-z0-9_]+)\[(?!["'])([^\]\n]*[:'/(),&][^\]\n]*)\]/g,
      (_m, id: string, label: string) => `${id}["${label.replace(/"/g, "'").trim()}"]`
    );
    return normalized;
  }
  const lines = normalized.split('\n');
  const out: string[] = [lines[0].trim()];
  for (let i = 1; i < lines.length; i++) {
    const ln = lines[i];
    if (!ln.trim()) continue;
    const indent = ln.match(/^(\s*)/)?.[1] || '  ';
    let body = ln.trim();
    if (/^root\(\(.*\)\)$/.test(body) || /^root\(".*"\)$/.test(body)) {
      out.push(`${indent}${body}`);
      continue;
    }
    const rootMatch = body.match(/^root\((.+)\)$/i);
    if (rootMatch) {
      const inner = rootMatch[1].replace(/"/g, "'").trim();
      out.push(`${indent}root(("${inner}"))`);
      continue;
    }
    if (/[()[\]{}:;"']/.test(body)) {
      body = body.replace(/[()[\]{}]/g, ' ').replace(/["']/g, '').replace(/\s+/g, ' ').trim();
    }
    out.push(`${indent}${body}`);
  }
  return out.join('\n');
}

export function MermaidDiagram({ code }: { code: string }) {
  const [svg, setSvg] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const id = `sn-mmd-${Math.random().toString(36).slice(2, 9)}`;
    const clean = sanitizeMermaidCode(code);
    mermaid
      .render(id, clean)
      .then((res) => {
        if (active) {
          setSvg(res.svg);
          setFailed(false);
        }
      })
      .catch(() => {
        const orphan = document.getElementById(`d${id}`);
        if (orphan) orphan.remove();
        if (/^mindmap\b/i.test(clean)) {
          try {
            const mLines = clean.split('\n').slice(1).filter((l) => l.trim());
            const fcLines = ['flowchart LR'];
            const stack: { indent: number; nodeId: string }[] = [];
            mLines.forEach((ln, idx) => {
              const indent = (ln.match(/^(\s*)/)?.[1] || '').length;
              const label = ln
                .trim()
                .replace(/^root\(\("?|"?\)\)$/g, '')
                .replace(/["'()[\]{}]/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
              const nid = `N${idx}`;
              fcLines.push(`  ${nid}["${label}"]`);
              while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
                stack.pop();
              }
              if (stack.length > 0) {
                fcLines.push(`  ${stack[stack.length - 1].nodeId} --> ${nid}`);
              }
              stack.push({ indent, nodeId: nid });
            });
            const fid = `sn-mmd-fb-${Math.random().toString(36).slice(2, 9)}`;
            mermaid
              .render(fid, fcLines.join('\n'))
              .then((res) => {
                if (active) {
                  setSvg(res.svg);
                  setFailed(false);
                }
              })
              .catch(() => {
                const o2 = document.getElementById(`d${fid}`);
                if (o2) o2.remove();
                if (active) {
                  setSvg('');
                  setFailed(true);
                }
              });
            return;
          } catch {
            // fall through
          }
        }
        if (active) {
          setSvg('');
          setFailed(true);
        }
      });
    return () => {
      active = false;
    };
  }, [code]);

  if (!svg) {
    return (
      <div className="sn-diagram-fallback">
        {failed && (
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-amber-700">
            Diagram source
          </div>
        )}
        <pre className="overflow-x-auto text-xs whitespace-pre-wrap">
          <code>{code}</code>
        </pre>
      </div>
    );
  }

  return (
    <div
      className="sn-diagram-svg"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
