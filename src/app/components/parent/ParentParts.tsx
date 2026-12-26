import type { ReactNode } from 'react';

// Small shared parts of the parent area, so every section looks like Täna.

// An on/off choice: the same switch everywhere, with an optional line under it.
export function ParentSwitch({ label, note, checked, disabled, onChange }: { label: string; note?: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className='pk-kids-switch'>
      <input type='checkbox' role='switch' checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span><strong>{label}</strong>{note ? <small>{note}</small> : null}</span>
    </label>
  );
}

// One topic inside a section: a title and a one-line state, the rest on tap.
// The content stays mounted while closed, so a half-filled form survives.
export function ParentFold({ title, summary, children }: { title: string; summary?: string; children: ReactNode }) {
  return (
    <details className='pv-fold'>
      <summary>
        <span><strong>{title}</strong>{summary ? <small>{summary}</small> : null}</span>
        <span className='pv-caret' aria-hidden>▾</span>
      </summary>
      <div className='pv-fold-body'>{children}</div>
    </details>
  );
}

// The long explanation of a rule, one tap away from its short version.
export function ParentHelp({ children }: { children: ReactNode }) {
  return (
    <details className='pv-help'>
      <summary>Kuidas see töötab?</summary>
      <p className='pv-hint'>{children}</p>
    </details>
  );
}
