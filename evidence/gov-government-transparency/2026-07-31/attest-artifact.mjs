#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const [artifactArg, outputArg] = process.argv.slice(2);
if (!artifactArg || !outputArg) {
  throw new Error("usage: node attest-artifact.mjs <artifact> <output>");
}

const artifactPath = resolve(artifactArg);
const outputPath = resolve(outputArg);
const artifactBytes = readFileSync(artifactPath);
const attestation = {
  schemaVersion: "1.0",
  verifier: "transparency-independent-integrity-verifier",
  verifierKind: "independent_verifier",
  machineProduced: true,
  method: "SHA-256 over exact artifact bytes using node:crypto",
  artifactPath,
  observedSha256: sha256(artifactBytes),
  observedByteSize: artifactBytes.byteLength,
  observedAt: new Date().toISOString(),
  commandHash: sha256("node attest-artifact.mjs <artifact> <output>"),
};
const serialized = `${JSON.stringify(attestation, null, 2)}\n`;
writeFileSync(outputPath, serialized);
process.stdout.write(
  JSON.stringify({
    observedSha256: attestation.observedSha256,
    attestationSha256: sha256(serialized),
  })
);
