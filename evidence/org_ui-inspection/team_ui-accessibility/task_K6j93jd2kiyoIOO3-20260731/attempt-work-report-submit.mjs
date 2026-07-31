#!/usr/bin/env node

import fs from "node:fs/promises";
import path from "node:path";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const REPORT_ID = "wr_2iYppPPAH5DnmN2W";
const SUBJECT_TASK_ID = "task_K6j93jd2kiyoIOO3";

process.env.DATABASE_PATH = NCO_DB;

const { default: Fastify } = await import("fastify");
const { registerWorkReportRoutes } = await import(
  "file:///Users/nova-ai/project/nco/src/server/routes/work-reports.ts"
);
const { getDb } = await import(
  "file:///Users/nova-ai/project/nco/src/storage/database.ts"
);

const app = Fastify({ logger: false });
await registerWorkReportRoutes(app);

const db = getDb();
const subject = db.prepare(`
  SELECT id, status, length(coalesce(response, '')) AS response_bytes
  FROM tasks
  WHERE id=?
`).get(SUBJECT_TASK_ID);

const payload = {
  title: "접근성·사용성 검사팀 업무보고 — 2026-07-31 AM",
  bodyMd: [
    "status: team_ui-accessibility 정기 업무보고 제출",
    "",
    `- 현재 감사 대상: ${SUBJECT_TASK_ID}`,
    `- NCO 상태: ${subject?.status ?? "unknown"}`,
    `- 실제 산출물: NCO tasks.response ${subject?.response_bytes ?? 0} bytes`,
    "- 검증 상태: pending (새 6/6 검증 및 완료 결박 필요)",
    "- 미완료 항목: Nova-AX 새 승인 영수증 발급, 열린 반시드 루프 확인, NCO verification 결박",
    `- 증거 원천: ${NCO_DB} 및 /Users/nova-ai/project/nova-ax/db/nova-ax.db`,
  ].join("\n"),
  summaryJson: {
    subjectTaskId: SUBJECT_TASK_ID,
    subjectStatus: subject?.status ?? null,
    responseBytes: subject?.response_bytes ?? 0,
    evidenceTier: 1,
  },
};

const response = await app.inject({
  method: "POST",
  url: `/api/work-reports/${REPORT_ID}/submit`,
  headers: { "content-type": "application/json" },
  payload: JSON.stringify(payload),
});

const result = {
  observedAt: new Date().toISOString(),
  route: `POST /api/work-reports/${REPORT_ID}/submit`,
  subjectTaskId: SUBJECT_TASK_ID,
  statusCode: response.statusCode,
  responseBody: response.body,
};

await fs.writeFile(
  path.join(DIR, "work-report-submit-attempt.json"),
  JSON.stringify(result, null, 2),
  "utf8",
);
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
await app.close();
