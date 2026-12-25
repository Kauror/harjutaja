'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import PasswordOwner from '@/app/components/PasswordOwner';
import { clearAuthBlockedSyncState } from '@/lib/offline/syncEngine';

export default function AccessPage() {
  const input = useRef<HTMLInputElement>(null);
  const [pin, setPin] = useState('');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // A browser may fill the saved password before React listens; take it over.
  useEffect(() => {
    if (input.current?.value) setPin(input.current.value);
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);

    try {
      const response = await fetch('/api/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin, remember })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || 'Pere parool ei sobi.');
      await clearAuthBlockedSyncState();
      // A real page load, not a router change: it is what makes browsers offer
      // to save the password. The offline provider syncs when the page starts.
      window.location.replace('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Pere parool ei sobi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className='access-page'>
      <section className='access-card'>
        <div className='access-icon' aria-hidden>🔒</div>
        {/* The lock, the box and the arrow say enough on their own. The heading
            stays for screen readers and for the page's document outline, but is
            not drawn — the input carries the same name visibly to assistive
            tech via aria-label. */}
        <h1 className='sr-only'>Sisesta pere parool</h1>
        <form className='access-form' onSubmit={submit}>
          <PasswordOwner owner='pere' />
          <input
            ref={input}
            id='family-password'
            aria-label='Sisesta pere parool'
            autoComplete='current-password'
            autoFocus
            maxLength={128}
            type='password'
            value={pin}
            onChange={(event) => setPin(event.target.value)}
          />
          <label className='parent-checkbox'>
            <input type='checkbox' checked={remember} onChange={(event) => setRemember(event.target.checked)} />
            <span>Jäta mind meelde</span>
          </label>
          {error ? <p className='error' role='alert' aria-live='assertive'>{error}</p> : null}
          <button type='submit' aria-label={busy ? 'Kontrollin...' : 'Sisene'} disabled={busy || pin.length === 0}>{busy ? '…' : '→'}</button>
        </form>
      </section>
    </main>
  );
}
