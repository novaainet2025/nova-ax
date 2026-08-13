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
  { id: "F1", anchor: "대상 task_SKRCgKtPBCJHs0Wq의 응답은 잘림 없이 완결됐고" },
  { id: "F2", anchor: "본문은 프롬프트 데이터 블록이 제공한 팀 태스크 수치 6개(전체34/완료17/실패1/진행1/대기15/50.0%)" },
  { id: "F3", anchor: "claude-code는 taskCount만 4849→4851로 +2 드리프트" },
  { id: "F4", anchor: "이전 감사(F4)에서 성립했던 재현 공식이 시점에 따라 항상 성립하지는 않음을 보여주는 구조적 관찰" },
  { id: "F5", anchor: "이 대상에 대한 work_reports 원장 행은 0건이다" },
  { id: "F6", anchor: "이 대상에 대해 기존 검증 run·영수증·열린 반시드 루프가 전혀 없어 이번이 첫 제출이다" },
  { id: "F7", anchor: "워커 태스크(task_8xIRnVcAqTdUPqOQ)는 현재 이 감사를 수행 중인 세션 자신이다" },
  { id: "F8", anchor: "이는 자가보고성 자기점수이므로 이 감사의 승인 판정 근거에서 배제했다" },
  { id: "F9", anchor: "이는 이번 감사의 검증 제출(아직 실행 전) 결과가 아니라" },
  { id: "F10", anchor: "인증(auth) 문제가 아니라 쿼터 소진이다" },
];

const checked = findingAnchors.map((f) => ({ ...f, found: artifactText.includes(f.anchor) }));
const missing = checked.filter((f) => !f.found);

const defects = [];
if (missing.length) defects.push(`findingAnchorsMissing: ${missing.map((f) => f.id).join(",")}`);

const result = {
  checkedAt: new Date().toISOString(),
  artifactPath: "evidence/audit-cli-core-task_SKRCgKtPBCJHs0Wq-20260813/audit-report.md",
  artifactHash,
  adjudicationHash,
  findingAnchors: checked,
  findingAnchorsMissing: missing.length,
  defects,
  defectCount: defects.length,
};
writeFileSync(join(DIR, "bundle-selfcheck.json"), `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
