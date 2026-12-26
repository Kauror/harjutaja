// Names one item in the parent's "Vajab sinu otsust", so a notification can
// open the parent area at the very thing the child sent (KO 26.12). Shared by
// the server (parentNotices.ts) and the card (ApprovalsPanel.tsx).

export const PARENT_ASK_PARAM = 'otsus';

// What the service worker (scripts/sw-template.js) tells open pages when a
// notification arrives.
export const PARENT_NOTICE_MESSAGE = 'PUSH_NOTICE';

export const parentAskKey = {
  chore: (assignmentId: number) => `a-${assignmentId}`,
  purchase: (purchaseId: number) => `p-${purchaseId}`,
  unitTest: (attemptId: string) => `u-${attemptId}`,
  offlineChore: (clientActionId: string) => `r-${clientActionId}`,
  heldStars: (attemptId: number) => `h-${attemptId}`
};

export function parentAskUrl(key: string) {
  return `/vanem?${PARENT_ASK_PARAM}=${encodeURIComponent(key)}`;
}
