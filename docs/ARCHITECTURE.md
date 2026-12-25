# DAC 아키텍처

## 1. 실행 구조

```
브라우저 ──HTTP/WS (127.0.0.1:8002, 세션 키)──▶ DAC 서버 (Node.js, Fastify, 일반 사용자)
                                                   ├─ Docker Adapter ──Unix socket──▶ /var/run/docker.sock ─▶ dockerd ─▶ containerd/runc
                                                   │     (Engine API, 버전 협상 /version → /v1.xx/)
                                                   ├─ docker CLI (compose, buildx, login --password-stdin, context 등 API에 없는 것)
                                                   ├─ System Adapter (/etc/os-release, /proc, ss, dpkg-query, systemctl is-active)
                                                   ├─ Privileged 경로 ──sudo -S (비밀번호 1회) 또는 sudoers helper──▶ dac-helper.sh <고정 ID>
                                                   └─ SQLite (node:sqlite) ~/.local/share/dac/dac.db
```

- 서버 하나가 API(`/api/*`), WebSocket(`/ws/*`), 빌드된 웹(`dist/web`)을 함께 제공합니다. 데몬화하지 않고 `run.sh`가 전경에서 실행합니다.
- Docker가 없어도 DAC는 실행됩니다. `/api/status`가 `not-installed | stopped | no-permission | ok`를 판정하고 화면마다 `NeedDocker`가 안내합니다.

## 2. 보안·권한 모델 (VMware Ubuntu VM 기준)

| 위협 | 대응 |
|---|---|
| 같은 네트워크의 다른 기기 | 기본값은 `127.0.0.1` 바인딩. VM 밖에서 접속할 때는 [SSH 포트 전달](STUDENT_INSTALL_KO.md)을 사용 |
| 다른 사이트의 CSRF / DNS rebinding | Host 헤더 = 127.0.0.1/localhost 만, 교차 Origin 거부. 쿠키를 쓰지 않으므로 브라우저가 스스로 보내는 자격 증명이 없음 |
| 같은 127.0.0.1의 다른 포트(실습 컨테이너 웹 화면) | 세션 키를 localStorage(포트별로 분리)에 두고 화면이 직접 헤더·WebSocket 서브프로토콜로 전송. 30일 미사용 만료, 로그아웃 (`lib/session.ts`) |
| 주소 표기를 바꾼 로그인 우회 (v0.2.0~v0.3.0의 결함) | 주소 글자가 아니라 연결된 경로(`req.routeOptions.url`)로 로그인을 검사. 모든 경로를 `security-check`로 확인 |
| 같은 VM의 다른 로컬 사용자 | 토큰 파일 0600 (`~/.local/share/dac/token`) |
| root 권한 남용 | 웹에는 임의 셸 없음. root 작업은 `privileged/dac-helper.sh`의 **고정 작업 ID**와 형식이 정해진 인자만 |
| 비밀번호 유출 | sudo 비밀번호는 요청 본문 → `sudo -S` stdin으로만 전달, 저장·로그 안 함. 작업 args에서 삭제, 로그는 `mask()` (env/JSON/플래그 형태) |
| 레지스트리 비밀번호 | `docker login --password-stdin`으로만 전달. 저장은 Docker CLI 몫 |
| 실습 자원이 사용자 자원을 지움 | 실습 자원은 라벨 `com.hacknyang.dac.managed=true`, 정리는 이 라벨만 대상 |

권한 단계: ① 일반 사용자(시스템 정보) ② docker 그룹(Engine API — 사실상 root와 같음을 화면에서 교육) ③ root(helper, 매번 확인 창).
helper 설치(`sudo ./privileged/setup-helper.sh`)는 선택입니다: root 소유 사본 `/usr/local/lib/dac/dac-helper.sh`에만 NOPASSWD sudoers 규칙을 겁니다. DAC는 이 사본이 root 소유이고 다른 사용자가 쓸 수 없으며 저장소의 helper와 SHA-256이 같을 때만 쓰고, 아니면 비밀번호 방식으로 돌아갑니다(`lib/privileged.ts` `helperState`). DAC를 업데이트한 뒤 helper가 바뀌었으면 다시 설치합니다.

## 3. Action Registry → Job Runner

```
packages/actions/registry.ts (메타)        apps/server/actions.ts (핸들러)        apps/server/lib/jobs.ts
id, title, cli(args), api(args),   ──▶     need() 인자 검증 → Engine API /   ──▶  jobs 테이블, 로그 스트림(WS),
risk, privilege, refs, learn, job          docker CLI / runHelper                 상태 queued→running→success|failed|cancelled|interrupted
```

- 웹은 `runAction(id, args)` 하나로 모든 작업을 실행. `risk: destructive` 또는 `privilege: root`면 확인 창(CLI 미리보기, 영향, 비밀번호)이 뜹니다.
- 작업 기록에는 대응 CLI와 실제 API 경로(협상된 버전 포함)가 함께 남아 History/Terminal 화면에서 복사할 수 있습니다.
- 실패한 작업의 오류 메시지는 `content/troubleshooting`의 `match` 정규식과 대조해 해결 항목을 추천합니다.

## 4. 데이터 모델 (SQLite)

| 테이블 | 열 |
|---|---|
| `jobs` | id, action, title, status, privilege, risk, cli(마스킹), api, args(마스킹, password 제거), exit_code, error, log(최대 400 KB), started_at, ended_at |
| `settings` | key, value (언어, 테마, 포트, helper 모드) |
| `progress` | step, status, updated_at, data (Easy Center 단계, 퀴즈) |

파일 기반 데이터: `content/*`(교육·레퍼런스, Git 관리), `templates/*`(원본, 읽기 전용), `~/dac-workspace/*`(사용자 사본).

## 5. 기술 선택 이유

| 선택 | 이유 |
|---|---|
| Node.js 직접 TS 실행 | 빌드 단계 없는 서버, `node:sqlite` 내장 → 네이티브 모듈 컴파일 불필요 |
| Fastify 5 + @fastify/websocket | 로그·stats·events·exec 스트림을 같은 서버에서 |
| Engine API 직접 호출 (Unix socket) | 실제 API 경로를 교육에 그대로 노출, CLI 출력 파싱 의존 최소화 |
| React 19 + Vite 8 | 화면 수가 많고 상호작용이 많음 |
| CodeMirror 6 | Dockerfile/YAML 편집 + lint 진단 표시 |
| xterm.js | 컨테이너 exec 터미널 |
| `yaml`(eemeli) Document API | Visual Builder로 서비스를 추가해도 주석·순서 유지 |
| 자체 SVG 장면 | 개념 애니메이션을 데이터로 관리 (`packages/visual`), 외부 의존성 없음 |

## 6. 디자인 토큰 (`apps/web/src/styles.css`)

| 토큰 | 값 | 용도 |
|---|---|---|
| `--dac-primary` | `#0CBBCE` (Dock Cyan) | 브랜드, 선택 상태, 다크 테마의 주요 버튼 |
| `--dac-primary-strong` | `#006B78` | 라이트 테마의 주요 버튼·링크 (흰 글자 대비 확보) |
| `--dac-terminal` | `#0A1626` | 명령어 블록·터미널 배경 |
| `--ok` / `--warn` / `--err` | `#157F3B` / `#A65A00` / `#C42121` | 상태 (각 `-bg` 짝) |
| `--font` | Pretendard | 본문 |
| `--mono` | JetBrains Mono | 코드·명령 |
| `--r-sm` / `--r` / `--r-lg` | `--hn-r-btn` / 8px / `--hn-r-panel` | 모서리 (공통 디자인 값) |
| `--dg-*` | 테마별 값 | 구성도 채움·선·글자. 그림에 색을 직접 쓰지 않음 (다크 테마에서 글자가 사라짐) |

DAC의 이름(`--surface`, `--ok` 등)은 HSF 1.3.0 토큰(`--hn-*`)의 별명입니다. 디자인 넷(클래식·Ember·아레나·한 화면)과 라이트·다크는 HSF가 `<html>`의 속성으로 전환하고, 시스템 설정을 따를 수 있습니다. 틀은 `apps/web/public/hn/`(고치지 않는 사본), DAC의 색은 `dac.brand.css`, 메뉴 목록은 `lib/nav.ts`에 있습니다([기록](verification/HSF_DESIGN.md)). 배지 "개념도"(보라)와 "실제 환경"(초록)으로 그림이 개념 설명인지 실제 데이터인지 항상 구분합니다.
`prefers-reduced-motion`이면 흐름 애니메이션을 끕니다.
