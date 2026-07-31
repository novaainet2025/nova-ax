# Nova CLI 도구 기능 감사 증거

- 증거 작성일: 2026-07-30
- 대상 저장소: `/Users/nova-ai/project/nova-cli`
- 대상 HEAD: `d4695e8b71b4978ded952fc08cc5bbf31e0f359c`
- 기능 감사 범위: Nova CLI 명령·에이전트 도구·MCP·ACP·stophook의 구현 및 비파괴 실행 경로
- 별도 범위: 릴리스 불변성, 모든 모델의 실제 추론 성공, 상태 변경 명령의 운영 환경 실행

## 회사 실행

NCO의 `org_nova-cli` 회사에 실제 병렬 런을 제출했다.

- 회사 런 ID: `corun_ZQehAbGfqNyoJ6nD`
- 워크플로 런 ID: `wfr_dZLkmeJLtMvHmscS`
- 프로젝트: `/Users/nova-ai/project/nova-cli`
- DB 관찰 상태: `pending`
- 재개 횟수: `2`
- 완료 iteration: `0`
- 마지막 DB 갱신: `2026-07-30T10:23:11.718Z`
- 현재 워크플로: 필수 토론 세션 3개가 `active`, `current_round=0`

회사는 실제 생성·재개되었지만 아직 종료되지 않았다. 이 문서는 회사 완료를 주장하지 않는다.

## 최종 기능 검증

| 검증 | 실제 결과 |
|---|---|
| TypeScript | `npm run typecheck` 종료코드 0 |
| 전체 단위·통합 테스트 | 189 suites, 596/596 tests, 실패 0, skip 0 |
| 빌드 | `npm run build` 종료코드 0 |
| 명령×모델 매트릭스 | 133 commands, 562 models, 7 providers, 13,161 실행 검사, 실패 0 |
| 결정론적 셸 smoke | 35/35 통과 |
| 실환경 read-only 셸 smoke | 21/21 통과 |
| 핵심 도구 verbose 묶음 | 5 files, 107/107 통과 |
| 실제 직접 추론 smoke | `ollama`가 `NOVA_CLI_TASK_OK`, `status=completed`, `transport=direct` 반환 |

최종 Vitest 머신 영수증:

- 파일: `/private/tmp/nova-cli-qa.c7fRUt/vitest-final.json`
- SHA-256: `eae69a124c0569beb8867202a7a46271bcf73f66a843c838cfe56ffe3f7a8f10`
- 핵심 값: `numTotalTests=596`, `numPassedTests=596`, `numFailedTests=0`, `numPendingTests=0`, `success=true`

최종 명령 매트릭스 머신 영수증:

- 파일: `/private/tmp/nova-cli-qa.c7fRUt/matrix-final.json`
- SHA-256: `983ac3f867ff0781a28e0bf7807f3ceb4c1ca69d369230ea6a20f5425057f1c6`
- 핵심 값: `commands=133`, `models=562`, `providers=7`, `builtinContractChecks=70`, `aliasHandlerChecks=6`, `executedSideEffectFreeChecks=13161`, `failures=[]`

셸·모델 머신 영수증:

- fixture 셸: SHA-256 `5d89a196974e26c4b6cce3465eeba6802a353b3004b4d60391ae3f751fbdeda3`, 35/35
- live read-only 셸: SHA-256 `b82f5b22880f6f2a1198c5945185da4c9da15588a21d125f6255a30449df52bc`, 21/21
- 모델 증거: SHA-256 `d446208405fa000116e68b25eed9e416618dcba71a67044c5dfe79a9415ee344`, 562개 모두 `catalog-only`

## 도구 전수 매핑

`src/direct/agentLoop.test.ts`, `src/mcp/client.test.ts`, `src/mcp/registry.test.ts`, `src/acp.test.ts`, `src/stophook/stophook.test.ts`를 verbose로 실행해 107/107 통과를 관찰했다.

에이전트 도구 16개:

1. `bash`
2. `read_file`
3. `write_file`
4. `list_dir`
5. `nco_delegate`
6. `nco_status`
7. `nova_search_tools`
8. `nova_command`
9. `search_code`
10. `repo_map`
11. `knowledge_search`
12. `web_search`
13. `mcp_tools`
14. `mcp_call`
15. `project_verify`
16. `final`

이 묶음은 실제 임시 workspace 파일 읽기·쓰기·목록·bash 실행, 경로 이탈 및 symlink 차단, NCO 위임·상태, Nova CLI bridge, 코드 검색, repo map, 지식·웹 검색 bridge, MCP 목록·호출, project verify, 최종 응답 계약을 검사한다. MCP는 stdio와 streamable HTTP 전송 모두 list/call을 검사한다. ACP는 initialize/session/prompt/cancel 및 오류 경로를, stophook은 gate/goal/autoloop/report 경로를 검사한다.

스크립트 모드 10개:

1. `task`
2. `providers`
3. `tasks`
4. `status`
5. `doctor`
6. `stophook`
7. `acp`
8. `completion`
9. `api`
10. `watch`

`--version`, `status`, `providers`, `tasks`, `doctor all`, `completion zsh`, `api GET nco:/health`, 실제 `task --provider ollama`는 빌드된 CLI로 직접 실행했다. `watch`의 운영 HTTP smoke는 NCO timeout으로 완료하지 못했으며, 기능 계약은 전체 테스트와 targeted verbose 테스트에서 통과했다.

## 발견·수정·무회귀

첫 명령 매트릭스는 13,160개 검사를 실행해 1개 실패했다. 실제 command loader는 63개 custom command를 로드했지만 QA가 `Custom commands (64)`를 하드코딩한 것이 원인이었다.

- 초기 영수증 SHA-256: `06475d691285baa58e78877da2d1af203b16d4f94a62b2f423a0d68176bfe53b`
- 초기 통과 수: 13,159
- 최종 통과 수: 13,161
- 최종 실패 수: 0

`tools/qa-command-model-matrix.mjs`가 실제 `classified.length`를 정확히 검사하도록 변경했다. 명령 목록 검사를 제거하거나 느슨하게 만들지 않았다. 이후 전체 596 tests, typecheck, build, matrix, 셸 smoke가 통과했다.

## 감사 경계

- 이 기능 감사는 16개 도구와 10개 스크립트 명령의 구현·계약·비파괴 실행 경로를 검증한다.
- 562개 모델은 route/catalog 전파만 확인했으며 실제 추론 성공으로 보고하지 않는다.
- 상태 변경 셸 명령은 운영 데이터 보호를 위해 fixture 및 단위·통합 테스트로 검증했고 live 실행하지 않았다.
- 전역 설치가 개발 worktree를 가리키는 문제와 원격 CI/불변 패키지 문제는 기존 릴리스 준비 감사의 미해결 항목이다.
- 기존 릴리스 준비 감사의 `2/6 rejected` 판정은 이 기능 감사로 덮어쓰지 않는다.
- 회사 런은 제출·재개됐지만 아직 종료되지 않았다.
