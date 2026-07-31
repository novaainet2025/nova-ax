// Live inference probe for the model IDs nova-cli advertises for the local
// `ollama` provider. A receipt is only recorded when the provider returns
// non-empty assistant content that contains the sentinel — a 200 status alone
// is not accepted as proof of inference.
//
// Scope note (deliberate): this probe covers the locally reachable provider
// only. It does NOT establish receipts for the 649 catalog-only IDs that the
// CLI advertises across the remote providers; that gap is reported, not hidden.
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const SENTINEL = "NOVA_QA_MODEL_OK";
const BASE = "http://localhost:11434";
const sha256 = value => createHash("sha256").update(value).digest("hex");

const isChatModel = name =>
  !/embed|tts|speech/i.test(name);

const tags = await fetch(`${BASE}/api/tags`, { signal: AbortSignal.timeout(5000) });
if (!tags.ok) throw new Error(`ollama /api/tags HTTP ${tags.status}`);
const advertised = (await tags.json()).models
  .map(entry => entry.name)
  .filter(isChatModel)
  .sort();

const receipts = [];
const startedAt = Date.now();
for (const model of advertised) {
  const began = Date.now();
  let content = "";
  let error = null;
  let httpStatus = 0;
  try {
    const response = await fetch(`${BASE}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        think: false,
        messages: [{ role: "user", content: `Reply with exactly this token and nothing else: ${SENTINEL}` }],
      }),
      signal: AbortSignal.timeout(300_000),
    });
    httpStatus = response.status;
    const body = await response.json();
    content = body?.message?.content ?? "";
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause);
  }
  // A receipt requires actual assistant text carrying the sentinel.
  const sentinelMatched = content.includes(SENTINEL);
  receipts.push({
    provider: "ollama",
    model,
    httpStatus,
    durationMs: Date.now() - began,
    responseChars: content.length,
    sentinelMatched,
    inferenceReceipt: sentinelMatched && content.trim().length > 0,
    responseSha256: content ? sha256(content) : null,
    error,
  });
}

const withReceipt = receipts.filter(item => item.inferenceReceipt);
const report = {
  schemaVersion: 1,
  probe: "live-chat-inference",
  endpoint: `${BASE}/api/chat`,
  sentinel: SENTINEL,
  advertisedChatModels: advertised.length,
  receiptsObtained: withReceipt.length,
  allAdvertisedHaveReceipts: withReceipt.length === advertised.length && advertised.length > 0,
  durationMs: Date.now() - startedAt,
  receipts,
  producer: "nova-cli-live-inference-prober",
  machineProduced: true,
  observedAt: new Date().toISOString(),
};

writeFileSync(resolve(dir, "live-inference-receipts.json"), JSON.stringify(report, null, 2) + "\n");
console.log(`ADVERTISED=${advertised.length} RECEIPTS=${withReceipt.length} ALL=${report.allAdvertisedHaveReceipts}`);
for (const item of receipts) {
  console.log(`  ${item.model} receipt=${item.inferenceReceipt} chars=${item.responseChars} ms=${item.durationMs}`);
}
process.exit(report.allAdvertisedHaveReceipts ? 0 : 1);
