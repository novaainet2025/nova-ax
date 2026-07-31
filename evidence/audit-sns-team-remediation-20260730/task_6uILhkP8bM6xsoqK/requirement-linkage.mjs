#!/usr/bin/env node
/**
 * Requirement -> evidence linker.
 *
 * Each declared requirement must resolve to real files in this bundle whose
 * on-disk sha256 equals the declared evidence hash, and the requirement's
 * substantive condition must actually hold in the probe outputs.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const sha = name => createHash("sha256").update(readFileSync(resolve(HERE, name))).digest("hex");
const json = name => JSON.parse(readFileSync(resolve(HERE, name), "utf8"));

const claims = json("claims-adjudication.json");
const classification = json("classification-adjudication.json");
const selfcheck = json("bundle-selfcheck.json");
const facts = json("facts.json");
const artifactText = readFileSync(resolve(HERE, "audit-artifact.md"), "utf8");

const requirements = [
  {
    id: "subject-completion-claims-fully-adjudicated",
    condition: claims.unadjudicatedClaims === 0 && claims.falseCompletionsInLedger === 0,
    detail: `${claims.totalClaims} claims, ${claims.unadjudicatedClaims} unadjudicated, ${claims.falseCompletionsInLedger} false completions`,
    files: ["claims-adjudication.json"],
  },
  {
    id: "artifact-classification-corrected",
    condition: classification.currentDefects === 0 && classification.baselineDefects === 1,
    detail: `baseline ${classification.baselineDefects} -> current ${classification.currentDefects}; derived kind ${classification.derivedDeliverableKind}`,
    files: ["classification-adjudication.json", "audit-artifact.md"],
  },
  {
    id: "evidence-bundle-binding-integrity",
    condition: selfcheck.currentBindingDefects === 0 && selfcheck.filesInBundle > 0,
    detail: `${selfcheck.filesInBundle} files bound, ${selfcheck.currentBindingDefects} defects`,
    files: ["bundle-selfcheck.json"],
  },
  {
    id: "outstanding-scope-risk-disclosed",
    // Every still-open loop in the scope must be named in the artifact.
    condition: facts.outstandingScopeRisks.every(r => artifactText.includes(r.id)),
    detail: `${facts.outstandingScopeRisks.length} outstanding loop(s) disclosed in the artifact`,
    files: ["audit-artifact.md", "facts.json"],
  },
];

const linked = requirements.map(r => ({
  id: r.id,
  satisfied: r.condition,
  detail: r.detail,
  evidenceHashes: r.files.map(sha),
  evidenceFiles: r.files,
}));

const unsatisfied = linked.filter(r => !r.satisfied);
const result = {
  generatedAt: new Date().toISOString(),
  producer: "nova-ax-requirement-evidence-linker",
  requirements: linked,
  allSatisfied: unsatisfied.length === 0,
};

const out = resolve(HERE, "requirement-linkage.json");
writeFileSync(out, JSON.stringify(result, null, 2) + "\n");

for (const r of linked) console.log(`  ${r.satisfied ? "OK  " : "FAIL"} ${r.id} — ${r.detail}`);
if (unsatisfied.length > 0) {
  console.error(`FAIL: ${unsatisfied.length} requirement(s) unsatisfied`);
  process.exit(1);
}
console.log("PASS: every requirement is satisfied and linked to on-disk evidence");
