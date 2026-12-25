'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Modal } from '@/app/components/Modal';
import { usePeekMode } from '@/app/components/usePeekMode';
import { mayRecordSeenMarker } from '@/lib/peekMode';
import { CHILD_PROFILES } from '@/lib/profiles';
import type { Learner } from '@/lib/shared/types';
import { yearReviewPage, type YearReviewNotice } from '@/lib/yearReview';
import BeltPattern from './BeltPattern';

type OpenNotice = Extract<YearReviewNotice, { open: true }>;
const DIALOG_POLL_MS = 400;

// "Minu aasta" on the child's page. When the parent switches it on, a dialog
// invites the child once. The children click dialogs away without reading (KO,
// 23.12), so a card also stays at the top of the page: until they have opened
// the review, and for a week after that.
export default function YearReviewInvite({ learner }: { learner: Learner }) {
  const router = useRouter();
  const peekMode = usePeekMode();
  const [notice, setNotice] = useState<OpenNotice | null>(null);
  const [asking, setAsking] = useState(false);
  const storageKey = `harjutaja:year-review-invite:${learner}`;

  useEffect(() => {
    let cancelled = false;
    let timer: number | null = null;
    // The yesterday recap and other dialogs go first: two at once would be
    // clicked away together.
    const askWhenClear = () => {
      if (cancelled) return;
      if (document.querySelector('.task-modal-backdrop')) timer = window.setTimeout(askWhenClear, DIALOG_POLL_MS);
      else setAsking(true);
    };
    fetch(`/api/year-review?learner=${learner}`, { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() as Promise<YearReviewNotice> : null))
      .catch(() => null)
      .then((body) => {
        if (cancelled || !body?.open) return;
        setNotice(body);
        if (body.seen) return;
        try {
          if (window.localStorage.getItem(storageKey) === body.key) return;
        } catch {
          // Storage blocked: the dialog may open again, the card is there anyway.
        }
        timer = window.setTimeout(askWhenClear, DIALOG_POLL_MS);
      });
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [learner, storageKey]);

  if (!notice) return null;
  const href = yearReviewPage(learner);

  const answer = (open: boolean) => {
    if (mayRecordSeenMarker(peekMode)) {
      try {
        window.localStorage.setItem(storageKey, notice.key);
      } catch {
        // Nothing to do; see above.
      }
    }
    setAsking(false);
    if (open) router.push(href);
  };

  return (
    <>
      <Link className='year-card' href={href}>
        <BeltPattern motif='star' className='year-card-belt' />
        <span className='year-card-text'>
          <strong>Sinu aasta {notice.year}</strong>
          <span>
            {notice.daysLeft === null ? 'Uus! Vaata, mida sa tegid.' : notice.daysLeft === 1 ? 'Vaata uuesti. Täna viimane päev!' : `Vaata uuesti. Veel ${notice.daysLeft} päeva.`}
          </span>
        </span>
        <span className='year-card-go' aria-hidden>→</span>
      </Link>
      {asking ? (
        <Modal titleId='year-invite-title' onClose={() => answer(false)} className='year-invite'>
          <BeltPattern motif='star' className='year-invite-belt' />
          <h2 id='year-invite-title'>{CHILD_PROFILES[learner].name}, sinu aasta {notice.year} on valmis!</h2>
          <p>Vaata, mida kõike sa tegid.</p>
          <button type='button' className='next-button' onClick={() => answer(true)}>Vaatan kohe</button>
          <button type='button' className='year-invite-later' onClick={() => answer(false)}>Hiljem</button>
        </Modal>
      ) : null}
    </>
  );
}
