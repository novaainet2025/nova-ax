#!/usr/bin/env node

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import {
  SupremeVerificationAuthority,
  type ArtifactObservation,
  type VerificationSubmission,
} from "../../../../../src/core/verification-authority.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const submission = JSON.parse(
  readFileSync(resolve(HERE, "verification-submission.json"), "utf8")
) as VerificationSubmission;
const integrity = JSON.parse(
  readFileSync(resolve(HERE, "integrity-attestation.json"), "utf8")
) as { artifact: ArtifactObservation };

const db = new Database(`file:content-quality-dry-run-${randomUUID()}?mode=memory&cache=shared`);
const authority = new SupremeVerificationAuthority(db, {
  secret: "content-quality-dry-run-secret",
  autoStartRemediation: false,
  requireActiveScope: false,
  observer: {
    async observe(): Promise<ArtifactObservation> {
      return {
        sha256: integrity.artifact.sha256,
        byteSize: integrity.artifact.byteSize,
        visibleCharacters: integrity.artifact.visibleCharacters,
        contentType: integrity.artifact.contentType,
        statusCode: integrity.artifact.statusCode,
        observedAt: integrity.artifact.observedAt,
        draftSignals: [],
      };
    },
  },
});

const decision = await authority.submit(submission);
const summary = {
  mode: "isolated-dry-run-not-an-institution-receipt",
  status: decision.status,
  passedInstitutions: decision.passedInstitutions,
  requiredInstitutions: decision.requiredInstitutions,
  results: decision.results,
};
console.log(JSON.stringify(summary, null, 2));
if (decision.status !== "approved" || decision.passedInstitutions !== 6) process.exit(1);
