import test from "node:test";
import assert from "node:assert/strict";
import {
  COMPLETION_ACTIONS,
  receiptActionRejectionReason,
} from "./verified-completion.js";

test("receiptId는 검증 완료 action에만 결박할 수 있다", () => {
  for (const action of COMPLETION_ACTIONS) {
    assert.equal(receiptActionRejectionReason(action, "receipt-1"), undefined);
  }
  assert.equal(receiptActionRejectionReason("completed", undefined), undefined);
  assert.match(
    receiptActionRejectionReason("completed", "receipt-1") || "",
    /requires a verified completion action/,
  );
  assert.match(
    receiptActionRejectionReason("system_event", "receipt-1") || "",
    /received system_event/,
  );
});
