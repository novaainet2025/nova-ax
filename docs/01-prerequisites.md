# Nova-AX 구축 필수 조건

## 1. 인프라 요구사항

### 하드웨어

| 구성요소 | 최소 사양 | 권장 사양 |
|---------|----------|----------|
| CPU | Apple M-series / x86_64 8코어 | Apple M4 Pro+ / 16코어+ |
| RAM | 32GB | 64GB+ |
| Storage | 256GB SSD | 1TB NVMe |
| GPU (로컬 추론) | Apple Silicon 통합 GPU | M4 Max 128GB (MLX 전용) |

### 소프트웨어 스택

| 항목 | 버전 | 용도 |
|------|------|------|
| Node.js | 22+ | NCO 백엔드 런타임 |
| Redis | 7+ | 이벤트 버스, 캐시, Pub/Sub |
| SQLite | 내장 | 영구 저장소 (WAL 모드) |
| TypeScript | 5.x (strict) | 타입 안전 코드베이스 |
| Fastify | 5.8+ | HTTP REST API 서버 |
| BullMQ | latest | 에이전트별 태스크 큐 |
| PM2 | latest | 프로세스 관리 |

### 포트 구성

```
6200  — NCO REST API (Fastify)
6201  — WebSocket Bridge (실시간 통신)
6379  — Redis
8000  — MLX Local Inference
4100  — Anthropic MLX Proxy
```

## 2. API 키 & 프로바이더

| 프로바이더 | 필수 여부 | 에이전트 | 비고 |
|-----------|----------|---------|------|
| Anthropic | **필수** | Claude Code | Commander — 핵심 지휘관 |
| OpenRouter | **필수** | OpenRouter, OpenCode | 다중 모델 라우팅 |
| Google AI | 권장 | Gemini CLI | 디자인/멀티모달 |
| OpenAI | 권장 | Codex | 코드 생성 특화 |
| NVIDIA NIM | 권장 | NVIDIA NIM | 추론/논리 특화 |
| Local (MLX) | 권장 | MLX Local | 비용 제로, 한국어 지원 |

## 3. CLI 도구 설치

```bash
# 필수 CLI
npm install -g @anthropic-ai/claude-code   # Commander
npm install -g @opencode-ai/opencode       # Architect
npm install -g @anthropics/codex           # Engineer

# 권장 CLI  
npm install -g @anthropics/gemini-cli      # Designer
npm install -g @github/copilot-cli         # Researcher
```

## 4. NCO 백엔드 설정

```bash
cd /Users/nova-ai/project/nco
npm install
npm run build
npm run start  # 또는 pm2 start ecosystem.config.js
```

### 핵심 설정 파일

- `config/ai-providers.json` — 9개 에이전트 정의 (모델, 역할, 점수, 기능)
- `db/migrations/` — SQLite 스키마 (7개 마이그레이션)
- `.claude/commands/*.md` — 54+ 슬래시 커맨드 정의

## 5. 에이전트 분류 체계 이해

에이전트 구축 전 반드시 이해해야 할 3가지 타입:

| 타입 | 실행 방식 | 예시 | 특징 |
|------|----------|------|------|
| **Type A (Native)** | 자체 루프 보유 | Claude Code | 독립 실행, 직접 도구 호출 |
| **Type B (Orchestrated)** | NCO 외부 루프 | OpenCode, Gemini, Codex, Cursor, Copilot | XML 도구 파싱, NCO가 실행 제어 |
| **Type C (API-based)** | OpenAI 호환 엔드포인트 | OpenRouter, MLX, NVIDIA | 키 로테이션, 최소 오버헤드 |

## 6. 보안 게이트 체계

Nova-AX 구축 시 반드시 활성화해야 할 3중 보안:

1. **SandboxManager** — 에이전트별 격리 실행 환경
2. **CommandGate** — 허용 명령어 화이트리스트
3. **VerificationGate** — 3중 검증 (구문, 의미, 안전성)
4. **CircuitBreaker** — 연속 실패 시 자동 차단

## 7. 검증 체크리스트

- [ ] Redis 서버 실행 확인 (`redis-cli ping` → PONG)
- [ ] NCO 백엔드 헬스체크 (`curl localhost:6200/api/health`)
- [ ] 9개 에이전트 프로바이더 연결 확인 (`/nco-providers`)
- [ ] Commander 4-Layer 실행 테스트 (`/nco-commander "hello"`)
- [ ] Mesh 세션 등록 확인 (`/nco-mesh-ping`)
- [ ] 로컬 MLX 추론 테스트 (`/nco-debug-test`)
