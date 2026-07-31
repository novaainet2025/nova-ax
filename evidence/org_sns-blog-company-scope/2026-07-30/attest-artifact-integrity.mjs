#!/usr/bin/env node
/**
 * Independent integrity verifier — runs as its own process, re-reads the audit
 * artifact from disk, and hashes the bytes without reusing the collector's value.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const artifactPath = join(HERE, "company-scope-audit-report.json");
const bytes = readFileSync(artifactPath);
const observedSha256 = createHash("sha256").update(bytes).digest("hex");
const stat = statSync(artifactPath);

const attestation = {
  schemaVersion: 1,
  producer: "company-scope-integrity-verifier",
  evidenceKind: "independent_verifier",
  machineProduced: true,
  independence: "separate process, reads artifact bytes from disk, does not consume collector output",
  artifactPath,
  observedSha256,
  byteSize: bytes.byteLength,
  modifiedAt: stat.mtime.toISOString(),
  observedAt: new Date().toISOString(),
};
const body = JSON.stringify(attestation, null, 2);
writeFileSync(join(HERE, "independent-integrity-attestation.json"), body);
console.log(JSON.stringify({
  observedSha256,
  byteSize: bytes.byteLength,
  attestationSha256: createHash("sha256").update(body).digest("hex"),
}, null, 2));
