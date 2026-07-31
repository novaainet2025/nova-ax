#!/usr/bin/env node
// Independent verification: recompute the receipt HMAC from DB row + .env secret.
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const PROJECT_ROOT = "/Users/nova-ai/project/nova-ax";
const RECEIPT_ID = process.argv[2] || "vrcpt_f0f0123c-d9c0-46dc-bd48-1ea114cfff08";

const env = readFileSync(`${PROJECT_ROOT}/.env`, "utf8");
const envGet = (key) => {
  const match = env.match(new RegExp(`^${key}=(.*)$`, "m"));
  return match ? match[1].trim() : undefined;
};
const secretKey = envGet("AX_VERIFICATION_SECRET")
  ? "AX_VERIFICATION_SECRET"
  : envGet("AX_NCO_SECRET")
    ? "AX_NCO_SECRET"
    : "AX_API_TOKEN";
const secret = envGet(secretKey);

const sql = `SELECT id,run_id,task_id,company_id,team_id,actor_id,evidence_digest,issued_at,signature
             FROM verification_receipts WHERE id='${RECEIPT_ID}';`;
const row = JSON.parse(
  execFileSync("sqlite3", ["-json", `${PROJECT_ROOT}/db/nova-ax.db`, sql], { encoding: "utf8" })
)[0];

const canonical = [
  row.id, row.run_id, row.task_id, row.company_id,
  row.team_id, row.actor_id, row.evidence_digest, row.issued_at,
].join("\n");
const recomputed = createHmac("sha256", secret).update(canonical).digest("hex");

console.log(JSON.stringify({
  receiptId: row.id,
  runId: row.run_id,
  secretSource: secretKey,
  storedSignature: row.signature,
  recomputedSignature: recomputed,
  SIGNATURE_MATCH: recomputed === row.signature,
}, null, 2));
