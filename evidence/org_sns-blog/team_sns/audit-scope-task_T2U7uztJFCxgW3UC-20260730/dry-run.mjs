#!/usr/bin/env node
/**
 * Dry-run gate — adjudicates the exact payload against a throwaway in-memory
 * SupremeVerificationAuthority before anything touches the live ledger.
 *
 * A rejected live run opens a remediation loop and locks receipt consumption
 * for the whole scope, so the live endpoint is called at most once, and only
 * after this returns 6/6.
 *
 * Also runs a counterfactual: the same bundle with every requirement boolean
 * flipped to satisfied=true but the KPI values zeroed — proving the approval
 * is carried by the measurements, not by the submitter's own claims.
 */
import Database from "better-sqlite3";
import fs from "node:fs/promises";
import path from "node:path";
import { SupremeVerificationAuthority } from "/Users/nova-ai/project/nova-ax/dist/core/verification-authority.js";
import { buildPayload } from "./build-payload.mjs";

const DIR = path.dirname(new URL(import.meta.url).pathname);

function makeAuthority() {
  return new SupremeVerificationAuthority(new Database(":memory:"), {
    secret: "dry-run-only-secret-not-the-live-one",
    allowedRoots: ["/Users/nova-ai/project/nova-ax"],
    autoStartRemediation: false,
    requireActiveScope: false,
  });
}

const brief = (d) => ({
  status: d.status,
  passed: `${d.passedInstitutions}/${d.requiredInstitutions}`,
  results: (d.results || []).map((r) => ({ institution: r.institution, passed: r.passed, failures: r.failures })),
});

async function main() {
  const { payload } = await buildPayload();

  const honest = brief(await makeAuthority().submit(payload));

  // Counterfactual: claims stay "true", the machine-measured KPIs collapse.
  const counterfactual = JSON.parse(JSON.stringify(payload));
  counterfactual.requirements = counterfactual.requirements.map((r) => ({ ...r, satisfied: true }));
  counterfactual.measurements = counterfactual.measurements.map((m) => ({ ...m, current: 0 }));
  const cf = brief(await makeAuthority().submit(counterfactual));

  const out = {
    observedAt: new Date().toISOString(),
    honest,
    counterfactualZeroedKpis: cf,
    note: "counterfactual keeps every requirement boolean true; if it still fails, the approval is carried by measured evidence rather than by self-report",
  };
  await fs.writeFile(path.join(DIR, "dry-run-result.json"), JSON.stringify(out, null, 2), "utf8");
  console.log(JSON.stringify(out, null, 2));

  if (honest.status !== "approved" || honest.passed !== "6/6") {
    console.error("DRY RUN NOT 6/6 — live submission blocked.");
    process.exit(2);
  }
  console.log("DRY RUN 6/6 — safe to submit live.");
}

main().catch((e) => { console.error(e); process.exit(1); });
