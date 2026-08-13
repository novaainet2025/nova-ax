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
  { id: "F1", anchor: "대상 task_ZWrRr6I0NOTAodKz의 응답은 잘림 없이 완결됐다(길이 2580자" },
  { id: "F2", anchor: "완료 주장 문자열(빌드 성공/테스트 통과/커밋 완료/변경 파일 목록/diff 요약/파일을 수정/명령을 실행) 7종을 응답 본문에서 전수 검색한 결과 전부 0건" },
  { id: "F3", anchor: "응답 본문에 '미확인' 태그가 7회 사용됐고" },
  { id: "F4", anchor: "프롬프트 데이터 블록의 [/api/teams] 팀 태스크 누계 6개 필드(전체=40, 완료=32, 실패=6, 진행=2, 대기=0, 완료율=80.0%)" },
  { id: "F5", anchor: "그 차이는 정확히 경계 태스크 task_KmvKHBmIPsJ3OFyh(assigned_to=codex, status=failed, created_at=2026-08-13 17:00:05" },
  { id: "F6", anchor: "이는 라이브 조회가 \"현재\" task.status만 반환하고 스냅샷 시점 당시의 status(그 뒤 전이됐을 수 있음)를 재구성할 수 없는 구조적 한계 때문이며" },
  { id: "F7", anchor: "이 대상에 대한 work_reports 원장 행은 0건이다" },
  { id: "F8", anchor: "이 대상에 대해 기존 검증 run·영수증·열린 반시드 루프가 전혀 없어 이번이 첫 제출이다" },
  { id: "F9", anchor: "워커 태스크(task_IUI3FV4OZUAq8RjM, 생성 2026-08-13T17:26:40Z" },
  { id: "F10", anchor: "이는 자가보고성 자기점수이므로 이 감사의 승인 판정 근거에서 배제했다" },
  { id: "F11", anchor: "status는 실시간으로 전이되는 필드이므로 스냅샷과 감사 시점 사이(약 25분)의 자연스러운 drift로 판단되며" },
];

const checked = findingAnchors.map((f) => ({ ...f, found: artifactText.includes(f.anchor) }));
const missing = checked.filter((f) => !f.found);

const defects = [];
if (missing.length) defects.push(`findingAnchorsMissing: ${missing.map((f) => f.id).join(",")}`);

const result = {
  checkedAt: new Date().toISOString(),
  artifactPath: "evidence/audit-cli-core-task_ZWrRr6I0NOTAodKz-20260813/audit-report.md",
  artifactHash,
  adjudicationHash,
  findingAnchors: checked,
  findingAnchorsMissing: missing.length,
  defects,
  defectCount: defects.length,
};
writeFileSync(join(DIR, "bundle-selfcheck.json"), `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
