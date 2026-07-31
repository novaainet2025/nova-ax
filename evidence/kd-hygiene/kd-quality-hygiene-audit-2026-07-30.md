# org_knowledge-diet / team_kd-quality-hygiene — 위생 감사 결과 (2026-07-30)

본 문서는 기계 수집기(`kd-hygiene-collector.mjs`)와 실행 검사(`kd-hygiene-test.mjs`)의 산출값만을 옮긴 것이다.
모든 수치는 파일시스템 실측과 프로세스 종료코드에서 나왔고, 서술 판단이나 자체 점수는 포함하지 않는다.

## 1. 확인된 결함 — UserPromptSubmit 훅 이중 실행

`nco-userprompt-dispatch.sh`는 `HOOKS=` 선언(18·20행)에서 하위 훅 6개를 자체 실행한다.
그중 3개가 `~/.claude/settings.json`의 `UserPromptSubmit`에도 standalone으로 중복 등재되어,
프롬프트 1회당 2번씩 실행되고 있었다.

| 훅 | dispatcher 실행 | settings 등재 | 결과 |
|---|---|---|---|
| improvement-inject.sh | O (18행, 무조건) | O | 이중 실행 |
| nco-workflow-inject.sh | O (20행, 조건부) | O | 이중 실행 |
| user-prompt-nco-route.sh | O (20행, 조건부) | O | 이중 실행 |

이는 2026-07-23에 한 번 제거된 항목이 되돌아온 회귀다. `settings.json` mtime은 2026-07-30 19:07이며,
같은 시각 `~/.claude/hooks/` 전체가 동일 mtime으로 갱신되어 있다.

## 2. 조치

`~/.claude/settings.json`의 `UserPromptSubmit`에서 위 3개 standalone 항목을 제거했다.
세 훅은 dispatcher 경유로 계속 실행되므로 기능 손실이 없다(§4 `removed-hooks-still-dispatched`).
조치 전 원본은 `~/.claude/settings.json.bak-kd-hygiene-20260730-192938`에 보존했다.

## 3. 실측 지표 (baseline = 조치 전, current = 조치 후)

| 지표 | baseline | current | target | 방향 | 표본 |
|---|---|---|---|---|---|
| UserPromptSubmit 훅 이중 실행 수 | 3 | 0 | 0 | 낮을수록 좋음 | 6 |
| UserPromptSubmit 훅 등재 수 | 10 | 7 | 7 | 낮을수록 좋음 | 10 |
| `bash -n` 실패 훅 수 | 0 | 0 | 0 | 낮을수록 좋음 | 79 |
| 메모리 완전중복(sha256) 그룹 수 | 0 | 0 | 0 | 낮을수록 좋음 | 20 |

`end-of-turn-check.sh`의 회귀 마커는 유지 상태다 — `GATE_PASS` 3회, `LC_ALL=C` 5회.

## 4. 실행 검사 결과 — 6/6 통과, 종료코드 0

| 검사 | 결과 |
|---|---|
| dispatcher-exit-zero | exit 0 |
| dispatcher-emits-single-valid-json | additionalContext 1324자, 단일 유효 JSON |
| removed-hooks-still-dispatched | 3/3 dispatcher 경유 실행 |
| no-standalone-duplicate-registration | 중복 등재 0 |
| all-shell-hooks-parse | 구문 실패 0 / 79 |
| settings-json-parses | 유효 JSON |

## 5. 증거 경로

- 조치 전 번들: `evidence/kd-hygiene/baseline.json` (digest `aae8aa4c2253e13e01276d2303893d411b7543798793997ac2363195f618bddf`)
- 조치 후 번들: `evidence/kd-hygiene/post-remediation.json` (digest `d9f9abea72b3d389af6482917538fc93faba2a6633caaf762d058449a04fc7f1`)
- 검사 출력: `evidence/kd-hygiene/testrun.json`
- 수집기: `kd-hygiene-collector.mjs` · 검사 harness: `kd-hygiene-test.mjs`
