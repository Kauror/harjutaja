'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { approvalMeta, heldReasonLabel, learnerLabel, offlineReviewReason, timeLabel } from './format';
import { failureMessage, jsonInit } from './parentApi';
import type { Dashboard, HeldReward, OfflineTaskReview, PendingPurchase } from './types';
import { useParentApi, useParentResource } from './useParentApi';
import { isoToAppDate } from '@/lib/appDate';
import { PARENT_ASK_PARAM, PARENT_NOTICE_MESSAGE, parentAskKey } from '@/lib/parentAsks';

const heldFrom = (body: unknown) => {
  const held = (body as { held?: unknown } | null)?.held;
  return Array.isArray(held) ? held as HeldReward[] : [];
};
type PendingUnitTest = { id: string; learner: 'kaspar' | 'janne'; unitLabel: string; variant: string; submittedAt: string; submissions: number; autoScore: { unmarked: number } };
const unitTestsFrom = (body: unknown) => {
  const pending = (body as { pending?: unknown } | null)?.pending;
  return Array.isArray(pending) ? pending as PendingUnitTest[] : [];
};
const reviewsFrom = (body: unknown) => {
  const reviews = (body as { reviews?: unknown } | null)?.reviews;
  return Array.isArray(reviews) ? reviews as OfflineTaskReview[] : [];
};

const purchasesFrom = (body: unknown) => {
  const pending = (body as { pending?: unknown } | null)?.pending;
  return Array.isArray(pending) ? pending as PendingPurchase[] : [];
};

// The list keeps up by itself: a child's request that arrives while the page
// is open (the service worker passes the notification on), and whatever
// happened while the phone was in a pocket.
function useFreshAsks() {
  const { bus } = useParentApi();
  useEffect(() => {
    const refresh = () => {
      if (navigator.onLine) bus.invalidate('dashboard', 'heldRewards', 'taskReviews', 'unitTests', 'purchases', 'today');
    };
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    const onMessage = (event: MessageEvent) => { if ((event.data as { type?: unknown } | null)?.type === PARENT_NOTICE_MESSAGE) refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      navigator.serviceWorker?.removeEventListener('message', onMessage);
    };
  }, [bus]);
}

// Everything waiting on the parent: chores that need a yes, shop purchases, offline chores done
// against a since-changed task, and exercise stars held back. The first card
// on Täna, always loaded.
export function ApprovalsPanel() {
  const api = useParentApi();
  const { data: dashboard } = useParentResource<Dashboard>('dashboard');
  const { data: heldRewards } = useParentResource('heldRewards', heldFrom);
  const { data: offlineTaskReviews } = useParentResource('taskReviews', reviewsFrom);
  const { data: unitTestData } = useParentResource('unitTests', unitTestsFrom);
  const unitTests = unitTestData ?? [];
  const pendingApprovals = dashboard?.pendingApprovals ?? [];
  const held = heldRewards ?? [];
  const reviews = offlineTaskReviews ?? [];
  const { data: purchaseData } = useParentResource('purchases', purchasesFrom);
  const purchases = purchaseData ?? [];
  useFreshAsks();

  // Opened from a notification: that item is marked and scrolled to, once.
  // If the other parent has answered it already, the card says so.
  const [asked, setAsked] = useState<string | null>(null);
  const askedRow = useRef<HTMLDivElement>(null);
  useEffect(() => { setAsked(new URLSearchParams(window.location.search).get(PARENT_ASK_PARAM)); }, []);
  const loaded = Boolean(dashboard && heldRewards && offlineTaskReviews && unitTestData && purchaseData);
  const keys = [
    ...pendingApprovals.map((item) => parentAskKey.chore(item.assignmentId)),
    ...purchases.map((item) => parentAskKey.purchase(item.id)),
    ...unitTests.map((item) => parentAskKey.unitTest(item.id)),
    ...reviews.map((item) => parentAskKey.offlineChore(item.clientActionId)),
    ...held.map((item) => parentAskKey.heldStars(item.id))
  ];
  const askedFound = asked !== null && keys.includes(asked);
  const [askedGone, setAskedGone] = useState(false);
  const checked = useRef(false);
  useEffect(() => {
    if (!loaded || asked === null || checked.current) return;
    checked.current = true;
    if (askedFound) askedRow.current?.scrollIntoView({ block: 'center' });
    else setAskedGone(true);
  }, [loaded, asked, askedFound]);
  const rowProps = (key: string) => ({ className: 'pv-ask', 'data-asked': key === asked || undefined, ref: key === asked ? askedRow : undefined });

  const resolveApproval = (assignmentId: number, action: 'approve' | 'reject') => api.guarded(async () => {
    api.setError('');
    api.setNotice('');
    const res = await api.request('/api/parent/approvals', jsonInit('POST', { assignmentId, action }));
    if (!res.ok) {
      api.setError(await failureMessage(res, 'Toimingut ei saanud teha.'));
      api.bus.after('taskApproval');
      return;
    }
    api.setNotice(action === 'approve' ? 'Tähed kinnitatud.' : 'Tegevus saadeti uuesti tegemiseks.');
    api.bus.after('taskApproval');
  });

  const resolveHeldReward = (attemptId: number, action: 'approve' | 'decline') => api.guarded(async () => {
    api.setError('');
    api.setNotice('');
    const res = await api.request('/api/parent/held-rewards', jsonInit('POST', { attemptId, action }));
    if (!res.ok) {
      api.setError(await failureMessage(res, 'Toimingut ei saanud teha.'));
      api.bus.after('heldReward');
      return;
    }
    api.setNotice(action === 'approve' ? 'Harjutuse tähed kinnitatud.' : 'Harjutuse eest tähti ei antud.');
    api.bus.after('heldReward');
  });

  const resolveOfflineTaskReview = (clientActionId: string, action: 'approve' | 'reject') => api.guarded(async () => {
    const res = await api.request('/api/parent/task-reviews', jsonInit('POST', { clientActionId, action }));
    if (!res.ok) {
      api.setError(await failureMessage(res, 'Toimingut ei saanud teha.'));
      return;
    }
    api.setNotice(action === 'approve' ? 'Võrguühenduseta tehtud tegevus kinnitatud ja tähed lisatud.' : 'Võrguühenduseta tehtud tegevus lükati tagasi.');
    api.bus.after('taskReview');
  });

  const answerPurchase = (purchaseId: number, action: 'approve' | 'reject') => api.guarded(async () => {
    api.setError('');
    api.setNotice('');
    const res = await api.request('/api/parent/purchases', jsonInit('POST', { purchaseId, action }));
    if (res.ok) api.setNotice(action === 'approve' ? 'Ost kinnitatud.' : 'Ost tagasi lükatud, laps sai tähed tagasi.');
    else api.setError(await failureMessage(res, 'Toimingut ei saanud teha.'));
    api.bus.after('purchase');
  });

  const total = purchases.length + pendingApprovals.length + reviews.length + held.length + unitTests.length;

  return (
    <section className='pv-card pv-asks' data-empty={total === 0} aria-label='Vajab sinu otsust'>
      <h2 className='pv-h'><span>Vajab sinu otsust</span>{total > 0 && <span>{total}</span>}</h2>
      {askedGone && <p className='pv-hint'>Sellele on juba vastatud.</p>}
      {total === 0 && <p className='pv-done'>✓ Praegu ei oota midagi</p>}

      {pendingApprovals.map((item) => (
        <div key={`a-${item.assignmentId}`} {...rowProps(parentAskKey.chore(item.assignmentId))}>
          <div className='pv-ask-line'>
            <span>{learnerLabel(item.learner)} · {item.title}<small>{approvalMeta(item)}</small></span>
            <span>+{item.points} ⭐</span>
          </div>
          <div className='pv-btns'>
            <button type='button' className='pv-btn' data-k='ok' onClick={() => resolveApproval(item.assignmentId, 'approve')}>Kinnita</button>
            <button type='button' className='pv-btn' data-k='no' onClick={() => resolveApproval(item.assignmentId, 'reject')}>Lükka tagasi</button>
          </div>
        </div>
      ))}

      {/* Bought in the shop: the stars are already taken, a refusal returns them. */}
      {purchases.map((item) => (
        <div key={`p-${item.id}`} {...rowProps(parentAskKey.purchase(item.id))}>
          <div className='pv-ask-line'>
            <span>{learnerLabel(item.learner)} · {item.title}<small>Ost poest · {timeLabel(item.purchasedAt)}</small></span>
            <span data-spent>−{item.price} ⭐</span>
          </div>
          <div className='pv-btns'>
            <button type='button' className='pv-btn' data-k='ok' onClick={() => answerPurchase(item.id, 'approve')}>Kinnita</button>
            <button type='button' className='pv-btn' data-k='no' onClick={() => answerPurchase(item.id, 'reject')}>Lükka tagasi</button>
          </div>
        </div>
      ))}

      {/* An English unit test (lisatest) handed in: the parent marks the open
          answers, checks the automatic marks and approves or sends it back. */}
      {unitTests.map((item) => (
        <div key={`u-${item.id}`} {...rowProps(parentAskKey.unitTest(item.id))}>
          <div className='pv-ask-line'>
            <span>
              {learnerLabel(item.learner)} · Kontrolltöö: {item.unitLabel} ({item.variant})
              <small>
                {item.submissions > 1 ? 'Parandatud kontrolltöö' : 'Ära antud'} · {isoToAppDate(item.submittedAt) ?? ''}
                {item.autoScore.unmarked > 0 ? ` · ${item.autoScore.unmarked} ${item.autoScore.unmarked === 1 ? 'vastus vajab' : 'vastust vajavad'} sinu hinnangut` : ''}
              </small>
            </span>
          </div>
          <div className='pv-btns'>
            <Link className='pv-btn' data-k='ok' href={`/vanem/lisatest/${item.id}`}>Vaata üle</Link>
          </div>
        </div>
      ))}

      {/* Done offline against a task the parent has since changed or deleted:
          does the original star count still stand? */}
      {reviews.map((item) => (
        <div key={`r-${item.clientActionId}`} {...rowProps(parentAskKey.offlineChore(item.clientActionId))}>
          <div className='pv-ask-line'>
            <span>{learnerLabel(item.learner)} · {item.title}<small>{offlineReviewReason(item.reasonCode)} · {item.taskDate}</small></span>
            <span>+{item.points} ⭐</span>
          </div>
          <div className='pv-btns'>
            <button type='button' className='pv-btn' data-k='ok' onClick={() => resolveOfflineTaskReview(item.clientActionId, 'approve')}>Kinnita</button>
            <button type='button' className='pv-btn' data-k='no' onClick={() => resolveOfflineTaskReview(item.clientActionId, 'reject')}>Lükka tagasi</button>
          </div>
        </div>
      ))}

      {/* An exercise was finished but its stars were held back (a clock jump,
          a catalogue rule, synced on a later day): the parent lets them
          through or declines them, and either way the card goes. */}
      {held.map((item) => (
        <div key={`h-${item.id}`} {...rowProps(parentAskKey.heldStars(item.id))}>
          <div className='pv-ask-line'>
            <span>
              {learnerLabel(item.learner)} · {item.exerciseTitle ?? item.exerciseId ?? 'harjutus'}
              <small>
                Harjutuse tähed on kinni peetud · {item.score}/{item.questionCount}
                {item.completionDate ? ` · ${item.completionDate}` : ''}
                {item.reviewReasonCode ? ` · ${heldReasonLabel(item.reviewReasonCode)}` : ''}
              </small>
            </span>
          </div>
          <div className='pv-btns'>
            <button type='button' className='pv-btn' data-k='ok' onClick={() => resolveHeldReward(item.id, 'approve')}>Kinnita tähed</button>
            <button type='button' className='pv-btn' data-k='no' onClick={() => resolveHeldReward(item.id, 'decline')}>Lükka tagasi</button>
          </div>
        </div>
      ))}
    </section>
  );
}
