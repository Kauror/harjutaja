'use client';

import type { FormEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import PasswordOwner from '@/app/components/PasswordOwner';
import { csrfHeaders } from '@/lib/auth/client';

export default function ParentLogin({ passwordMissing, canRemember }: { passwordMissing: boolean; canRemember: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // A browser may fill the saved password before React listens; take it over.
  useEffect(() => {
    if (input.current?.value) setPassword(input.current.value);
  }, []);

  const login = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/parent/login', {
        method: 'POST',
        headers: csrfHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ password, remember })
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || 'Sisselogimine ebaõnnestus.');
      }
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sisselogimine ebaõnnestus.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className='parent-card parent-login-card'>
      <h1>Lapsevanema ala</h1>
      {passwordMissing ? (
        <p className='error' role='alert'>Arendajale: lapsevanema parooli räsi puudub. Seadista PARENT_PASSWORD_HASH käsuga npm run auth:hash.</p>
      ) : (
        <form className='parent-form' onSubmit={login}>
          <PasswordOwner owner='vanem' />
          <label>
            <span>Sisesta parool</span>
            <input ref={input} id='parent-password' type='password' autoComplete='current-password' value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          {canRemember && (
            <label className='parent-checkbox'>
              <input type='checkbox' checked={remember} onChange={(event) => setRemember(event.target.checked)} />
              <span>Jäta mind meelde</span>
            </label>
          )}
          {error && <p className='error' role='alert' aria-live='assertive'>{error}</p>}
          <button type='submit' disabled={busy}>{busy ? 'Kontrollin...' : 'Sisene'}</button>
        </form>
      )}
    </section>
  );
}
