import { CHILD_PROFILES } from '@/lib/profiles';
import { queuePush } from '@/lib/server/push/send';
import { formatStars } from '@/lib/formatStars';
import { parentAskKey, parentAskUrl } from '@/lib/parentAsks';
import type { ChildLearner } from '@/lib/auth/deviceBinding';
import { runwayNotice, type Runway } from '@/lib/contentRunway';

// Notices for the parent's devices ("Vanema seade") when a child does
// something that waits for the parent: a chore that needs a yes, a chore
// ticked offline that needs a look, a shop purchase, a handed-in kontrolltöö,
// or an exercise whose stars were held back. A tap opens the parent area at
// that very item in "Vajab sinu otsust". Each item has its own tag, so two
// requests in a row are two notices: a phone replaces a notice with the same
// tag without a sound.

const ask = (key: string) => ({ url: parentAskUrl(key), tag: `ask-${key}` });

export function noticeForChoreApproval(learner: ChildLearner, assignmentId: number, title: string) {
  const name = CHILD_PROFILES[learner].name;
  return { title: `${name} ootab kinnitust ✅`, body: `${name} märkis tehtuks: ${title}`, ...ask(parentAskKey.chore(assignmentId)) };
}

export function noticeForChoreReview(learner: ChildLearner, clientActionId: string, title: string) {
  const name = CHILD_PROFILES[learner].name;
  return { title: `${name}: vaata üle 👀`, body: `${name} märkis ilma internetita tehtuks: ${title}. Otsusta, kas tähed lähevad.`, ...ask(parentAskKey.offlineChore(clientActionId)) };
}

export function noticeForUnitTest(learner: ChildLearner, attemptId: string, label: string) {
  const name = CHILD_PROFILES[learner].name;
  return { title: `${name} andis kontrolltöö ära 📝`, body: `${label} ootab sinu parandamist.`, ...ask(parentAskKey.unitTest(attemptId)) };
}

export function noticeForPurchase(learner: ChildLearner, purchaseId: number, title: string, price: number) {
  const name = CHILD_PROFILES[learner].name;
  return { title: `${name} ostis poest 🛒`, body: `${title} (${formatStars(price)} ⭐) ootab sinu kinnitust.`, ...ask(parentAskKey.purchase(purchaseId)) };
}

// One tag per child: a phone coming back online can hand in several at once.
export function noticeForHeldStars(learner: ChildLearner, attemptId: number) {
  const name = CHILD_PROFILES[learner].name;
  return { title: `${name}: harjutuse tähed ootavad ⭐`, body: `${name} tegi harjutuse, mille tähed vajavad sinu kinnitust.`, url: parentAskUrl(parentAskKey.heldStars(attemptId)), tag: `held-${learner}` };
}

export function notifyParentsChoreApproval(learner: ChildLearner, assignmentId: number, title: string) {
  queuePush('parent', noticeForChoreApproval(learner, assignmentId, title));
}

export function notifyParentsChoreReview(learner: ChildLearner, clientActionId: string, title: string) {
  queuePush('parent', noticeForChoreReview(learner, clientActionId, title));
}

export function notifyParentsUnitTest(learner: ChildLearner, attemptId: string, label: string) {
  queuePush('parent', noticeForUnitTest(learner, attemptId, label));
}

export function notifyParentsPurchase(learner: ChildLearner, purchaseId: number, title: string, price: number) {
  queuePush('parent', noticeForPurchase(learner, purchaseId, title, price));
}

export function notifyParentsHeldStars(learner: ChildLearner, attemptId: number) {
  queuePush('parent', noticeForHeldStars(learner, attemptId));
}

// "Content running out" (lib/contentRunway.ts): a finite set — Korrutusmäng
// worlds, English or textbook units, reading questions — is close to its end,
// so the parent can have new content made in time. One per child + set +
// status; lib/server/contentRunway.ts keeps track.
export function notifyParentsContentRunway(runway: Runway) {
  queuePush('parent', runwayNotice(runway));
}
