#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

const artifactText = readFileSync(join(DIR, "audit-report.md"), "utf8");
const artifactHash = sha256(artifactText);
const adjudicationBuf = readFileSync(join(DIR, "adjudication.json"));
const adjudicationHash = sha256(adjudicationBuf);

const findingAnchors = [
  { id: "F1", anchor: "대상 task_j9ZeaxogrRyyv7hD의 응답은 잘림 없이 완결됐다(길이 2610자" },
  { id: "F2", anchor: "본문 전체가 한국어로 작성됐고 영어 토큰은 API/CLI/NCO/REST/WebSocket/agy/codex/claude-code/T4/Gap" },
  { id: "F3", anchor: "프롬프트 데이터 블록의 [/api/teams] 팀 태스크 누계 6개 필드" },
  { id: "F4", anchor: "tasks 테이블(team_id='team_cli-core') completed=46(주입값 완료=46과 정확히 일치)" },
  { id: "F5", anchor: "이 대상에 대한 work_reports 원장 행은 0건이다" },
  { id: "F6", anchor: "이 대상에 대해 기존 검증 run·영수증·열린 반시드 루프가 전혀 없어 이번이 첫 제출이다" },
  { id: "F7", anchor: "워커 태스크(task_7pLPTpEiIHNELj5l)는 현재 이 감사를 수행 중인 세션 자신이다" },
  { id: "F8", anchor: "이 대상을 겨눈 감사 지시(vdir_49d6fd58-0f71-4394-a0b1-6c6d8dca47d7)는 attempt_count=1인 dispatched 상태의 최초 시도다" },
  { id: "F9", anchor: "이는 자가보고성 자기점수이므로 이 감사의 승인 판정 근거에서 배제했다" },
];

const checked = findingAnchors.map((f) => ({ ...f, found: artifactText.includes(f.anchor) }));
const missing = checked.filter((f) => !f.found);

const defects = [];
if (missing.length) defects.push(`findingAnchorsMissing: ${missing.map((f) => f.id).join(",")}`);

const result = {
  checkedAt: "2026-08-13T20:07:00.000Z",
  artifactPath: "evidence/audit-cli-core-task_j9ZeaxogrRyyv7hD-20260814/audit-report.md",
  artifactHash,
  adjudicationHash,
  findingAnchors: checked,
  findingAnchorsMissing: missing.length,
  defects,
  defectCount: defects.length,
};
writeFileSync(join(DIR, "bundle-selfcheck.json"), `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
