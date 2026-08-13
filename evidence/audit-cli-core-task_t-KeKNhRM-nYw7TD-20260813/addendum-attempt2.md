# Addendum to audit-report.md — task_t-KeKNhRM-nYw7TD

`audit-report.md` in this directory is the artifact whose SHA-256
(`9ed0ddb1519669cd611dfe0f9c59efe948c4d09800523d4e763403d662de2e09`,
6416 bytes) is embedded in `verification-response.json`'s `evidenceRefs`
and in `verification_runs.artifact_json` for `vrun_269bee3a-...`. It must
not be modified post-approval. This addendum is a separate file so that
`audit-report.md` continues to reproduce its submitted hash byte-for-byte.

## 검증 제출 및 결박 (attempt 1, 2026-08-13T07:10:43.511Z)

- `runId`: `vrun_269bee3a-cd11-40a9-a812-31ee240202c1` — 6/6 institutions approved (inspection·validation·measurement·performance·optimization·goal 전부 `passed:true`, `verification-response.json` 참조).
- `receiptId`: `vrcpt_b81da6ae-e392-44a7-8424-883bad0ac8c6`, issued `2026-08-13T07:10:43.511Z`.
- **결박 증거 (T1, AX `activity_log` 직접 조회):** `action='task_complete'`, `agent_id='claude-code-audit'`, `receipt_id='vrcpt_b81da6ae-...'`, `created_at='2026-08-13 07:10:43'`. 동일 타임스탬프에 `verification_rejected`(agent_id=claude-code) 행도 존재하는데, 이는 completion-bridge 중복 replay로 알려진 부산물이며 별도의 실패 시도가 아니다(`project_ax_completion_bridge_churn_distinct_from_audit_run_churn`).
- **NCO 대상 태스크 상태 (T1, live `GET :6200/api/tasks/task_t-KeKNhRM-nYw7TD`):** `status: "completed"`, `verificationStatus: "approved"`, `verificationReceiptId: "vrcpt_b81da6ae-..."`, `verificationApprovedAt: "2026-08-13T07:10:43.545Z"` — AX 측 소비 시각과 밀리초 단위로 일치.
- `submit-log.json`의 `ncoBinding.httpStatus=200`, `body.status="completed"`가 이를 재확인한다.

## 검증기준 대조

- "Nova-AX의 새 검증 실행이 6/6 approved" — 충족 (`vrun_269bee3a-...`, 6/6).
- "열린 반시드 루프가 있으면 해당 loop attempt가 completed" — `verification_loops`에 이 task_id 행이 0건(directive의 `loop_id`도 빈 문자열, 순수 `audit_required`)이므로 공허하게 충족(닫을 루프 자체가 없음).

## Verdict (attempt 1)

6/6 approved, 영수증 발급 및 `task_complete`로 소비, NCO 대상 태스크 `completed`/`verificationStatus=approved`, 열린 검증 루프 없음. 지시 `vdir_fce6eabb-72d9-4d7b-8822-4345bb0b1479`는 결박 시점 이후에도 `status=dispatched`로 남을 수 있음(`project_ax_dispatched_directive_becomes_queued_not_completed_after_bind`) — 이 보고는 지시 자체의 종결을 주장하지 않고 대상 태스크 결박 사실만 주장한다.

## Addendum — directive re-dispatch attempt 2 (2026-08-13T07:20:00Z recheck)

지시가 재발화했다: `attempt_count`가 `1→2`로 진행(`dispatched_at=2026-08-13T07:12:50.443Z`), attempt-1 워커(`task_IA7QAmgEG_EQ_Ah4`)가 완료 상태에 도달한 직후 새 워커 `task_BBsc6isCGKjTgynx`(이 세션)를 스폰했다 — 상세는 `directive-status-recheck-attempt2.json`. 재조회(T1) 결과 attempt 1 이후 드리프트 없음:

- 대상 `task_t-KeKNhRM-nYw7TD`: 여전히 `status=completed`, `verificationStatus=approved`, 동일 `verificationReceiptId`/`verificationApprovedAt`.
- `verification_runs`: 여전히 정확히 **1**건(`vrun_269bee3a-...`, 6/6).
- `verification_receipt_consumptions`: 여전히 정확히 **1**건.
- `verification_loops`: 여전히 0건.
- `src/core/verification-authority.ts:1698`의 `reconcileDispatchedDirectives`는 현재도 워커 태스크(`row.task_id`)를 조회하지 검사하며 `row.subject_task_id`를 보지 않는다(소스 재확인, 추정 아님) — task_RqrXgFUm-ufRKUMb에서 문서화된 것과 동일한 메커니즘.

**결정:** 재제출하지 않는다. 이미 결박된, 변화 없는 대상에 재제출하면 중복 `verification_run`을 날조하고 이 디렉터리의 기존 증거 파일을 덮어쓸 위험만 있다(`ax_duplicate_completion_replay_requeues_directive`, `ax_harness_reruns_clobber_evidence`). 이 attempt는 재확인만 수행했다. 지시 `vdir_fce6eabb-...`의 생애주기 종결은 이 감사 세션의 권한 밖이며(감사 세션에서 도달 가능한 코드 경로 없음), 구조적 수정(`reconcileDispatchedDirectives`가 워커 대신 대상 상태를 확인하도록)은 이 지시의 범위를 벗어난 nova-ax 소스 변경 사항이다.

## Addendum — directive re-dispatch attempt 3 (2026-08-13T07:38:00Z recheck)

지시가 세 번째로 재발화했다: `attempt_count`가 `2→3`으로 진행(`dispatched_at=2026-08-13T07:36:50.518Z`), attempt-2 워커(`task_BBsc6isCGKjTgynx`)가 종결 상태(`failed`)에 도달한 직후 새 워커 `task_KI4VMQb3b_c-OihQ`(이 세션)를 스폰했다 — 상세는 `directive-status-recheck-attempt3.json`. 이번엔 REST API 라우트(`/api/verification/runs`, `/api/verification/directives/:id`)가 없어 라이브 `nova-ax.db`(lsof로 :6300 PID의 오픈 파일에서 확인한 실제 경로, repo `db/` 아님 — `project_ax_live_db_path_differs_from_repo_db`)를 sqlite3로 직접 재조회했다. 결과, attempt 1 결박 이후 완전히 무변화:

- 대상 `task_t-KeKNhRM-nYw7TD`: 여전히 `status=completed`, `verificationStatus=approved`, 동일 `verificationReceiptId`/`verificationApprovedAt`.
- `verification_runs`: 여전히 정확히 **1**건(`vrun_269bee3a-...`, 6/6, approved).
- `verification_receipt_consumptions`: 여전히 정확히 **1**건.
- `verification_loops`: 여전히 0건.
- `activity_log`: attempt 2 재확인 이후 새 행 없음(마지막 행 여전히 `task_complete`@07:10:43).
- `src/core/verification-authority.ts:1698` 부근 재확인 — 현재 워킹트리에 커밋되지 않은 무관한 diff(리컨사일 배치 `limit` 파라미터화)가 있으나, 핵심 로직(워커 태스크 `row.task_id`를 `client.getTask`로 조회하고 `row.subject_task_id`는 보지 않음)은 attempt 1/2와 동일하게 불변 — 소스 재확인, 추정 아님.

**결정:** 재제출하지 않는다. attempt 2와 동일한 판단 근거가 그대로 적용된다 — 이미 결박된 대상에 세 번째 재제출은 중복 `verification_run` 날조와 기존 증거 파일 훼손 위험만 낳는다. 이 attempt도 재확인만 수행했다. 동일 메커니즘(워커 태스크 종결 → `reconcileDispatchedDirectives` 재큐잉, subject 상태 무관)이 반복되고 있으며, 이를 구조적으로 끊는 수정은 이 감사 지시의 범위를 벗어난 nova-ax 소스 변경 사항이다.

## Addendum — directive re-dispatch attempt 4 (2026-08-13T07:52:00Z recheck)

지시가 네 번째로 재발화했다: `attempt_count`가 `3→4`로 진행(`dispatched_at=2026-08-13T07:49:50.513Z`), attempt-3 워커(`task_KI4VMQb3b_c-OihQ`)가 종결 상태(`completed`)에 도달한 직후 새 워커 `task_u7bQmN5H1avaA3eM`(이 세션)를 스폰했다 — 상세는 `directive-status-recheck-attempt4.json`. 라이브 `nova-ax.db`를 다시 sqlite3로 직접 재조회한 결과, attempt 1 결박 이후 완전히 무변화:

- 대상 `task_t-KeKNhRM-nYw7TD`: 여전히 `status=completed`, `verificationStatus=approved`, 동일 `verificationReceiptId`(`vrcpt_b81da6ae-...`)/`verificationApprovedAt`(`2026-08-13T07:10:43.545Z`).
- `verification_runs`: 여전히 정확히 **1**건(`vrun_269bee3a-...`, 6/6, approved).
- `verification_receipt_consumptions`: 여전히 정확히 **1**건.
- `verification_loops`: 여전히 0건.
- `activity_log`: attempt 3 재확인 이후 새 행 없음(마지막 행 여전히 `task_complete`@07:10:43).
- `src/core/verification-authority.ts:1698-1716`의 `reconcileDispatchedDirectives` 재확인 — `client.getTask(row.task_id)`로 워커 태스크만 조회하고 `row.subject_task_id`는 여전히 보지 않음. attempt 1/2/3과 동일, 소스 재확인.

**결정:** 재제출하지 않는다. NCO `POST /api/tasks/task_t-KeKNhRM-nYw7TD/verification`도 호출하지 않는다 — 대상은 attempt 1에서 이미 `verificationReceiptId=vrcpt_b81da6ae-...`로 완료 결박되어 있으며, 지금 다시 제출하면 이미 결박된 대상에 대한 중복 완료 replay가 되어 지시를 되살릴 뿐이다(`ax_duplicate_completion_replay_requeues_directive`). 동일 메커니즘(워커 태스크 종결 → `reconcileDispatchedDirectives` 재큐잉, subject 상태 무관)이 네 번째로 반복되고 있으며, 구조적 수정은 이 감사 지시의 범위를 벗어난다.

## Addendum — directive re-dispatch attempt 5 (2026-08-13T08:19:31Z recheck)

지시가 다섯 번째로 재발화했다: `attempt_count`가 `4→5`로 진행(`dispatched_at=2026-08-13T08:18:51.266Z`), attempt-4 워커(`task_u7bQmN5H1avaA3eM`)가 종결 상태에 도달한 직후 새 워커 `task_L0rpTcZ6X4tCWnY4`(이 세션)를 스폰했다 — 상세는 `directive-status-recheck-attempt5.json`. 라이브 `nova-ax.db`를 다시 sqlite3로 직접 재조회한 결과, attempt 1 결박 이후 완전히 무변화:

- 대상 `task_t-KeKNhRM-nYw7TD`: 여전히 `status=completed`, `verificationStatus=approved`, 동일 `verificationReceiptId`(`vrcpt_b81da6ae-...`)/`verificationApprovedAt`(`2026-08-13T07:10:43.545Z`).
- `verification_runs`: 여전히 정확히 **1**건(`vrun_269bee3a-...`, 6/6, approved).
- `verification_receipt_consumptions`: 여전히 정확히 **1**건.
- `verification_loops`: 여전히 0건.
- `activity_log`: attempt 4 재확인 이후 새 행 없음(마지막 행 여전히 `task_complete`@07:10:43).

**결정:** 재제출하지 않는다. NCO `POST /api/tasks/task_t-KeKNhRM-nYw7TD/verification`도 호출하지 않는다 — 판단 근거는 attempt 2/3/4와 동일. 동일 메커니즘이 다섯 번째로 반복되고 있으며, 구조적 수정(`reconcileDispatchedDirectives`가 워커 대신 대상 상태를 확인하도록)은 이 감사 지시의 범위를 벗어난 nova-ax 소스 변경 사항이다.
