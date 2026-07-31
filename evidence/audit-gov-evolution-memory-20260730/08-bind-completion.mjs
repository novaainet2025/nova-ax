/** Binds the approved receipt to a completion event; the server consumes it single-use. */
import { readFileSync, writeFileSync } from "fs";
const here = n => new URL(`./${n}`, import.meta.url).pathname;
const decision = JSON.parse(readFileSync(here("verification-decision.json"), "utf8"));
if (decision.status !== "approved") { console.error("not approved; refusing to bind"); process.exit(1); }

const payload = {
  agentId: "claude-code",
  agentName: "Claude Code",
  action: "task_complete",
  description: "team_gov-evolution-memory 정기 감사: 지식저장소 중복제거 및 6기관 검증 완료",
  taskId: "task_hFwVTSCSzlrfBeoK",
  companyId: "org_nco-evolution",
  teamId: "team_gov-evolution-memory",
  receiptId: decision.receiptId,
  metadata: { runId: decision.runId, evidenceDigest: decision.evidenceDigest,
    evidenceDir: "evidence/audit-gov-evolution-memory-20260730" },
};
writeFileSync(here("completion-event-payload.json"), JSON.stringify(payload, null, 2) + "\n");

const res = await fetch("http://localhost:6300/api/activity", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
});
const body = await res.json();
writeFileSync(here("completion-event.json"), JSON.stringify({ httpStatus: res.status, body }, null, 2) + "\n");
console.log(`HTTP ${res.status}`, JSON.stringify(body));
process.exit(res.status === 200 && body.ok ? 0 : 1);
