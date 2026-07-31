#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const FILE =
  "/Users/nova-ai/project/nco/data/team-runner/team_research-discovery-2026-07-30.md";
const DB = "/Users/nova-ai/project/nco/db/nco.db";
const PRIMARY = "task_sRO6C2ZLk4hQwgRN";

const file = readFileSync(FILE, "utf8");
const q = spawnSync(
  "sqlite3",
  [
    "-json",
    DB,
    `SELECT id, response FROM tasks WHERE team_id='team_research-discovery' AND status='completed' ORDER BY completed_at DESC LIMIT 30`,
  ],
  { encoding: "utf8" },
);
const rows = JSON.parse(q.stdout || "[]");

const diffEnds = (a, b, n = 100) => ({
  aFirst: a.slice(0, n),
  aLast: a.slice(-n),
  bFirst: b.slice(0, n),
  bLast: b.slice(-n),
});

const results = rows.map((r) => {
  const resp = String(r.response || "");
  return {
    id: r.id,
    respLen: resp.length,
    exact: file === resp,
    suffix: file.endsWith(resp),
    prefix: resp.length > 0 && file.startsWith(resp),
    indexOf: resp.length ? file.indexOf(resp) : -1,
  };
});

const primary = rows.find((r) => r.id === PRIMARY);
const primaryResp = String(primary?.response || "");

const headerLen = primaryResp.length ? file.indexOf(primaryResp) : -1;
const bodyFromFile = headerLen >= 0 ? file.slice(headerLen) : null;
let firstDiverge = -1;
if (bodyFromFile) {
  const min = Math.min(bodyFromFile.length, primaryResp.length);
  for (let i = 0; i < min; i += 1) {
    if (bodyFromFile[i] !== primaryResp[i]) {
      firstDiverge = i;
      break;
    }
  }
  if (firstDiverge < 0 && bodyFromFile.length !== primaryResp.length) {
    firstDiverge = min;
  }
}

console.log(
  JSON.stringify(
    {
      fileLen: file.length,
      fileFirst100: file.slice(0, 100),
      fileLast100: file.slice(-100),
      matchingTaskIds: results.filter((r) => r.exact || r.suffix).map((r) => r.id),
      allComparisons: results,
      primaryTaskId: PRIMARY,
      primaryResponseLen: primaryResp.length,
      fileEndsWithPrimaryResponse: file.endsWith(primaryResp),
      primaryVsFile: diffEnds(file, primaryResp),
      headerPrefix: headerLen >= 0 ? file.slice(0, headerLen) : null,
      headerLen,
      bodyFromFileLen: bodyFromFile?.length ?? null,
      bodyMatchesResponseExactly: bodyFromFile === primaryResp,
      firstDivergeInBodyVsResponse: firstDiverge,
      bodyTailVsResponseTail:
        firstDiverge >= 0
          ? {
              body: bodyFromFile?.slice(Math.max(0, firstDiverge - 20), firstDiverge + 40),
              response: primaryResp.slice(Math.max(0, firstDiverge - 20), firstDiverge + 40),
            }
          : null,
      inferredHeaderIfSuffix: file.endsWith(primaryResp)
        ? file.slice(0, file.length - primaryResp.length)
        : null,
      recommendedSourceTaskId:
        results.find((r) => r.suffix)?.id ??
        results.find((r) => r.exact)?.id ??
        (headerLen >= 0 ? PRIMARY : null),
    },
    null,
    2,
  ),
);
