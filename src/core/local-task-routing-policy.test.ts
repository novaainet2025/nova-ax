import assert from "node:assert/strict";
import test from "node:test";

import { classifyLocalRoutineTask } from "./local-task-routing-policy.js";

test("allows simple and repetitive text work on the Ollama fast path", () => {
  const result = classifyLocalRoutineTask("고객 피드백 500건을 일괄 분류하고 태그를 정리해줘");

  assert.equal(result.eligible, true);
  assert.equal(result.simple, true);
  assert.equal(result.repetitive, true);
  assert.deepEqual(result.blockers, []);
});

test("blocks high-risk work even when the surface operation is a summary", () => {
  const result = classifyLocalRoutineTask("재무 계약서를 간단히 요약하고 승인해줘");

  assert.equal(result.eligible, false);
  assert.equal(result.blockedByHighRisk, true);
  assert.deepEqual(result.blockers, ["high-risk-domain"]);
});

test("blocks architecture and implementation work", () => {
  const result = classifyLocalRoutineTask("새 시스템 아키텍처를 설계하고 코드를 구현해줘");

  assert.equal(result.eligible, false);
  assert.equal(result.blockedByComplexity, true);
});

test("uses requested capabilities as a safety signal", () => {
  const result = classifyLocalRoutineTask("로그를 반복 정리해줘", ["security-audit"]);

  assert.equal(result.eligible, false);
  assert.equal(result.blockedByHighRisk, true);
});
