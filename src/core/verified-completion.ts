export const COMPLETION_ACTIONS = new Set([
  "task_complete",
  "task_completed",
  "task_done",
  "done",
]);

export function receiptActionRejectionReason(
  action: string,
  receiptId: string | undefined,
): string | undefined {
  if (!receiptId || COMPLETION_ACTIONS.has(action)) return undefined;
  return `receiptId requires a verified completion action; received ${action}`;
}
