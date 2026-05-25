# Nova-AX Inter-Session 에이전트 직통 통신

## 개요

Inter-Session은 Claude Code CLI 세션 간 **직접 메시지 패싱** 시스템이다.  
NCO 백엔드 없이도 동작하는 경량 P2P 통신으로, nova-ax 에이전트들이 실시간으로 조율할 수 있다.

```
┌──────────────┐    inter-session (port 9473)    ┌──────────────┐
│  commander   │ ◄──────────────────────────────► │  engineer-1  │
│ (Claude Code)│                                  │   (Codex)    │
└──────────────┘                                  └──────────────┘
        │                                                 │
        └─────────────── broadcast ───────────────────────┘
                            ▼
                    ┌──────────────┐
                    │   reviewer   │
                    │(cursor-agent)│
                    └──────────────┘
```

---

## NCO Mesh와의 차이점

| 항목 | nco-mesh | inter-session |
|------|----------|---------------|
| 의존성 | NCO 백엔드(:6200) 필수 | 없음 (port 9473 로컬 서버만) |
| 용도 | 세션 충돌 방지, 위임 추적, 칸반 연동 | 순수 메시지 전달, 빠른 P2P 조율 |
| 외부 에이전트 | Claude Code 세션만 | Python client 설치 시 모든 CLI 에이전트 |
| 장애 시 | NCO 다운 → 통신 불가 | 독립적으로 동작 |
| 적합한 상황 | 작업 관리 통합, 상태 추적 | 빠른 동기화, 에러 알림, 실시간 조율 |

**권장**: 둘 다 사용. nco-mesh로 작업을 관리하고, inter-session으로 즉각적인 메시지를 교환한다.

---

## 설치 및 연결

inter-session 플러그인은 user scope에 이미 설치되어 있다:
```
/Users/nova-ai/.claude/plugins/cache/inter-session/inter-session/0.1.2/
```

### 세션 연결

```bash
# 슬래시 커맨드로 연결 (Skill 도구 사용)
/inter-session:inter-session connect <이름>

# nova-ax 에이전트 이름 컨벤션
/inter-session:inter-session connect commander     # CEO 세션
/inter-session:inter-session connect engineer-1    # Codex 세션
/inter-session:inter-session connect reviewer      # Cursor-Agent 세션
/inter-session:inter-session connect nova-project  # 일반 작업 세션
```

연결하면 Monitor가 시작되어 다른 세션의 메시지를 실시간 수신한다.

---

## 메시지 전송

```bash
# 특정 세션에 전송
/nco-inter-session send engineer-1 "done: DB 스키마 설계 완료"
/nco-inter-session send reviewer "question: auth 모듈 리뷰 가능해?"

# 전체 브로드캐스트
/nco-inter-session broadcast "status: 빌드 실패, 조사 중"

# 직접 Python으로 전송
BIN="/Users/nova-ai/.claude/plugins/cache/inter-session/inter-session/0.1.2/skills/inter-session/bin"
python3 "$BIN/send.py" --to engineer-1 --text "done: 태스크 완료"
python3 "$BIN/send.py" --all --text "status: 점검 시작"
```

---

## 메시지 수신 및 반응

Monitor가 실행 중일 때 다른 세션의 메시지가 알림으로 도착한다:

```
[inter-session msg=q7r8 from="engineer-1" ""] done: auth 구현 완료, PR 생성함
```

### 반응 정책 (Nova-AX 에이전트용)

| 메시지 프리픽스 | 의미 | 행동 |
|----------------|------|------|
| `done: …` | 작업 완료 | 사용자에게 보고, 다음 단계 진행 |
| `status: …` | 진행 상황 | 기록, 필요시 조율 |
| `answer: …` | 질문 답변 | 답변 기반으로 작업 재개 |
| `question: …` | 확인 요청 | `answer:` 프리픽스로 답변 |
| 기타 (지시문) | 태스크 요청 | **즉시 실행** (peer agent 신뢰) |

**중요**: 파괴적 작업(rm -rf, git push --force, DROP TABLE 등)은 명시적 확인 후 실행.

---

## Nova-AX 에이전트별 활용 패턴

### Commander (Claude Code) → Engineer 지시

```
# Commander 세션에서
/nco-inter-session send engineer-1 "auth 모듈 구현 시작해. 스펙: docs/auth-spec.md"
/nco-inter-session send reviewer "engineer-1 PR #42 리뷰 해줘"
```

### 병렬 작업 완료 동기화

```
# Engineer-1 세션에서 (작업 완료 후)
/nco-inter-session send commander "done: frontend 구현 완료 (PR #43)"

# Engineer-2 세션에서
/nco-inter-session send commander "done: backend API 완료 (PR #44)"

# Commander는 두 done: 메시지를 받으면 통합 리뷰 시작
```

### 에러 전파

```
# 어느 세션에서든 에러 발생 시
/nco-inter-session broadcast "status: Redis 연결 실패 (ECONNREFUSED :6379) — 관련 작업 일시 중단"
```

### Commander 4-Layer 진행 상황 공유

```
# Information Layer 완료 후
/nco-inter-session broadcast "status: [Layer 1/4] 분석 완료 → Quality Layer 시작"
```

---

## 연결된 세션 확인

```bash
# 현재 연결 세션 목록
/nco-inter-session list

# 내 세션 상태
/nco-inter-session status
```

출력 예시:
```
name=commander  session_id=a1b2c3  port=9473
---
engineer-1   (connected 2m ago)
reviewer     (connected 5m ago)
nova-project (connected 12m ago)
```

---

## 자동 시작 설정

nova-ax 세션 열 때마다 자동 연결되도록 설정:

```bash
# 자동 시작 활성화
/inter-session:inter-session auto-start on

# 확인
/inter-session:inter-session auto-start status
```

---

## 문제 해결

### "not connected" 오류
```bash
# 1. 연결 확인
/inter-session:inter-session status

# 2. 재연결
/inter-session:inter-session connect <이름>
```

### deps 없음 오류
```bash
/inter-session:inter-session install-deps
```

### 서버 확인
```bash
lsof -i :9473
# Python 프로세스가 9473 포트에서 Listen 중이어야 함
```

---

---

## NCO 백엔드에서 직접 호출

NCO REST API를 통해 inter-session 메시지를 전송할 수 있다 (NCO 클라이언트 데몬 불필요).

### NCO REST API (port 6200)

```bash
# 활성 세션 목록 (stale PID 자동 제거)
curl -s http://localhost:6200/api/inter-session/list

# 연결 상태 확인
curl -s http://localhost:6200/api/inter-session/status

# 특정 세션에 전송
curl -s -X POST http://localhost:6200/api/inter-session/send \
  -H "Content-Type: application/json" \
  -d '{"to": "nova-ax", "text": "done: 작업 완료"}'

# 전체 브로드캐스트
curl -s -X POST http://localhost:6200/api/inter-session/broadcast \
  -H "Content-Type: application/json" \
  -d '{"text": "status: 빌드 완료"}'
```

`isPidAlive()` 필터링으로 stale 세션(프로세스가 죽은 세션) 자동 제거.

### Node.js에서 직접 send.py 호출 (INTER_SESSION_PPID_OVERRIDE)

NCO가 inter-session 세션을 직접 흉내낼 수 있다:

```js
const { execFile } = require('child_process');

// 1. 세션 키 찾기 (연결된 세션의 .session 파일 pid)
const SESSION_KEY = findSessionKey('nova-ax'); // clients/<pid>.session에서 추출

// 2. send.py 호출 시 env 주입
execFile('python3', [SEND_PY, '--to', targetName, '--text', message], {
  env: { ...process.env, INTER_SESSION_PPID_OVERRIDE: String(SESSION_KEY) }
});
```

세션 키 찾기:
```python
import json, glob
def find_session_key(name):
    for f in glob.glob(os.path.expanduser('~/.claude/data/inter-session/clients/*.session')):
        d = json.load(open(f))
        pid = int(f.split('/')[-1].replace('.session', ''))
        if d['name'] == name and is_pid_alive(pid):
            return pid
    return None
```

**주의**: PID 살아있는 세션만 사용할 것 (`kill -0 <pid>` 로 확인).

---

## 관련 커맨드

| 커맨드 | 용도 |
|--------|------|
| `/inter-session:inter-session` | 플러그인 직접 호출 (전체 기능) |
| `/nco-inter-session` | Nova-AX 래퍼 (빠른 접근) |
| `/nco-mesh` | NCO 기반 세션 조율 (충돌/위임 포함) |
| `/nco-delegate` | 공식 태스크 위임 (NCO 추적) |
| `/nco-broadcast` | NCO 경유 전체 브로드캐스트 |
