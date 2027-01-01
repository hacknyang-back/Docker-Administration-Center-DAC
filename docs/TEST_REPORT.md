# 테스트 보고 (TEST_REPORT)

실행일: 2026-12-05 (가짜 Engine) · **2026-12-09 (실제 Engine)** · **2026-12-10 (기능 실증 감사, 실제 Engine)** · **2026-12-10 (보안 검증, §9)** · **2026-12-10 (v0.2.0 릴리스 회귀, §10)** · **2026-12-10 (교육 그림 정확성, §11·§12, v0.2.1)** · Ubuntu 22.04.5 (VMware), Node 26, Docker Engine 29.10.1 (API 1.57), Compose 5.8.1, Buildx 0.39.1

> 2·3절은 **가짜 Engine** 결과, **4절과 8절이 실제 Docker Engine 실측**입니다. 4절에서 "미검증"으로 적은 항목은 아직 실제 환경에서 확인하지 않은 것입니다. 8절(2026-12-10 기능 감사)이 확인한 항목은 4.4·4.5보다 우선합니다.

## 1. 자동 테스트

| 종류 | 명령 | 결과 |
|---|---|---|
| 단위 테스트 (Vitest) | `npm test` | **35/35 통과** (8 파일, 2026-12-10) — Dockerfile lint, 빌드 로그 파서, Compose lint, 비밀 마스킹, line diff, 토폴로지 통신 근거 추출, 보안(§9) |
| 타입 검사 | `npm run typecheck` | 오류 0 |
| 웹 빌드 | `npm run build` | 성공 |
| 레퍼런스 | `npm run check-references` | 126 URL 실접속 OK, ID 무결성 OK (2026-12-10) |
| 템플릿 이미지 태그 | Docker Hub API | 14/14 존재 |

## 2. 전 화면 감사 (Playwright Chromium, `tests/e2e/audit.ts`)

- 대상: 메뉴 21개 + 상세 화면 8개 (easy 단계, learn 모듈, 트러블슈팅 항목, 템플릿, Compose/Dockerfile 프로젝트, 컨테이너·이미지 상세)
- 조합: 폭 1024 / 1280 / 1440 / 1920 × 라이트·다크 × ko·en = **464 화면**
- 검사: 요소 넘침, 한 단어가 글자 단위로 끊기는 줄바꿈, 페이지 가로 스크롤, 콘솔 오류
- 결과: **464 화면, 문제 0**
- 자동 검사로 못 잡는 부분은 스크린샷을 직접 보고 수정: Compose 구성도 글자 크기·겹침, 레지스트리 장면 영역 폭, 템플릿 정렬·README 위치, 모니터링 타임라인 글자 크기

## 3. 기능 흐름 (가짜 Engine)

| 흐름 | 확인 내용 | 결과 |
|---|---|---|
| 설치 마법사 → root 확인 창 | CLI 미리보기, 비밀번호 입력란 (`tests/e2e/flow-install.ts`, 실제 서버 7480) | PASS |
| 실시간 stats | Monitoring·컨테이너 상세에서 CPU/메모리/PIDs 갱신 | PASS (가짜 Engine 스트림 버그 수정 후) |
| 이벤트 스트림 | WebSocket 수신 → 목록·타임라인 표시 | PASS |
| 템플릿 복사·검증 | `/templates/three-tier/copy` → Compose Studio 열림, verify 결과 표시 | PASS (verify는 실제 컨테이너가 없어 미통과로 정상 표시) |
| 비밀 마스킹 | `MYSQL_ROOT_PASSWORD=…`, `"token":"…"`, `password: …` | PASS (단위 테스트) |

## 4. 실제 Docker Engine 실측 (2026-12-09)

### 4.1 자동 실측 — `npm run e2e:real` (`tests/e2e/real-engine.ts`) → **49/49 통과**

DAC 밖(일반 터미널)에서 `docker compose up`으로 띄운 3-Tier(nginx → python → redis, front/back(internal) 네트워크, named volume, bind mount, 임시 포트)와 DAC Action을 함께 검증합니다. 실습 자원 라벨(`com.hacknyang.dac.managed=true`, `lab=verify`)을 붙이고 끝나면 모두 지웁니다.

| 영역 | 확인한 것 |
|---|---|
| 핵심 작업 (DAC Action → Engine 재확인) | image.pull(job), network.create/remove, volume.create/remove, container.run(포트 127.0.0.1·네트워크·볼륨), 포트 실제 응답, logs WebSocket(접근 로그), stats WebSocket, stop/start, volume.backup(파일 생성), **build.run(buildx --load)**, image.remove |
| 외부 자원 자동 발견 | CLI `docker run` 컨테이너 → 독립 컨테이너로 표시, CLI `docker compose` 프로젝트 → 프로젝트 경계·working_dir·config_files |
| 토폴로지 = inspect | 서비스별 네트워크, internal 표시, named volume·bind mount, **실제 바인딩된 임시 포트** |
| 설정 근거 | nginx.conf(bind) `proxy_pass http://app:8000` → web→app:8000, 환경 변수 키 `CACHE_HOST` → app→cache:6379 (값은 응답에 포함 안 됨) |
| 통신 검증 | 실제 요청 host→nginx→app→cache 성공, TCP 확인 web→app ✓ · app→cache ✓ · **web→cache ✗ (internal 네트워크, DNS 없음)** · 잘못된 포트 400 |
| 실시간 반영 | CLI `--scale app=3` / `compose stop cache` → API에 반영, UI는 새로고침 없이 `app ×2` 표시 (Docker 이벤트) |
| Studio 파일 | 외부 프로젝트 compose.yaml 열기·저장, 외부 수정 후 오래된 저장 → 409·디스크 보존, 기존 파일 무조건 쓰기 → 409, 워크스페이스·알려진 프로젝트 밖 경로 400, 저장 후 단일 파일 bind mount에 즉시 반영(제자리 쓰기), 외부 프로젝트 폴더에서 compose config |
| 웹 터미널 PTY | 바이너리 프레임, `TERM=xterm-256color`, busybox vi로 한글 파일 작성, **vim** 대체 화면 진입·저장 |

추가로 브라우저에서 확인: 깨끗한 편집기는 외부 변경을 자동으로 불러오고, 저장 안 한 편집이 있으면 충돌 안내(차이 보기·디스크 불러오기·덮어쓰기)가 뜨며 일반 저장은 거부됨.

### 4.2 실측에서 발견해 고친 문제

| 문제 | 원인 | 수정 |
|---|---|---|
| **모든 빌드 실패** `invalid BUILDX_NO_DEFAULT_ATTESTATIONS` | CLI 실행 환경에 빈 값을 넣음 → Buildx 0.39가 bool로 파싱 실패 | 변수 제거 |
| Compose 프로젝트 목록이 긴 경로에서 글자 단위로 줄바꿈 | 표 레이아웃 | 고정 레이아웃 + 말줄임, 열기 버튼 |
| 터미널 출력 한글 깨짐 가능성 | 청크마다 UTF-8 디코딩 | 바이너리 프레임, xterm.js가 디코딩 |
| vi/vim 등 전체 화면 프로그램 | exec 세션에 TERM 없음 | `TERM=xterm-256color`, 연결 직후 크기 동기화 |
| 아키텍처 실제 구성 탭 첫 렌더 오류 | 상태 로딩 전 null 접근 | 로딩 대기 |
| 임시 포트(`127.0.0.1::80`)가 빈 포트로 표시 | 요청값(PortBindings)만 읽음 | 실행 중이면 실제 바인딩(NetworkSettings.Ports) |
| Studio 저장이 외부 변경을 덮어씀 | 무조건 쓰기 | 해시 기반 충돌 검사(409) + 충돌 안내 |
| CLI로 만든 프로젝트를 Studio에서 열 수 없음 | 워크스페이스만 허용 | Engine이 아는 Compose working_dir 안은 허용 |

### 4.3 화면 감사 (실제 Engine, 1440 × 라이트·다크, 24개 화면) → 48 화면 문제 0

### 4.4 미검증 (실제 환경에서 아직 확인하지 않음)

| 항목 | 이유 / 필요한 것 |
|---|---|
| 깨끗한 Ubuntu에서 DAC 설치 → 설치 센터로 Docker 설치 | 이 VM의 Docker는 DAC 밖에서 설치됨(DAC 작업 기록 없음). 스냅샷 복원 후 재실측 필요 (USER_ACTIONS #1·#6) |
| docker 그룹 적용·`sg docker` 재실행, 서비스 관리, 제거 | 위와 같음 (sudo 필요) |
| Easy Center 20단계, 템플릿 15종 up·verify | 미실행 |
| 빌드 캐시(두 번째 빌드 CACHED), multi-stage 크기 | 빌드 성공만 확인 |
| 로컬 레지스트리 push/pull, Docker Hub 로그인 | 미실행 |
| daemon.json 적용·복원, Engine 재시작 | sudo 필요 |
| 시스템 정리 미리보기 vs 실제 회수량 | 미실행 |
| 브라우저 xterm.js에서 직접 vim 조작 | WebSocket PTY 경로로 검증, 브라우저 키 입력은 미검증 |
| 이미지에 구워진 설정 파일(bind mount 아닌 것)의 통신 근거 | 의도적으로 읽지 않음 → 해당 통신은 근거 없음으로 표시, TCP 확인은 가능 |

### 4.5 남은 실측 체크리스트

1. 설치 센터: 사전 점검 → APT 설치 → hello-world → docker 그룹 → `sg docker` 재실행
2. 대시보드/아키텍처: 실제 Engine·API·Compose·Buildx 버전 표시
3. Easy Center 1→20단계 각각 "확인" 통과, 19단계 정리 후 실습 자원 0개
4. 템플릿 15종: 복사 → up → 동작 검증 통과 (2-Tier/3-Tier는 앱 간 실제 응답, 3-Tier 재시작 후 방문 수 유지)
5. Build Center: easy-app 두 번 빌드 → 두 번째 CACHED 증가, multi-stage 크기 감소
6. 로컬 레지스트리: push → catalog → 삭제 후 pull
7. Engine: daemon.json 로그 회전 적용 → 재시작 → `docker info` 반영 → 잘못된 값으로 적용 시 검증 실패·변경 없음
8. 시스템 정리: 미리보기 수치와 실제 회수량 비교
9. 제거(스냅샷 권장): 패키지 → 데이터 → 저장소

## 5. UI/UX 고도화 회귀 검증 (2026-12-09, 실제 Engine)

웹 화면만 바꾼 작업(서버·API·Action·테스트 변경 없음)의 회귀 검증입니다. 상세 내용과 변경 전후 캡처는 `docs/ui/README.md`에 있습니다.

| 항목 | 결과 |
|---|---|
| `npm test` / `typecheck` / `build` | 15/15 · 오류 0 · 성공 |
| `npm run e2e:real` (테스트 인스턴스 8012) | **49/49** (실측) |
| 전 화면 감사: 31개 경로 × 1440·420 × 라이트·다크 × ko·en | 변경 전 155 화면 중 20개 문제(모두 420px) → 변경 후 **248 화면 문제 0**, 콘솔 오류 0 |
| 상호작용 (Playwright) | 21/21: 모바일 서랍, Ctrl+K, 필터 칩, 결과 없음 → 초기화, 삭제 확인 창 취소(실제 삭제 안 함), Tab 포커스 윤곽선, 테마·언어 전환 |
| 명도 대비 (계산) | 주요 글자/배경 조합 모두 4.5:1 이상 |
| 미검증 | 1024·1280·1920 폭 재캡처, 실제 모바일 기기·터치, 학습 콘텐츠 본문 영어 |

## 6. 보안 검토

| 항목 | 확인 |
|---|---|
| 바인딩 | 127.0.0.1 고정. 설정 화면에는 호스트 항목이 없지만 2026-12-09까지는 설정 **API**로 `host`를 저장할 수 있었음 → 2026-12-10 수정: `DAC_HOST` 환경 변수만 (DEF-09) |
| 인증 | 토큰 쿠키(HttpOnly, SameSite=Strict) 또는 Bearer, 토큰 파일 0600으로 생성 |
| DNS rebinding / CSRF | Host 허용 목록, 교차 Origin 거부 (421/403) |
| root 실행 | helper 고정 작업 ID만, 웹 호스트 셸 없음 |
| 비밀번호 | sudo `-S` stdin 1회, 작업 args에서 삭제, 로그 마스킹 |
| 사용자 입력 → CLI | 배열 인자로만 실행(셸 미경유). `--format` 실습은 고정 명령 4개 + 길이·형식 제한 |
| 실습 자원 정리 | 라벨 필터 한정 |
| CSP | 2026-12-10 보안 검증에서 추가: `script-src 'self'`, `style-src 'self' 'unsafe-inline'`(CodeMirror·xterm.js), `frame-ancestors 'none'` 외 보안 헤더. 상세 §9 |

## 7. 재현 방법

```bash
npm run e2e:functional -- --base http://127.0.0.1:8012   # 실제 Engine 기능 감사 (8절). 별도 DATA_DIR·워크스페이스·DOCKER_CONFIG로 띄운 DAC 권장
npm run e2e:real -- --base http://127.0.0.1:8002   # 실제 Engine (이미지 pull·apk add vim에 네트워크 필요, --no-vim/--no-browser/--no-core)
npm test && npm run typecheck && npm run build
npm run mock &                    # 가짜 Engine + DAC(7481)
npm run e2e:mock -- --widths 1024,1280,1440,1920 --langs ko,en --out /tmp/dac-audit
```

## 8. 기능 실증 감사와 수정 (2026-12-10, 실제 Engine)

요청서 "Deep Functional Audit & Remediation v1.0"에 따라 구현된 기능 102개를 실제 Engine에서 감사했습니다. 결함 36건을 고치고 다시 확인했습니다. 상세 내용은 아래 문서에 있습니다.

- [기능 감사](verification/FUNCTIONAL_AUDIT.md): 환경, 6단계 수준, FUNC 인벤토리, 시나리오 A–F
- [수정 보고](verification/REMEDIATION_REPORT.md): DEF-01~36
- [회귀 보고](verification/REGRESSION_REPORT.md): 결과, 자원 보존·정리

| 구분 | 항목 | 결과 |
|---|---|---|
| **실측** | `npm run e2e:functional` (15개 영역) | **248/248** (첫 실행 247: 기대값 1건 정정 후 재실행) |
| **실측** | `npm run e2e:real` | 49/49 |
| **실측** | UI 상호작용 | 21/21 |
| **실측** | 장애 재현(소켓 없음·권한 000·연결 단절·원격 Context·DAC 재시작) | 모두 기대 동작 (회귀 보고 §2) |
| 가짜 Engine | `npm test` | 25/25 (기존 15 + 추가 10) |
| 가짜 Engine | 전 화면 감사 192화면 | 문제 0 (네트워크 변경 오류 2화면은 재감사로 확인) |
| **미검증** | root helper 작업 전부, 호스트 전체 정리, Docker Hub push, DAC 재시작(sg docker), 포트 변경 | BLOCKED / NOT TESTED |
| **코드만** | DEF-13, 24, 26, 27, 29, 32, 33, 35 | PARTIAL |

4.4절의 미검증 항목 가운데 다음은 8절에서 실측했습니다.

- 템플릿 15종
- 로컬·인증 레지스트리
- 빌드 캐시와 재빌드
- Easy 20단계
- Context 전환
- 볼륨 백업·복원

## 9. 보안 검증 (2026-12-10)

상세: `docs/SECURITY_ASSURANCE_REPORT.md`(내부), 공개 요약: `docs/SECURITY_AND_TRUST.md`와 화면 **기타 → 보안 검증**(`#/trust`). 둘 다 `content/security/assurance.json`에서 나옵니다.

| 검사 | 결과 | 구분 |
|---|---|---|
| `tests/e2e/security-check.ts` (접근 32·헤더 5·입력 36) | 수정 전 57/68 → **73/73** | **실측** (실제 Engine, 격리 인스턴스) |
| `tests/e2e/helper-root-check.sh` (helper 27개) | 수정 전 13/24 → **27/27** (리뷰 후 3개 추가) | 실측 (네트워크 없는 컨테이너의 실제 root, apt·systemctl은 가짜) |
| `tests/unit/security.test.ts` (10개: 작업 ID, 경로·링크, 정규식 시간, DEF-13·26·27·29·32·33·35) | 통과 | **가짜 Engine·가짜 sudo** |
| DEF-24 터미널 중 Engine 연결 끊기 | DAC 계속 동작, 터미널에 오류 표시 | 실측 (실제 Engine) |
| `npm run e2e:real` (CSP 적용 상태) | 49/49 | 실측 |
| OWASP ZAP 2.17.1 능동 스캔 | High 2건 모두 오탐·의도된 기능으로 판단, 결함 1건(SEC-12) 수정 | 가짜 Engine |
| OWASP ZAP 수동 스캔 | 결함 1건(SEC-14) 수정 | 실측 (실제 Engine) |
| Gitleaks·Semgrep·ShellCheck·Bandit·npm audit·Trivy·ClamAV | 비밀 0, 의존성 취약점 0, 악성코드 0, 정적 경고는 오탐·해당 없음 | 정적 |
| TShark·strace | 루프백만, 인증 없는 200 없음, 외부 연결은 사용자가 누른 Hub·설치 스크립트만, sudo 0회 | 실측 |
| **미검증** | root helper 실제 sudo 실행, 실제 dockerd 중지(DEF-13), 템플릿 이미지 취약점, 작업·sudo·WebSocket 경로 퍼징 | BLOCKED · NOT TESTED |

## 10. v0.2.0 릴리스 회귀 (2026-12-10, STEP 06)

전 화면 감사·기능 감사(248개)·전문 보안 검사는 반복하지 않았습니다. 릴리스에서 바뀐 범위(version 값, 문서, 보안 기록)에 영향을 받는 것만 확인했습니다. 별도 표시가 없으면 사용자 DAC(127.0.0.1:8002, 실제 Engine 29.10.1)에서 읽기 전용으로 확인했습니다.

| 검사 | 방법 | 결과 | 구분 |
|---|---|---|---|
| 검증 커밋과의 차이 | `git diff b7f5d88 -- <실행 코드 범위> ':!content/security'` | `package.json` 1줄, `package-lock.json` 2줄의 version 값만 다름 | 정적 |
| 단위 테스트 · 타입 · 빌드 · 레퍼런스 ID | `npm test`, `npm run typecheck`, `npm run build`, `npm run check-references -- --offline` | 35/35 · 오류 0 · 통과 · 통과 | 정적 |
| 실행 버전 | `/api/meta`, 사이드바 표시 | 0.2.0 (서버는 package.json을 요청마다 읽어 재시작 없이 반영) | 실측 |
| 실행 중 무결성 | `/api/security/assurance`의 `current` | 파일 222개 일치, 변경·누락 0, 기록 버전 = 실행 버전 | 실측 |
| 변경 경고 | 릴리스 트리 사본을 격리 인스턴스(8014, 별도 데이터·작업 폴더)로 실행해 파일 1개 수정 | 수정 전 일치, 수정 후 `matches=false`, 화면에 "검증 이후 코드가 바뀌었습니다"와 파일 이름 표시. 사본에서 `sha256sum -c` 222개 OK | 실측 |
| 인증 · 접근 통제 | curl | 토큰 없음 401, 틀린 토큰 401, 다른 Host 421, 다른 Origin 403, 정상 토큰 200 | 실측 |
| 보안 헤더 | 응답 헤더 | CSP·nosniff·no-referrer·X-Frame-Options·COOP 5개 | 실측 |
| 주요 화면 18개 | `tests/e2e/audit.ts` 1440 라이트 ko: 대시보드·컨테이너·이미지·네트워크·볼륨·레지스트리·Dockerfile·Build·Compose·템플릿·모니터링·트러블슈팅·Engine·Easy·학습·작업 기록·아키텍처·보안 검증 | 레이아웃 문제 0, 콘솔 오류 0(CSP 위반 포함) | 실측 |
| GUI = CLI | `/api/docker/*` 목록 수와 `docker` CLI 비교 | 컨테이너 0/0, 이미지 7/7, 네트워크 3/3, 볼륨 0/0, Engine 29.10.1·API 1.57 일치 | 실측 |
| 기존 데이터 보존 | 토큰 파일·DB 읽기 전용 확인 | 토큰 2026-12-06 이후 변경 없음(600), DB `quick_check` ok | 실측 |
| 공개 전 민감정보 | Gitleaks 8.30.1(이력 18커밋, 추적 파일 전체), 토큰 문자열 검색, 스크린샷 검토 | 유출 0, 토큰 0. 상세: 보안 검증 보고 §8.2 | 정적 |

### 10.1 릴리스 파일과 공개 확인 (태그 `v0.2.0` = `af3c2ca`)

| 검사 | 결과 |
|---|---|
| 소스 압축 파일 = 태그 | `git archive v0.2.0`를 풀어 파일 406개의 git blob ID를 태그 트리와 비교 → 모두 같음. 압축 안에 `.security`·`node_modules`·`dist`·`.env`·토큰·DB 없음 |
| SHA-256 목록 | `SHA256SUMS`(압축 파일·파일 목록) 통과, 파일별 목록 406개 통과, 압축 안 `content/security/SHA256SUMS` 222개 통과 |
| 공개 후 다시 받기 | GitHub Release에서 새 폴더로 내려받아 `sha256sum -c SHA256SUMS` 통과. GitHub API의 파일 digest도 로컬 값과 같음 |
| GitHub 확인 | `master` = `af3c2ca`(Fast-forward, force 없음), 태그 `v0.2.0`, Release는 draft·pre-release 아님·latest. 렌더링된 README의 제목·버전 배지·Security & Trust 표·진행도 표 확인, README 이미지 22장 모두 200 |

GitHub가 자동으로 붙이는 "Source code" 압축 파일은 GitHub가 만든 것이라 위 `SHA256SUMS`에 들어 있지 않습니다. 태그와 릴리스 파일은 서명하지 않았습니다.

README용 새 캡처 5장 가운데 Dockerfile Studio·Build Center·템플릿·트러블슈팅은 격리 인스턴스(8013, 별도 데이터·작업 폴더, 실제 Engine 읽기만)에서, Security & Trust는 8002에서 찍었습니다. 8002에서 찍은 Dockerfile·Build 화면은 사용자 홈 경로가 보여 쓰지 않았습니다.

## 11. 교육 그림·애니메이션 기술 정확성 검토 (2026-12-10, STEP 07-A, v0.2.1에 포함)

v0.2.0(`339162a`)을 그대로 두고 별도 브랜치 `edu-accuracy`에서 진행했고, v0.2.1로 릴리스했습니다(§12). 링크 존재가 아니라 **그림의 구성 요소·화살표·단계 하나하나**를 아래 1차 근거와 대조했습니다. 이 절의 수치는 1차 검토 시점 기준이며, 이후 표현 보완과 릴리스 검증은 §12에 있습니다.

### 11.1 범위

| 대상 | 수 | 결과 |
|---|---|---|
| 개념 장면(ScenePlayer) | 15개 · 단계 82개(매개변수 조합 포함 재생 단계 94개) | 13개 수정 → 단계 87개 / 재생 97개, 2개(볼륨·방화벽) 변경 없음 |
| 아키텍처 "명령 흐름" 단계 애니메이션 | 3개 · 16단계 | 3개 수정(run 순서, pull 주체, build 문구) → 18단계 |
| 템플릿 요청 흐름도 | 15개 | 3개 수정(nginx-reverse-proxy, mysql, local-registry) |
| 실데이터 그림 | 7개(실제 구성 체인, 토폴로지, Compose 선언 구성도, 컨테이너 관계도, 네트워크 구성도+상세, 학습 지도, 이벤트 타임라인) | 3개 수정(체인 이름, 네트워크 상세 DNS 행, Compose 마운트 분류) |
| 함께 본 설명 | Easy 20단계 about/explain, 관련 학습 모듈 본문, Dockerfile 지시사항 도움말 | FROM 배지 1건 수정, 나머지 이상 없음 |

### 11.2 근거 (원문 확인)
OCI Image Spec `manifest.md`·`config.md`("Layers do not have configuration metadata…"), containerd `docs/content-flow.md`(content store vs snapshot, 레이어만 unpack), moby `daemon/monitor.go`(재시작 시 `SetRestarting`, 아니면 `SetStopped`)·`daemon/containerd/image_pull.go`(dockerd가 자기 resolver로 `client.Pull`)·`api/swagger.yaml`(상태 enum), Docker 문서 network `_index.md`(기본 bridge는 resolv.conf 사본, 사용자 정의는 127.0.0.11)·`port-publishing.md`·`packet-filtering-firewalls.md`(ufw)·storage drivers(CMD는 메타데이터만)·build cache·Compose `startup-order.md`·Ubuntu 설치/후속 설정·restart policy·Engine 29 릴리스 노트(containerd image store 신규 설치 기본, loopback 레지스트리), `dockerd --help`(`--userland-proxy`: loopback 트래픽, `--max-concurrent-downloads` 기본 3). 이 호스트 `docker info`: overlayfs `io.containerd.snapshotter.v1`.

### 11.3 발견한 오류와 수정

| # | 위치 | 수정 전 | 수정 후 |
|---|---|---|---|
| 1 | Pull 장면 | `layer 3 · config` — config를 파일시스템 레이어로 그림, 레이어가 바로 "content store(snapshot)"로 | 매니페스트 → **config(JSON) 1개 + layers[]** → content store(blob 원본, digest 검증) → snapshotter(**레이어만** 순서대로 풀기, config는 풀지 않음) |
| 2 | 아키텍처 장면 4단계, 명령 흐름 pull | containerd가 레지스트리에서 받음 | **dockerd**가 받아 containerd content store에 저장(containerd image store 기준) |
| 3 | 생애주기 | `exited → restarting` 화살표 | `running → restarting → running`, on-failure·수동 stop 조건 명시 |
| 4 | 이름 기반 DNS | 내장 DNS → api로 답이 가는 화살표, 기본 bridge도 내장 DNS에 묻는 것처럼 | 답은 묻는 web으로, 통신은 bridge 경유. 기본 bridge는 호스트 resolv.conf의 DNS 서버에 묻고 실패 |
| 5 | 포트 게시 | 127.0.0.1 접속도 iptables NAT로만 | loopback은 **docker-proxy** 중계, 외부만 nat DNAT. 0.0.0.0 게시는 ufw(INPUT)보다 먼저 처리 |
| 6 | 레이어 | "Dockerfile 명령마다 레이어" | FROM은 베이스 레이어, 파일시스템을 바꾸는 명령이 레이어(주로 RUN·COPY·ADD, 디렉터리를 만드는 WORKDIR 포함 — §12에서 보완), CMD·ENV는 config |
| 7 | 빌드 캐시 | CMD를 다시 실행되는 레이어로 표시(빨강) | CMD는 설정만 기록·실행 단계 아님 |
| 8 | Compose up | depends_on 없는 web을 "마지막에 시작", 화살표가 통신·의존 혼용 | web `depends_on: api`, 화살표 = depends_on, condition 없으면 "실행됨"까지만 대기 |
| 9 | 레지스트리 | `localhost:5000` 이미지를 "다른 서버"에서 그대로 pull | 다른 서버는 실제 주소 + TLS 또는 insecure-registries 필요 |
| 10 | 명령 흐름 run | 네트워크 준비가 create와 start 사이, start 요청이 마지막 | create(설정·쓰기 레이어·볼륨 → 201) → start → 네트워크 준비 → task/shim → runc → 204 |
| 11 | 네트워크 상세(실데이터) | host·none 네트워크도 "내장 DNS 127.0.0.11" | host = 호스트 DNS 설정, none = 없음 |
| 12 | Compose 선언 구성도(실데이터) | 익명 볼륨 `/var/cache/nginx`를 bind(▸)로, tmpfs를 `undefined`로 | ◆ (익명) / ○ tmpfs 구분 |
| 13 | 템플릿 흐름 | reverse-proxy `proxy → a → b`(직렬), mysql `db → init → data`, registry `CLI → registry` | `/a/→a · /b/→b`, `init → db → data`, `CLI → dockerd → registry` |
| 14 | Dockerfile 도움말 | FROM에 "메타데이터" 배지 | "베이스 이미지 레이어 · 새 스테이지" |
| 15 | 표현·정밀도 | VM 장면 "지금 이 DAC도 VMware VM 안에서 실행 중"(측정 안 한 단정), 근거 없는 수치(수십 MB·1초·1.1 GB·50 MB·30초+), seccomp/AppArmor 역할 혼동, OOM이면 항상 137, "오래된 docker.io", 체인 첫 칸 "docker CLI"(값은 DAC 협상값), rm 후 "볼륨 데이터는 남음" | 기준 환경 표현, 수치 제거, 역할 분리, 메인 프로세스일 때 137, "비공식 패키지", "CLI · DAC", 익명 볼륨은 rm -v 시 삭제 |
| 16 | 렌더링 | 반대 방향 화살표 라벨 겹침(pause/unpause, stop/start), 짧은 화살표 라벨이 박스에 가려짐(Compose·DNS), 팁 문장 잘림 | 렌더러 `off`(나란히 그리기)·라벨을 박스 위에, 문장 두 줄 |

### 11.4 브라우저 재검증 (격리 인스턴스 8013, 실제 Engine 29.10.1, 이 브랜치 빌드)

| 검사 | 결과 |
|---|---|
| 장면 단계별 자동 검사(15장면 × 모든 매개변수 × 모든 단계, 글자 상자 겹침·viewBox 밖) | 수정 전 94단계 중 36단계 검출(화살표 라벨 겹침 18, 팁 문장 viewBox 밖 9, 멀티 스테이지 라벨 겹침 2 등) → 수정 후 97단계, **화살표·캡션 관련 검출 0**, 콘솔 오류 0. 남은 검출은 수정 전에도 있던 영역 제목×부제 글자 상자 접촉 5종(21단계)이며, 캡처로 실제 글자가 겹치지 않음을 확인 |
| 화면 감사 `tests/e2e/audit.ts` (아키텍처·흐름·이미지·컨테이너·네트워크·볼륨·레지스트리·빌드·Compose·템플릿·학습 3개, 1440 × 라이트·다크) | 26화면 문제 0 |
| 템플릿 흐름 15종 | 모두 표시, 잘림 없음 |
| 네트워크 상세 DNS 행 | host = "없음 (호스트의 DNS 설정 사용)", bridge = "없음 (기본 bridge · 호스트 resolv.conf 사본)" |
| Compose 선언 구성도(익명 볼륨·tmpfs·bind·named가 섞인 YAML) | ▸ ./site · ◆ (익명) /var/cache/nginx · ○ /run · ◆ db-data |
| 단위 테스트 | 35 → **53** 통과 (9 파일, 장면 테스트 18개 추가; 같은 테스트를 수정 전 장면에 돌리면 회귀 3개 실패 확인) · typecheck·build·레퍼런스 ID 검사 통과 |

### 11.5 미검증
- 장면은 개념도입니다. 실제 Engine 동작과의 일치는 문서·소스로 확인했고, 장면 단계마다 이 호스트에서 패킷 경로(docker-proxy vs DNAT)나 재시작 상태 전이를 재현하지는 않았습니다(iptables 조회·dockerd 설정 확인에 root 필요).
- Engine 29의 nftables 방화벽 백엔드, rootless 모드, graphdriver(기존 overlay2) 저장소에서의 pull 경로는 장면에 반영하지 않았습니다(이 호스트는 iptables + containerd image store).
- 영어 캡션은 함께 고쳤지만 영어 화면 감사는 하지 않았습니다. 1440 외 너비는 이번 검사 범위 밖입니다.

## 12. 표현 보완과 v0.2.1 릴리스 회귀 (2026-12-10, STEP 07-A)

### 12.1 표현 보완 4건

| # | 수정 전 | 수정 후 | 근거 |
|---|---|---|---|
| 1 | "RUN·COPY·ADD만 레이어를 만든다" (장면, 이미지 history 안내, 학습·Easy, Dockerfile Studio) | 파일시스템을 바꾸는 명령이 레이어를 만든다 — 주로 RUN·COPY·ADD, 없는 디렉터리를 만드는 WORKDIR 등. Dockerfile Studio의 WORKDIR에 "디렉터리를 새로 만들면 레이어" 표시 | storage driver 문서 "Commands that modify the filesystem create a new layer", Dockerfile reference "If the WORKDIR doesn't exist, it will be created". **실측**: `FROM busybox` + `WORKDIR /dac-wd-new` 빌드 → 레이어 1 → 2, history에서 WORKDIR 8.19 kB (테스트 이미지는 바로 삭제) |
| 2 | docker-proxy·DNAT 경로를 조건 없이 서술 | 기본 설정(iptables 방화벽 백엔드, userland-proxy 사용)의 대표 동작임을 장면 첫 단계·DNAT 단계·방화벽 장면·명령 흐름·학습 모듈에 명시. nftables·userland-proxy=false·rootless·Docker Desktop은 경로가 다름 | `dockerd --help`(`--userland-proxy` 기본 true), 포트 게시·패킷 필터링 문서 |
| 3 | 기본 bridge는 "이름 해석/이름 기반 DNS가 없음" | 컨테이너 이름 자동 해석(서비스 검색)은 없고, 일반 도메인 이름은 호스트 resolv.conf 사본의 DNS 서버로 해석됨. 사용자 정의 네트워크의 내장 DNS는 컨테이너 이름을 답하고 그 밖의 이름은 호스트 DNS로 넘김(장면, 네트워크 상세·통신 테스트 안내, 학습·Easy·트러블슈팅). 장면의 실패 표시는 DNS 서버가 아니라 이름을 찾지 못한 web에 | 네트워크 문서(DNS) |
| 4 | 토폴로지 "초록 = TCP 연결 확인됨", 배지 `연결 확인됨` | "TCP 포트 연결 성공(앱 정상 동작은 별도 확인)", 배지 `TCP 연결 성공`, 표 아래 "응답·인증·데이터 정상 여부는 확인하지 않음" | `nc -z`는 연결 수립만 확인. `e2e:real`은 TCP 확인과 별도로 실제 요청(host → nginx → app → cache)을 검사 |

### 12.2 회귀 검사 (격리 인스턴스 8013, 실제 Engine 29.10.1, 릴리스 트리)

| 검사 | 결과 | 구분 |
|---|---|---|
| 단위 테스트 · 타입 검사 · 빌드 · 레퍼런스 ID | 53/53 · 통과 · 통과 · 통과 | 자동 |
| 장면 단계 자동 검사 (15장면 전 단계) | 97단계, 화살표·캡션 겹침·잘림 0, 콘솔 오류 0 (기존 영역 제목 접촉 5종 제외) | 실제 브라우저 |
| 화면 감사 (보안 검증, 이미지, Dockerfile, 네트워크, 아키텍처·명령 흐름, Compose, 템플릿, 학습 6개, Easy 2개, 트러블슈팅 × 라이트·다크) | 34화면 문제 0, 콘솔 오류·CSP 위반 0 | 실제 브라우저 |
| 바뀐 문구 표시 확인 (Dockerfile WORKDIR 배지·레이어 탭, 네트워크 상세 DNS 행, Easy 09·10, 학습 5개, 명령 흐름) | 모두 표시 | 실제 브라우저 |
| `e2e:real` (core·vim 설치 제외) | 30/30 — 토폴로지·설정 근거·TCP 확인·`TCP 연결 성공` 배지·실제 3-Tier 요청·파일 충돌 409·PTY vi. 전후 Docker 자원 차이 없음 | 실측 |
| `security-check` · npm audit · 변경분 패턴 검사 | 73/73 · 0건 · 0건 (`docs/SECURITY_ASSURANCE_REPORT.md` §8.3) | 실측 |
| 보안 검증 화면 무결성 | 실행 중 코드 = v0.2.1 파일 222개 일치, 검증 기록(v0.2.0) 대비 28개 다름 — 화면은 "공통 검사 결과는 `b7f5d88` 기준"으로 구분 표시 | 실측 |

### 12.3 8002 반영

사용자 인스턴스(127.0.0.1:8002)를 master(`4a2c8e6`, v0.2.1 파일)로 빌드하고 같은 실행 방식(`DAC_PORT=8002 DAC_OPEN_BROWSER=0`, 로그 추가 기록)으로 PID를 지정해 재시작했습니다. 반영 전에 DB를 백업하고 상태를 기록해 비교했습니다.

| 확인 | 결과 |
|---|---|
| 실행 버전 (`/api/meta`) | 0.2.1 |
| 바인딩 · 토큰 없는 API | 127.0.0.1:8002만 · 401 |
| 보안 검증 화면 | 실행 중 코드 = v0.2.1 파일 222개 일치, "공통 검사 결과는 `b7f5d88` 기준" 표시, 콘솔 오류 0 |
| 사용자 데이터 | DB 표별 행 수(작업 기록·진행도·설정) 반영 전후 같음, 접속 토큰 같음 |
| Docker 자원 | 컨테이너·볼륨·네트워크·이미지 목록 반영 전후 같음 |
| 주요 화면 8개 (대시보드, 보안 검증, 학습 3개, 네트워크, 명령 흐름, 템플릿) | 문제 0, 콘솔 오류 0 |

### 12.4 미검증
- §11.5의 항목(패킷 경로·재시작 전이의 호스트 재현, nftables·rootless·graphdriver 변형, 영어 화면 감사, 1440 외 너비).
- 외부 스캐너 10개 분야와 helper 실제 root 검사는 v0.2.1에서 다시 실행하지 않았습니다(결과는 `b7f5d88` 기준).
- `e2e:real`의 core 작업(이미지 pull·컨테이너 실행 등)과 vim 설치 검사는 이번에 실행하지 않았습니다. 해당 서버 코드는 바뀌지 않았습니다.


## 13. 상태 정확성 수정 — v0.3.1 후보 1단계 (2026-12-19~20, v0.3.1에 포함)

대상: `071fa2e`(v0.3.0) + 커밋하지 않은 작업 트리. 환경: Docker Engine이 없는 Ubuntu 22.04, Node 22.24·26.15, Chromium. **이 절의 결과는 모두 가짜 Engine이며 실제 Engine 실측은 0건입니다.** §4·§8의 실측은 이전 버전 결과이므로 이번 변경의 근거로 쓰지 않습니다.

### 13.1 시간 제한 기준 (`apps/server/adapters/docker.ts` `idleLimit`)

제한은 전체 소요 시간이 아니라 **응답이 조용한 시간**입니다.

| 종류 | 제한 | 이유 |
|---|---|---|
| 상태 확인 `/version` | 4초 | 넘으면 `응답 지연`. `중지`는 소켓이 없거나 연결이 거부될 때만 |
| 일반 조회 | 15초 | 멈춘 Engine에서 끝없이 기다리지 않도록 |
| 레지스트리 조회, 컨테이너 변경 내역 | 60초 | 원래 느릴 수 있는 조회 |
| 디스크 사용량 | 120초 | 볼륨·이미지 전체 계산 |
| 통계 스트림 | 20초 | 매초 오므로 20초 침묵은 멈춤 |
| 로그·이벤트 스트림 | 없음 | 조용한 것이 정상 |
| 중지·재시작·pull·exec·정리·백업·복원·전경 실행 | 없음 (작업 취소로 종료) | 먼저 포기하면 Engine이 끝낼 일을 실패로 기록하게 됨. 5초를 넘으면 안내 표시 |
| 네트워크 시험·볼륨 내용 보기 / 실습 검증용 exec | 120초 / 30초 | 짧아야 하는 보조 작업 |

### 13.2 수정 전후 (같은 시험을 v0.3.0과 수정본에 실행)

| 검사 | v0.3.0 | 수정본 | 구분 |
|---|---|---|---|
| `tests/unit/engine-connection.test.ts` | 1/26 | 26/26 | 가짜 Engine |
| `npm run e2e:faults` (느림·실패·끊김·응답 없음, 화면) | 21/59 | 59/59 (Node 26) | 가짜 Engine |

### 13.3 회귀

| 검사 | 결과 | 구분 |
|---|---|---|
| 단위 테스트 전체 | 79/79 (Node 22·26) | 자동 |
| 타입 검사 · 빌드 · 레퍼런스 ID | 통과 | 자동 |
| `security-check` | 73/73 (Node 22·26) | 가짜 Engine |
| 화면 감사: 25화면 × (1440 ko 라이트, 1024 ko 다크, 420 ko 라이트, 1280 en 라이트, 420 en 다크) | 125화면 문제 0 | 가짜 Engine |
| 장애 상태 화면 감사: 10화면 × 420·1024·1440, en 다크 | 30화면 배치 문제 0 (주입한 HTTP 500 콘솔 기록 제외) | 가짜 Engine |
| 성능 (모니터링 45초, v0.3.0 → 수정본) | 서버 CPU 0.73 → 0.78 %, RSS 105 → 104 MB, 요청 43 → 43회/분 | 가짜 Engine |
| 첫 화면 JS (gzip) | 98.6 → 약 100 KB | 측정 |

### 13.4 실제 Engine에서 확인할 항목 (미검증)

운영 자원이 없는 실습 VM에서 별도 `DAC_DATA_DIR`·`DAC_WORKSPACE`·`DOCKER_CONFIG`로 DAC를 띄웁니다. 1번은 수정본을 확인하기 전에 v0.3.0에서 먼저 실행해 기준을 남깁니다.

| # | 절차 | 합격 기준 |
|---|---|---|
| 1 | `docker run -d --name slow busybox sh -c 'trap "" TERM; while :; do sleep 1; done'` 뒤 DAC에서 중지, 시작, 재시작 | 약 10초 뒤 성공. `docker ps -a`와 같은 상태 |
| 2 | 30초마다 한 줄 쓰는 컨테이너의 로그를 5분 보기 | 모든 줄 표시, 끊김 안내 없음 |
| 3 | 컨테이너를 터미널에서 중지 후 시작, 로그에서 `다시 연결` | `exited` 표시 뒤 이어짐. `docker logs`와 비교해 빠진 줄 없음, 중복은 끊긴 그 1초의 줄까지만 |
| 4 | DAC에서 `sleep 20; exit 3` exec | 종료 코드 3 |
| 5 | exec 실행 중 컨테이너를 `docker kill` | 성공으로 기록되지 않음 |
| 6 | 2분 넘게 걸리는 볼륨 백업 후 새 볼륨에 복원 | 둘 다 성공, 파일 해시 같음 |
| 7 | 큰 이미지 pull (압축 해제 구간 포함) | 성공, `docker images`에 있음 |
| 8 | 이벤트 화면을 5분 유휴로 둔 뒤 컨테이너 시작 | 재연결 없이 이벤트 표시 |
| 9 | `sudo kill -STOP $(pidof dockerd)` 30초 뒤 `sudo kill -CONT $(pidof dockerd)` | `응답 지연`과 안내 표시, 보던 목록 유지, 재개 뒤 사라짐 |
| 10 | `sudo systemctl stop docker docker.socket` 뒤 다시 시작 | `Daemon 중지` 표시 뒤 복구 |
| 11 | `sudo systemctl stop docker`만 실행(socket 유지) | 무엇이 표시되는지 **기록**. dockerd가 시작에 실패한 채 소켓만 연결을 받으면 `응답 지연`으로 보일 수 있음 |
| 12 | `npm run e2e:real`, `npm run e2e:functional` 전체 | 모두 통과, 전후 Docker 자원 차이 없음 |
| 13 | Firefox에서 5분 넘는 백업 | 브라우저가 먼저 끊어도 "실패"가 아니라 작업 기록을 보라는 안내 |

9~11번은 Docker를 멈추므로 실습 VM에서만 실행합니다.

### 13.5 알려진 제한
- 멈춘 Engine에 보낸 중지·시작은 취소할 때까지 기다립니다. 취소는 DAC의 대기를 끝낼 뿐 Engine의 작업은 계속될 수 있습니다.
- 다시 연결할 때 끊긴 그 1초 안의 로그는 중복될 수 있습니다.
- 초당 수백 줄의 로그 표시 부하는 이번 범위가 아닙니다.
- 보안 검증 화면은 실행 중 코드가 릴리스 파일과 다르다고 표시합니다. 릴리스 전 작업 트리이므로 정상이며, 해시 목록은 릴리스 때 다시 만듭니다.

## 14. 안정화 2단계 — v0.3.1 후보 (2026-12-20, v0.3.1에 포함)

대상: §13의 작업 트리 + 2단계 변경(커밋하지 않음). 환경은 §13과 같습니다. **모두 가짜 Engine·가짜 sudo 결과이며 실제 Engine·실제 sudo 실측은 0건입니다.**

### 14.1 취소와 실제 종료의 구분 (1단계 재검토)

1단계 코드로 새 시험을 돌린 결과 13개 중 10개가 실패했습니다. 실행 중인 root·Compose 작업이 "취소됨"으로 기록되고, 끝까지 완료된 작업도 "취소됨"이 됐습니다. 수정한 규칙은 다음과 같습니다(`packages/actions/registry.ts` `cancelInfo`).

| 종류 | 작업 | 취소하면 | 기록 |
|---|---|---|---|
| 멈춤 | 빌드, pull·push, Compose build·pull·config | DAC가 실행한 프로세스 또는 받던 요청이 끝남 | 취소됨 |
| 일부 적용 | Compose up·down·stop 등, 볼륨 복원, 정리, 패키지 설치 | 이미 끝난 단계는 남음 | 취소됨 · 일부만 적용됐을 수 있음 |
| 대기만 종료 | 중지·재시작·삭제 같은 Engine API 요청, exec | Engine은 계속 처리할 수 있음 | 취소됨 · 결과 미확인 + 현재 상태 링크 |
| 취소 불가 | 단일 root 작업(서비스, `daemon.json`, 제거). Docker 설치는 위의 "일부 적용" | 일반 사용자는 root 프로세스를 멈출 수 없음 | 버튼 없음, API는 409 |

취소 전에 확인 창이 위 내용을 알립니다. 프로세스가 실제로 끝나야 결과를 기록합니다(SIGTERM, 30초 뒤 SIGKILL). 취소를 눌렀어도 작업이 끝까지 완료됐으면 성공입니다. 변경 작업 중 연결이 끊기면 "실패"가 아니라 "결과 미확인"입니다.

### 14.2 수정 전후

| 검사 | 수정 전 | 수정 후 | 구분 |
|---|---|---|---|
| `tests/unit/cancel.test.ts` | 3/13 (1단계 코드, 이후 2개 추가) | 15/15 | 가짜 Engine·가짜 docker CLI |
| `e2e:faults --only hang` (취소 화면) | 2/7 (1단계 코드) | 7/7 | 가짜 Engine |
| `tests/unit/helper-integrity.test.ts` | 2/9 (종전 판정 방식) | 9/9 | 가짜 sudo |
| `tests/unit/template-copies.test.ts` | 복사본이 `tpl-3tier` 프로젝트·볼륨을 공유 ([알려진 제한](KNOWN_ISSUES.md) P0) | 43/43 | 가짜 Engine, Compose 파일 해석만 |
| `e2e:layout` 토폴로지 | 0/8 (글자 0.7~10.5 px, 컨테이너 링크 0개) | 45/45 (모두 11 px 이상) | 가짜 Engine |
| `e2e:layout` 표 버튼 1024·1280·1440 | 12/15 | 15/15 | 가짜 Engine |
| `e2e:layout` 구성도 글자 대비 4.5:1 | 12/18 (다크에서 1.0까지) | 18/18 | 가짜 Engine |

### 14.3 회귀 (최종 작업 트리)

| 검사 | 결과 | 구분 |
|---|---|---|
| 단위 테스트 전체 | 147/147 (Node 22·26) | 자동 |
| 타입 검사 · 빌드 · 레퍼런스 ID(오프라인) | 통과 | 자동 |
| `e2e:faults` 전체 | 63/63 (Node 26) | 가짜 Engine |
| `security-check` | 73/73, 건너뜀 0 (Node 22·26) | 가짜 Engine |
| 화면 감사 125화면 (§13.3과 같은 조합) | 문제 0 | 가짜 Engine |
| 장애 상태 화면 감사 30화면 | 배치 문제 0 (주입한 HTTP 500 콘솔 기록 제외) | 가짜 Engine |
| 성능 (모니터링 40초, v0.3.0 → 현재, 같은 조건) | 서버 CPU 0.67 → 0.70 %, RSS 104 → 107 MB, Engine 요청 27 → 27회/분 | 가짜 Engine |
| 토폴로지 표시 (컨테이너 70여 개, 중앙값) | 40 → 43 ms | 가짜 Engine |
| 첫 화면 JS (gzip) | 98.1 → 102.3 KB | 측정 |
| `e2e:real`, `e2e:functional`, `helper-root-check.sh` | **실행하지 않음** | 미검증 |
| 원격 Context 경고(Engine → Context) | **화면으로 확인하지 않음** (이 노드에 docker CLI 없음) | 미검증 |

토폴로지의 안내 문장과 접근성 속성은 위 검사 뒤에 바꿨습니다. 그 뒤 타입·빌드·단위 테스트·`e2e:layout` 전체와 토폴로지가 있는 화면 감사를 다시 실행했고, `e2e:faults`·`security-check`·성능은 다시 실행하지 않았습니다.

`e2e:faults`의 취소 안내 검사 하나는 처음에 가끔 실패했습니다. 4.5초 뒤 사라지는 안내를 작업 기록 갱신 뒤에 확인한 검사 순서가 원인이었고, 순서를 고친 뒤 4회 연속 7/7입니다.
`e2e:functional`은 새 복사 규칙에 맞게 고치고 검사(12초 걸리는 중지, 대기만 종료, 복사본 2개 동시 실행)를 추가했습니다. 실행해 보지 못했으므로 검사 코드 자체의 오류도 남아 있을 수 있습니다.

### 14.4 `dac.localhost` 접속 분리 검토

질문: DAC를 `127.0.0.1` 대신 `dac.localhost`로 열면, 같은 VM의 다른 포트(실습 컨테이너)에 DAC 쿠키가 가지 않는가. Chromium 159와 Firefox 159에서 DAC와 다른 포트의 시험 서버로 확인했습니다. 다시 실행: `node tests/e2e/cookie-probe.ts` (DAC·Docker 불필요).

| 경우 | 결과 (두 브라우저 같음) |
|---|---|
| `127.0.0.1`, 다른 포트 | 쿠키 전송됨 |
| `dac.localhost`의 DAC, `127.0.0.1` 다른 포트를 그냥 열기 | 전송 안 됨 |
| `dac.localhost`의 DAC, 다른 포트의 페이지가 `dac.localhost:<자기 포트>`로 이동시킴 | **쿠키 전송됨** |
| 다른 포트에서 DAC의 localStorage 읽기 | 안 보임 |
| 다른 프로그램이 `[::1]:<DAC 포트>`에서 대기 | Chromium은 그쪽으로 연결. `?token=` 주소가 새어 나갈 수 있음. Firefox는 127.0.0.1 |

결론: **적용하지 않습니다.** 우연한 노출만 줄고 의도한 공격은 막지 못하며, IPv6 쪽에 새 위험이 생깁니다. SSH 포트 전달과 기존 즐겨찾기 호환도 나빠집니다. 대안은 [위험 검토 R4](verification/RISK_REVIEW_V031.md). Safari는 미검증입니다.

### 14.5 통합 검증 절차

1·2단계와 인증 개선(§15)을 합쳐 [통합 검증 계획](verification/V031_INTEGRATION_PLAN.md)으로 옮겼습니다.

### 14.6 알려진 제한
- 이미 만든 복사본이 프로젝트를 공유하면 안내만 합니다. 자동으로 이름을 바꾸면 기존 볼륨과 연결이 끊기기 때문입니다.
- helper 해시 비교는 업데이트 뒤 남은 예전 파일과 손상을 찾습니다. 같은 사용자 권한으로 실행되는 악성 프로그램은 막지 못합니다.
- 큰 Compose 프로젝트의 토폴로지는 좌우로 스크롤합니다. 전체 축소 보기는 만들지 않았습니다.
- Easy 실습의 고정 자원 이름은 교재 호환을 위해 그대로입니다.

## 15. 로그인 보호 개선 — R4 (2026-12-20, v0.3.1에 포함)

환경은 §13과 같습니다. 브라우저와 DAC 서버는 실제이고 Engine은 가짜입니다.

### 15.1 확인한 문제

v0.3.0까지 쿠키 값이 **마스터 토큰 자체**였습니다. 브라우저는 쿠키를 같은 127.0.0.1의 모든 포트에 보내므로, 실습 컨테이너의 웹 화면을 열면 그 컨테이너가 토큰을 받았습니다. 받은 값으로 DAC가 열리는 것을 Chromium 159와 Firefox 159에서 확인했습니다. §14에서 제안한 "쿠키 + 두 번째 키"만으로는 부족합니다. 받은 토큰으로 로그인 주소를 만들거나 `Authorization: Bearer`로 쓰면 두 번째 키가 필요 없기 때문입니다.

### 15.2 고른 방법

| 방법 | 판단 |
|---|---|
| `dac.localhost` | 의도한 공격을 막지 못함 (§14.4) |
| 쿠키 + localStorage 키 | 가능하지만 쿠키가 계속 다른 포트로 나가고, 여러 DAC의 쿠키가 서로 덮어씀. 더 얻는 것은 "스크립트가 쿠키를 못 읽음"뿐인데 CSP가 외부 스크립트를 이미 막음 |
| **쿠키 없이 세션 키 (선택)** | 브라우저가 스스로 보내는 자격 증명이 없음. localStorage는 포트까지 구분됨. 로그아웃·만료가 가능하고 코드가 더 적음 |

동작: 접속 주소(`/?token=…`, 종전과 같음) → 60초 동안 한 번만 쓸 수 있는 코드 → 화면이 세션 키로 교환해 localStorage에 저장 → API는 `Authorization` 헤더, WebSocket은 서브프로토콜로 전송(`apps/server/lib/session.ts`, `apps/web/src/lib/session.ts`).

- 세션은 30일 동안 쓰지 않으면 만료되고, 쓰면 연장됩니다. 서버를 다시 시작해도 유지됩니다.
- DB에는 키의 HMAC만 저장합니다. 토큰을 바꾸면 모든 세션이 끝납니다.
- 설정 화면에서 이 브라우저 또는 모든 브라우저를 로그아웃할 수 있고, 열린 웹 터미널도 닫힙니다.
- 이전 버전의 토큰(48자)은 이미 나갔을 수 있으므로 첫 실행 때 한 번 새 토큰(64자)으로 바꿉니다. 기존 사용자는 새 접속 주소를 한 번 열어야 합니다.
- 토큰 파일과 `Authorization: Bearer <토큰>`을 쓰는 스크립트는 그대로 동작합니다.

### 15.3 수정 전후

| 검사 | 수정 전 | 수정 후 | 구분 |
|---|---|---|---|
| 다른 포트의 페이지가 자격 증명을 받음 (Chromium·Firefox) | 받음, 그 값으로 DAC가 열림 | 받지 않음 | 실제 브라우저 |
| `tests/unit/session.test.ts` | 3/15 | 16/16 (추가 1개: 다시 접속하기 전에 연 터미널도 로그아웃하면 닫힘) | 실제 서버 |
| `e2e:session` (로그인·새 탭·재시작·로그아웃·다시 접속·편집기) | — | 28/28, 브라우저마다 4회 연속 | 실제 브라우저, 가짜 Engine |
| SSH 포트 전달 모의 (분리된 네트워크의 브라우저 → 같은 포트로 전달): 로그인·실시간 로그·새로 고침 | — | Chromium·Firefox 통과 | 모의, 실제 `ssh`는 미검증 |

`e2e:session`을 만들며 결함 두 개를 더 찾아 고쳤습니다. 둘 다 처음에는 가끔만 실패하는 검사로 나타났습니다.

- 다른 탭에서 다시 접속한 직후 늦게 도착한 이전 요청의 401이 접속 안내를 다시 띄웠습니다 (이번 변경에서 생긴 결함).
- **편집기가 빠르게 친 글자를 잃었습니다 (v0.3.0에도 있음).** 편집기가 한 박자 늦게 돌아온 자기 글을 외부 변경으로 보고 전체를 되돌렸습니다(`components/Editor.tsx`). Compose·Dockerfile·`.env`·`daemon.json` 편집기가 모두 해당합니다.

| 146자 입력에서 잃은 글자 | v0.3.0 | 수정 후 |
|---|---|---|
| Firefox, 키보드 입력 | 2~8 (수정 직전 빌드 9~10) | 0 |
| Chromium, 키보드 입력 | 0 | 0 |
| 두 브라우저, 쉬지 않고 이어지는 입력 | 73 | 0 |

### 15.4 회귀 (최종 코드)

**실제 Docker Engine에서 실행한 검증은 없습니다.** "모의"는 가짜 Engine이나 가짜 docker 명령을 쓴 결과입니다.

| 검사 | 결과 | 구분 |
|---|---|---|
| 단위 테스트 | 163/163 (Node 22·26) | 자동 |
| 타입 검사(이제 E2E 스크립트 포함)·빌드 | 통과 | 자동 |
| `security-check` | 77/77 (Node 22·26). 쿠키 검사를 세션 검사로 바꾸고 4개 추가 | 가짜 Engine |
| `e2e:faults` / `e2e:layout` | 63/63 / 78/78 | 가짜 Engine |
| 화면 감사 | 125화면 문제 0, 장애 상태 30화면 배치 문제 0 | 가짜 Engine |
| 첫 화면 JS (gzip) | 102.3 → 103.2 KB (v0.3.0은 98.1) | 측정 |
| `scripts/vm-verify.sh` | `--only auto,fake` 전체 통과. REAL 부분은 가짜 docker 명령으로 거부·기록·중단·종료 흐름만 확인 | 실제 Engine 미검증 |
| `e2e:real`, `e2e:functional` | **실제 Engine에서 실행하지 않음.** 빈 값만 돌려주는 가짜 docker 명령으로 끝까지 진행되고 정리되는지만 확인 (이때의 통과·실패 개수는 제품 결과가 아님) | 미검증 |

타입 검사에 E2E 스크립트를 넣자 2단계에서 `e2e:functional`에 넣은 변수 이름 중복이 드러났습니다. 그대로였다면 VM에서 실행되지 않았습니다. 고쳤습니다.

가짜 docker 명령으로 흐름을 끝까지 돌리면서 검증 도구의 결함 두 개를 더 고쳤습니다. `e2e:functional`은 화면 검사가 도중에 오류로 끝나면 종료되지 않았고, `vm-verify.sh`는 중간에 멈추면 검증용 DAC를 남겼습니다.

### 15.5 남는 위험

- 접속 주소의 토큰은 여전히 Docker 전체 권한입니다. 터미널·화면 공유에 노출하지 않아야 합니다.
- DAC를 끈 뒤 **DAC와 같은 포트**(기본 8002)를 다른 프로그램이나 컨테이너가 쓰면, 브라우저는 그것을 같은 사이트로 보고 세션 키를 읽게 할 수 있습니다. 실습 포트로 8002를 쓰지 않습니다.
- 같은 사용자 권한으로 실행되는 프로그램은 토큰 파일을 읽을 수 있습니다.

## 16. v0.3.1 릴리스 검증 (2026-12-20)

§13~§15의 변경과 아래 보안 수정을 합쳐 v0.3.1로 릴리스했습니다. **실제 Docker Engine에서 실행한 검증은 없습니다.** 실제 Engine 검증은 릴리스 이후 별도 실습 VM에서 진행하고 §20에 적습니다.

### 16.1 로그인 우회 (v0.2.0~v0.3.0, 치명적)

로그인 검사가 요청 주소의 글자만 보고 `/api/`·`/ws/`인지 판단했습니다. 라우터는 인코딩된 주소와 절대 주소도 같은 핸들러로 보내므로, 표기를 바꾸면 검사 없이 처리됐습니다. v0.3.1 후보를 커밋한 뒤의 보안 검토에서 발견했습니다. §15까지의 `security-check` 77개는 정상 표기만 시험해 찾지 못했습니다.

이제 연결된 경로(`req.routeOptions.url`)와 주소 글자 중 하나라도 해당하면 로그인을 요구하고, 모든 WebSocket 요청에 로그인을 요구합니다.

| 검사 (토큰 없음, 가짜 Engine) | v0.3.0 | v0.3.1 |
|---|---|---|
| 등록된 모든 API·WebSocket 경로 × 주소 표기 20여 가지 | 2,748건 중 **662건 열림** | 2,796건 중 **0건** |
| `security-check`의 새 검사 2개 | 실패 | 통과 |
| 단위 테스트 "another spelling of a path…" | 수정 전 실패 | 통과 |

v0.2.0과 v0.2.1도 직접 실행해 같은 우회를 확인했습니다. 함께 점검한 정적 파일의 상위 경로 접근, Host 변형, `/api/login` 예외를 이용한 우회는 열리지 않았습니다.

### 16.2 서버 멈춤 (공개되지 않은 결함)

빈 포트 찾기 API에 숫자가 아닌 값을 보내면 무한 반복에 빠졌습니다. §13의 변경에서 생겼고 v0.3.0 이하에는 없습니다(같은 요청에 `port: null`로 답함). 포트 범위를 검사해 400으로 거부합니다.

### 16.3 최종 코드의 회귀

| 검사 | 결과 | 구분 |
|---|---|---|
| 단위 테스트 | 165/165 (Node 22·26) | 자동 |
| 타입 검사·빌드·레퍼런스 ID | 통과 | 자동 |
| npm audit · 패키지 서명 | 취약점 0 · 177개 확인 | 자동 |
| `security-check` | 79/79 (Node 22·26) | 가짜 Engine |
| `e2e:faults` · `e2e:layout` · `e2e:session` | 63/63 · 78/78 · 28/28 | 가짜 Engine |
| 화면 감사 | 125화면 문제 0. 장애 상태 30화면은 주입한 500 응답 외 문제 0 | 가짜 Engine |
| v0.3.0 → v0.3.1 → v0.3.0 데이터 폴더 | 토큰 교체, 작업 기록 유지, 양쪽 로그인 가능 | 가짜 Engine |
| `e2e:real` · `e2e:functional` · 실제 sudo · 새 VM 설치 | **실행하지 않음** | **미검증** |
| 외부 스캐너(Semgrep·Gitleaks·Trivy·ZAP·ClamAV) | 실행하지 않음 | 미검증 |

## 17. v0.3.2 릴리스 검증 (2026-12-23)

보안 수정 6건([보고서 §8.5](SECURITY_ASSURANCE_REPORT.md))을 v0.3.1에 더한 릴리스입니다. **실제 Docker Engine과 브라우저에서 실행한 검증은 없습니다.** 남은 확인은 [TO_VERIFY.md](TO_VERIFY.md)에 있습니다.

환경: Ubuntu 24.04, Node.js 22.24.0, 저장소의 `package-lock.json` 그대로 설치.

| 검사 | v0.3.1 | v0.3.2 | 구분 |
|---|---|---|---|
| 단위 테스트 (빌드한 뒤 실행) | 165/165 | 190/190 | 자동 |
| 새 회귀 테스트 25개를 v0.3.1 코드에서 실행 | 21개 실패 | 25개 통과 | 자동 |
| 타입 검사·빌드 | 통과 | 통과 | 자동 |
| 레퍼런스 ID (`--offline`) | 통과 | 통과 | 자동 |
| npm audit | — | 취약점 0 | 자동 |
| `security-check` (Engine 없음) | 77/79 | 77/79 | 자동 |
| 실제 서버를 켜고 가짜 `xdg-open`으로 프로세스 목록 확인 | 토큰이 보임 | 보이지 않음. 코드는 한 번만 통하고 두 번째는 401 | 자동 |
| `e2e:mock` · `e2e:faults` · `e2e:layout` · `e2e:session` (브라우저) | — | **실행하지 않음** | **미검증** |
| `e2e:real` · `e2e:functional` · 실제 sudo · 새 VM 설치 | — | **실행하지 않음** | **미검증** |
| 외부 스캐너(Semgrep·Gitleaks·Trivy·ZAP·ClamAV) | — | 실행하지 않음 | 미검증 |

`security-check`에서 통과하지 못한 2개는 `read /etc/passwd → 400`과 `read-only Engine proxy serves /info`입니다. 둘 다 연결된 Engine이 있어야 하는 검사라 두 버전에서 똑같이 503이 나왔습니다.

## 18. v0.3.3 릴리스 검증 (2026-12-23)

보안 수정 2건([보고서 §8.6](SECURITY_ASSURANCE_REPORT.md))과 결함 수정을 v0.3.2에 더한 릴리스입니다. v0.3.1 이후의 변경을 **실제 Docker Engine에서 실행한 첫 검증**입니다. 다만 수업에서 쓰는 Ubuntu 22.04 VM이 아니라 클라우드 컨테이너입니다. 남은 확인은 [TO_VERIFY.md](TO_VERIFY.md)에 있습니다.

환경: 클라우드의 Ubuntu 24.04, Node.js 22.24.0, Docker Engine 29.10.1, Compose 5.8.1, buildx 0.39.1, Chromium. DAC는 docker 그룹의 일반 사용자로 실행했습니다.

| 검사 | 결과 | 구분 |
|---|---|---|
| 단위 테스트 (빌드한 뒤 실행) | 229/229 (v0.3.2는 190/190) | 자동 |
| 새 회귀 테스트 39개 | 문제를 잡는 검사가 고치기 전에 실패하고 고친 뒤 통과하는 것을 확인 | 자동 |
| 타입 검사·빌드·레퍼런스 ID (`--offline`) | 통과 | 자동 |
| npm audit | 취약점 0 | 자동 |
| `e2e:functional` | 253/254 | **실제 Engine** |
| `e2e:real` | 44/45 | **실제 Engine** |
| `security-check` | 79/79 | **실제 Engine** |
| 출력이 아주 많은 컨테이너와 명령 | DAC 메모리 최고 약 255 MB에서 멈춤. 끝부분과 종료 코드가 남고, 뺀 글자 수가 표시됨 | **실제 Engine** |
| 화면이 멈춘 상태의 실시간 로그와 터미널 | 메모리가 늘지 않음. 다시 읽으면 빠진 줄 없이 이어짐 | **실제 Engine**·자동 |
| `e2e:faults` · `e2e:layout` · `e2e:session`(Chromium만) | 63/63 · 78/78 · 14/14 | 가짜 Engine |
| `e2e:mock` 화면 감사 (라이트·다크, 한국어·영어) | 1440폭 100개 중 문제 0, 390폭 100개 중 6개(아래) | 가짜 Engine |
| 긴 빌드 로그의 안내와 단계 표시 | 한국어·영어, 라이트·다크, 1440·390에서 확인 | 가짜 Engine |
| `helper-root-check.sh` (네트워크 없는 컨테이너 안의 실제 root) | 27/27 | **실제 Engine** |
| v0.3.2 → v0.3.3 → v0.3.2 데이터 폴더 | 접속 토큰과 작업 기록 유지, 양쪽에서 읽힘 | **실제 Engine** |
| Ubuntu 22.04 VM · Firefox · 실제 sudo · dockerd 중지 | **실행하지 않음** | **미검증** |
| 외부 스캐너(Semgrep·Gitleaks·Trivy·ZAP·ClamAV) | 실행하지 않음 | 미검증 |

통과하지 못한 항목과 이유:

- `e2e:functional`의 `python-app` 템플릿과 `e2e:real`의 마지막 vim 검사: 이 환경은 컨테이너 안에서 인터넷(PyPI, Alpine 저장소)에 접속할 수 없습니다. `python-app`은 DAC 없이 `docker build`로 실행해도 같은 인증서 오류로 실패합니다. 인터넷이 되는 VM에서 다시 확인해야 합니다.
- 화면 감사의 390폭(휴대폰) 100개 중 6개: 설치 관리 화면과 영어 보안 검증 화면의 표가 좁은 폭에서 줄이 잘게 나뉘거나 옆으로 넘칩니다. v0.3.2에서도 같습니다.
- `e2e:faults`: 다른 검사와 동시에 여러 개를 돌려 컴퓨터가 아주 바쁠 때는 화면을 기다리다 시간 초과로 실패하기도 했습니다. 하나만 실행하면 63/63입니다. v0.3.2도 같은 조건에서 똑같이 실패했습니다.
- `e2e:functional`의 `node-app` 템플릿도 다른 검사와 겹쳐 돌렸을 때 한 번 실패했습니다. 이 템플릿은 healthcheck가 없어서 앱이 켜지기 전에 접속하면 실패합니다. 그 뒤 단독으로 7번 실행해 모두 통과했고, 표의 결과는 다른 검사 없이 처음부터 다시 실행한 것입니다.

## 19. 2026-12-25 보안 점검과 HSF 1.3.0 디자인 (v0.4.0)

v0.3.3 위에 [약점 수정](SECURITY_LESSONS.md)과 [새 디자인](verification/HSF_DESIGN.md)을 더한 것입니다. **실제 브라우저, Ubuntu VM, 실제 sudo에서는 실행하지 않았습니다.**

환경: 클라우드 컨테이너, Node.js 24, Docker Engine 29.10.2, Compose 5.8.1, buildx 0.39.1. DAC는 docker 그룹의 일반 사용자로 실행했습니다.

| 검사 | 결과 | 구분 |
|---|---|---|
| 고치기 전의 v0.3.3 단위 테스트 | 228/229. 실패 1개는 이 환경에 `ss` 명령이 없어서였고, 설치한 뒤 통과 | 자동 |
| 단위 테스트 | 442/442 | 자동 |
| 새 파일 시험 23개를 v0.3.3에서 실행 | 21개가 실패하거나 멈춤. 2개는 되던 일이 계속 되는지 보는 시험 | 자동 |
| 타입 검사·빌드·레퍼런스 ID (`--offline`) · npm audit | 통과 · 통과 · 통과 · 취약점 0 | 자동 |
| `npm run contrast` | 디자인 넷 × 라이트·다크, 408쌍 통과 | 자동 |
| `e2e:functional` (브라우저가 필요한 `ui` 구역 제외) | 245/246 | **실제 Engine** |
| `review-check` (이번에 고친 동작) | 25/25 | **실제 Engine** |
| `security-check` | 79/79 | **실제 Engine** |
| `helper-root-check.sh` (Ubuntu 22.04 컨테이너 안의 실제 root) | 36/36 | **실제 Engine** |
| 화면 열기: 네 디자인, 저장된 설정, 주소 28개, 휴대폰 폭의 메뉴 | 124/124 | jsdom (그림을 그리지 않는 가상 브라우저) |
| `e2e:mock` · `e2e:faults` · `e2e:layout` · `e2e:session` · `e2e:real` | **실행하지 않음** (실제 브라우저 필요) | **미검증** |
| Ubuntu 22.04·24.04 VM · 실제 sudo · Firefox · 레지스트리 로그인 | **실행하지 않음** | **미검증** |

- `e2e:functional`에서 통과하지 못한 1개는 `python-app` 템플릿입니다. 이 환경의 컨테이너는 PyPI에 접속할 수 없고, DAC 없이 `docker build`로 실행해도 실패합니다. v0.3.3(§18)에서도 같았습니다.
- 처음 실행에서는 2개가 더 실패했습니다. 하나는 확인 창의 명령에 없는 라벨이 실습 컨테이너에 붙던 것이라 고쳤고, 하나는 앞선 시험이 남긴 이미지 때문에 보류된 것이라 치운 뒤 통과했습니다. 두 구역(`containers`, `images`)을 다시 실행해 65/65입니다.
- 첫 화면에서 받는 양: 435 KB → 533 KB, gzip 144 KB → 168 KB.

## 20. v0.4.0 릴리스 검증 (2026-12-26)

§19의 코드에 새 마스코트를 넣고, 저장소에 빠져 있던 HSF 파일을 더한 것입니다. 서버, Action, root helper의 코드는 §19와 같습니다. 이번에는 **실제 브라우저**로도 실행했습니다.

환경: 클라우드의 Ubuntu 24.04, Node.js 22.24, Chromium(Playwright), Docker Engine 29.10.2, Compose 5.8.1, buildx 0.39.1. DAC는 docker 그룹의 일반 사용자로 실행했습니다.

| 검사 | 결과 | 구분 |
|---|---|---|
| 저장소를 새로 받아 `npm ci`, `npm run build` | 고치기 전에는 **실패**(HSF 파일 13개가 저장소에 없음), 고친 뒤 통과. npm audit 취약점 0 | 자동 |
| 단위 테스트 | 442/442. 처음에는 root 계정에서 돌려 3개, `ss` 명령이 없어 1개가 실패했고, 일반 계정과 `ss`를 갖춘 뒤 그 파일들을 다시 돌려 통과 | 자동 |
| 타입 검사 · `npm run contrast` | 통과 · 408쌍 통과 | 자동 |
| `e2e:layout` | 78/78 | 가짜 Engine, Chromium |
| `e2e:faults` | 63/63. 처음에는 검사가 옛 화면의 이름을 기다려 멈췄고, 파일이 없는 프로젝트로 시험해 1개가 실패했다. 둘 다 검사를 고쳤다 | 가짜 Engine, Chromium |
| `e2e:session` (Chromium만) | 14/14 | 가짜 Engine, Chromium |
| `e2e:mock`: 화면 25개 × 폭 1440·420 × 라이트·다크 | 100개 중 문제 0 | 가짜 Engine, Chromium |
| `e2e:real` (`--no-vim`) | 47/47 | **실제 Engine**, Chromium |
| `e2e:functional --only ui` (§19에서 빠졌던 구역) | 8/8. 나머지 구역은 §19의 245/246을 그대로 씀 | **실제 Engine**, Chromium |
| `security-check` | 79/79 | **실제 Engine** |
| 네 디자인 × 라이트·다크 × 넓은 폭과 휴대폰 폭: 대시보드, 컨테이너, Compose Studio, 터미널, Easy Center, 정보, 접속 창 | 눈으로 보아 겹침·잘림 없음, 가로 넘침 0, 스크립트 오류 0. 모든 자리의 마스코트가 새 그림 | 두 Engine, Chromium |
| v0.3.3에서 저장한 값(다크, 영어, 접은 메뉴)으로 열기 | 클래식, 다크, 영어, 접힌 메뉴 | **실제 Engine**, Chromium |
| Ubuntu 22.04 VM · 실제 sudo · Firefox · 레지스트리 로그인 · 터미널 안의 vim | **실행하지 않음** | **미검증** |

**마스코트 그림을 홈페이지 카드의 그림으로 다시 바꾼 뒤** 화면과 관련된 검사만 다시 돌렸습니다. 서버 코드는 위와 같아서 실제 Engine 검사는 되풀이하지 않았습니다.

| 검사 | 결과 | 구분 |
|---|---|---|
| 저장소를 새로 받아 `npm ci`, 빌드, 타입 검사, 단위 테스트 | 통과, 442/442, npm audit 취약점 0 | 자동 |
| `e2e:layout` · `e2e:session` (Chromium만) | 78/78 · 14/14 | 가짜 Engine, Chromium |
| `e2e:mock`: 화면 8개 × 폭 1440·420 × 라이트·다크 × 한국어·영어 | 64개 중 문제 0 | 가짜 Engine, Chromium |
| 네 디자인 × 라이트·다크 × 넓은 폭과 휴대폰 폭: 메뉴, 접속 창, 정보, Easy Center | 눈으로 보아 그림이 둥글고 잘리지 않음, 스크립트 오류 0 | 가짜 Engine, Chromium |
| README 화면 20장 다시 찍기 | 스크립트 오류 0 | **실제 Engine**, Chromium |

## 21. v0.4.0 발행 전 확인: Ubuntu 22.04 가상 머신 (2026-12-26)

§20 뒤에 발행 전 검토와 새 설치에서 나온 문제 세 가지를 고치고([CHANGELOG](../CHANGELOG.md)), 처음으로 수업과 같은 **Ubuntu 22.04.5 서버 가상 머신**에서 확인했습니다. 실제 sudo도 처음입니다.

환경: Node.js 26.15.1(`install.sh`가 설치), Docker Engine 29.10.2, Compose 5.8.1, buildx 0.39.1. 가상 머신은 CPU를 소프트웨어로 흉내 내서 보통 PC보다 훨씬 느립니다. 브라우저는 다른 PC의 Chromium으로 SSH 터널을 지나 열었습니다.

| 검사 | 결과 | 구분 |
|---|---|---|
| 두 PR을 합친 상태를 새로 받아 `npm ci`, 빌드, 타입 검사, 글자 대비, npm audit | 통과, 408쌍, 취약점 0 | 자동 (개발 PC) |
| 단위 테스트 | 445/445 (Node.js 22.24와 26.15). 고치기 전에는 Docker가 없는 PC에서 시험이 스스로 꺼졌다 | 자동 (개발 PC) |
| 단위 테스트를 가상 머신 안에서 | 436/445. 실패 9개는 5초, 10초 같은 시간 제한이 있는 시험이고, 같은 Node.js 26으로 개발 PC에서는 모두 통과 | 자동 (느린 VM) |
| [학생용 안내](STUDENT_INSTALL_KO.md)대로 새 설치 | 통과. 처음에는 `libatomic1`이 없어 멈췄고, 안내와 설치기를 고쳤다 | **22.04 VM** |
| 설치 센터에서 Docker 설치 | 11단계 통과. 다시 로그인한 뒤 `Engine 실행 중` | **22.04 VM, 실제 sudo** |
| v0.3.3 → v0.4.0 (안내의 순서) | 접속 토큰, 작업 기록, 설정, 컨테이너, 볼륨 유지. 쓰던 Compose 프로젝트의 stop, up, down, up 뒤에 이름과 데이터가 같음 | **22.04 VM** |
| 비밀번호 없는 helper를 쓰던 곳에서 업데이트 | 다르다고 알리고 비밀번호 방식으로 바뀜. `setup-helper.sh`를 다시 실행하면 돌아옴 | **22.04 VM, 실제 sudo** |
| `~/.docker` 권한 정리, 링크로 바꾼 `~/.docker` 거절, 켜진 Engine의 데이터 삭제 거절, 패키지 제거, 데이터 삭제, 다시 설치, 틀린 비밀번호, 기록에 비밀번호 없음 | 10/10 | **22.04 VM, 실제 sudo** |
| 네 디자인 × 라이트·다크 × 1440·390폭 × 화면 6개, 설정에서 바꾸기, v0.3.3의 저장값 | 104/104 (아래 웹 터미널 포함) | **22.04 VM**, Chromium |
| 웹 터미널: 디자인마다 셸에 명령을 입력해 컨테이너에서 확인, vi로 파일 쓰기 | 통과 | **22.04 VM**, Chromium |
| 보안 검증 화면 | "릴리스 v0.4.0 파일과 같습니다" (266개) | **22.04 VM**, Chromium |
| `security-check` · `review-check` · `helper-root-check.sh` | 79/79 · 25/25 · 36/36 | **22.04 VM, 실제 Engine** |
| `e2e:real` (`--no-browser`, 터미널 안의 vim 포함) | 46/46. 처음에는 앱이 뜨기 전에 한 번만 물어 1개가 실패했고, 뜰 때까지 묻도록 검사를 고쳤다 | **22.04 VM, 실제 Engine** |
| `e2e:functional` (화면과 템플릿 구역 제외) | 208/210. 남은 2개(`compose`의 로그 표시와 취소)는 다시 돌려 통과 | **22.04 VM, 실제 Engine** |

- **느린 VM에서 생긴 실패**: `compose` 구역을 다시 돌렸을 때는 다른 8개가 실패했습니다. 시험용 앱의 상태 검사는 2초 안에 끝나야 하는데 이 VM에서는 3.2~4.8초가 걸려, 그것을 기다리는 항목이 모두 멈췄습니다. 이 8개는 앞의 실행에서 통과했습니다. 취소 검사가 처음 실패한 것은 시험을 돌린 명령줄에 같은 글자가 있어 `pgrep`이 그것을 찾았기 때문입니다.
- **템플릿**: 15개 가운데 10개까지 실행해 8개가 통과했고, 그 뒤 VM을 둔 PC의 디스크가 모자라 멈췄습니다. `mariadb`와 `mysql`은 `up --wait`에서 실패했는데, 다른 VM에서 DAC 없이 `docker compose up --wait`만 실행해도 똑같이 실패합니다. 첫 준비에 263초와 500초가 걸려 상태 검사의 횟수를 넘고, 그 뒤에는 정상이 됩니다. 템플릿은 §19의 클라우드 결과를 씁니다.

**확인하지 못한 것 (NOT RUN)**: Firefox, 창이 있는 Ubuntu 데스크톱에서 `./run.sh`로 브라우저 열기, 로그인이 필요한 레지스트리, 실제 `daemon.json` 적용과 복원, Docker 서비스 중지와 복구, 이 VM에서의 모든 템플릿, 외부 보안 스캐너. 발행한 파일로 하는 설치의 결과는 릴리스 글에 적습니다.

## 22. v0.4.1 릴리스 검증 (2026-12-30)

[수업 리허설](CLASS_REHEARSAL.md)에서 찾은 문제를 고친 버전입니다. 고친 것마다 먼저 실패하는 시험을 쓰고, 고친 뒤 통과하는 것과 진짜 화면에서의 동작을 보았습니다.

환경: Ubuntu 22.04.5 가상 머신, Node.js 26.15, Compose 2.40.3, buildx 0.30.1, Docker Engine 29.1.3(Ubuntu의 `docker.io`), Chromium·Firefox(Playwright). 설치 센터와 전체 정리(prune) 검사는 그 안의 **버리는 Ubuntu 22.04 컨테이너**(systemd, 자기만의 Docker Engine 29.10.2 `docker-ce`, Compose 5.8.1, 실제 sudo)에서 했습니다. 설치 센터는 먼저 있던 Docker를 지우고, prune은 시험이 만들지 않은 것도 지우기 때문입니다.

**마지막 코드로 한 번에 돌린 것**

| 검사 | 결과 | 구분 |
|---|---|---|
| 단위 테스트 | 479/479 (v0.4.0은 445개) | 자동 |
| 타입 검사 · 빌드 · 레퍼런스 ID (`--offline`) · npm audit | 통과 · 통과 · 통과 · 취약점 0 | 자동 |
| `npm run contrast` | 408쌍 통과 | 자동 |
| `e2e:layout` · `e2e:faults` | 78/78 · 63/63 | 가짜 Engine, Chromium |
| `e2e:session` | 28/28. **Firefox**는 처음 돌렸다 | 가짜 Engine, Chromium·Firefox |
| `e2e:mock`: 폭 1440·420 × 라이트·다크 | 화면 100개 중 문제 0 | 가짜 Engine, Chromium |
| `security-check` | 79/79 | **실제 Engine** |
| `helper-root-check.sh` | 37/37 | **실제 Engine**, 컨테이너 안의 실제 root |
| `e2e:real` (터미널 안의 vim 포함) | 49/49 | **실제 Engine 29.1.3**, Chromium |
| `e2e:functional`: engine, registry, compose, recovery, templates, monitoring, jobs, easy, content, trouble, sync, ui | 153/153. 템플릿 15종 모두 통과(36/36) | **실제 Engine 29.1.3**, Chromium |
| `e2e:functional`: containers, images, netvol (prune 포함) | 94/94 | **실제 Engine 29.10.2** |

- **처음 돌렸을 때 통과하지 못한 것 4개.** ① 설치 센터의 패키지 상태 검사는 검사가 틀렸다: `docker.io`만 있는 PC에서는 `dpkg`가 `docker-ce`라는 이름을 모른다. 검사를 고쳤다. ② Easy 구역은 앞선 시험이 남긴 파일 때문에 보류되었다. ③ 화면 구역은 맞는 판의 Chromium이 없었다. ④ 메모리를 넘긴 컨테이너의 `OOMKilled`가 `false`였다. DAC 없이 `docker run`으로 12번 해도 2번은 `false`라서 도커 안에서 도커를 돌린 환경의 탓으로 보았다. 네 구역을 다시 돌려 모두 통과했다.

**고치면서 하나씩 해 본 것**

| 해 본 것 | 결과 | 구분 |
|---|---|---|
| `up --wait`: 정상 종료, 늦게 준비되는 것과 섞인 것, 계속 다시 시작하는 것, 0이 아닌 종료, `compose run`이 남긴 것 | 앞의 둘과 마지막은 성공, 가운데 둘은 실패 | **실제 Engine**, Chromium |
| "회수 가능" 용량을 `docker system df`와 견주기 | API 1.44, 1.52(29.1.3)와 29.10.2에서 값과 단위가 같음 | **실제 Engine** |
| Compose·Buildx가 없는 PC에서 나온 명령을 그대로 실행 | `docker.io`와 `docker-ce` 모두 설치되고 안내가 사라짐 | **실제 sudo** |
| `newgrp docker`로 받은 폴더 | 까닭과 `chmod` 명령이 나오고, 실행하면 됨. `install.sh`는 스스로 고침 | **실제 sudo** |
| 설치 센터: 새 설치, 틀린 비밀번호, 제거, 데이터 삭제, 다시 설치 | 통과. 새 설치 11단계 34초 | 버리는 Ubuntu, **실제 sudo**, Chromium |
| `daemon.json`: 적용, 없는 키, 틀린 값, 되돌리기, 1분에 여러 번 | 통과. 틀린 값은 원래대로 돌아감 | **실제 sudo**, Chromium |
| 도커 중지와 복구 | 멈춘 채로 있고, 시작하면 켜짐 | **실제 sudo**, Chromium |
| Easy Center 20단계, Dockerfile Studio, Build Center, 로컬 레지스트리 push·pull | 통과 | **실제 Engine**, Chromium |
| 작업 로그 창: 디자인 넷 × 밝기 둘 × 1440·390폭 | 탭 8/8, 버튼 16/16이 눌림 | **실제 Engine**, Chromium·Firefox |
| v0.4.0의 비밀번호 없는 helper를 쓰던 곳에서 업데이트 | 다르다고 알리고 비밀번호 방식으로 바뀜. `setup-helper.sh`를 다시 실행하면 돌아옴 | 버리는 Ubuntu, **실제 sudo** |

**발행 전 검토**: 처음 보는 검토자가 v0.4.0과의 차이를 한 번 읽고 막을 문제 2개를 찾았습니다(`compose run`이 남긴 컨테이너, 실습 정리의 익명 볼륨 안내). 고친 다음 위의 검사를 돌렸습니다.

**확인하지 못한 것 (NOT RUN)**: snap판 Firefox와 창이 있는 데스크톱에서 브라우저 열기, 로그인이 필요한 레지스트리, 방화벽 화면의 실제 sudo, 컴퓨터를 다시 켠 뒤의 동작, 외부 보안 스캐너. 발행한 파일로 하는 설치의 결과는 릴리스 글에 적습니다.

## 23. v0.5.0 릴리스 검증 (2026-12-31)

정규 과정 17개 단원과 Easy Center의 학습 목표 확인을 더한 버전입니다. 단원의 결과를 어떻게 쟀는지는 [정규 과정을 어떻게 만들고 확인했나](COURSE.md)에 있습니다.

환경: Ubuntu 22.04.5 가상 머신, Node.js 26.15, Docker Engine 29.1.3(Ubuntu의 `docker.io`), Compose 2.40.3, Buildx 0.30.1, Chromium·Firefox(Playwright). 이 가상 머신에는 전부터 있던 이미지가 있어, 그것을 지울 수 있는 검사는 돌리지 않았습니다.

| 검사 | 결과 | 구분 |
|---|---|---|
| 단위 테스트 | 692/692 (v0.4.1은 479개) | 자동 |
| 타입 검사 · 빌드 · 레퍼런스 주소 | 통과 · 통과 · 181개 정상 | 자동 |
| `npm audit` | 높음 0. 보통 1건(`glob`)이 두 패키지에 표시됨. DAC가 쓰지 않는 기능([개발 기록](DEVELOPMENT_LOG.md)). 발행 뒤 `glob`에 낮음 1건이 더 나옴(아래) | 자동 |
| `npm run contrast` | 408쌍 통과 | 자동 |
| `e2e:layout` · `e2e:faults` | 78/78 · 63/63 | 가짜 Engine, Chromium |
| `e2e:session` | 28/28 | 가짜 Engine, Chromium·Firefox |
| `e2e:mock`: 폭 1440·420 × 라이트·다크 | 화면 100개 중 문제 0 | 가짜 Engine, Chromium |
| 단원 17개 × 디자인 4 × 밝기 2 × 폭 2 | 272개 화면에서 글자 대비와 넘침 문제 0. 처음에 넷이 대비 4.3~4.4로 모자라 고침 | **실제 Engine**, Chromium |
| 단원의 복사 단추, 링크, 크게 보기의 키보드 | 모두 정상. 콘솔 오류 0 | **실제 Engine**, Chromium |
| **정규 과정의 명령** (`course:results -- check`) | 281/281 (성공 226, 예상한 실패 29, 정답 17, 모듈의 설명 9) | **실제 Engine** |
| `security-check` | 79/79 | **실제 Engine** |
| `e2e:real` | 49/49 | **실제 Engine**, Chromium |
| `e2e:functional` (images, netvol 빼고 13구역, 템플릿 15종 포함) | 203/203. 처음은 202/203 | **실제 Engine**, Chromium |

- **처음에 떨어진 하나**: Easy 09의 "다른 컨테이너가 HTTP 응답을 받습니다"가 실패했습니다. 확인이 nginx의 처음 페이지 제목을 찾았는데, 06단계에서 학생이 그 페이지를 바꿉니다. 따로 돌렸을 때는 맞았고, 00부터 차례로 돌리자 드러났습니다. 페이지의 내용이 아니라 응답 줄(`HTTP/1.1 200 OK`)을 보게 고치고 Easy 구역을 다시 돌려 30/30 통과했습니다. 다른 구역은 다시 돌리지 않았습니다.
- **과정의 명령에서 떨어진 것**: 발행 전에 다시 재면서 여섯 번 어긋났습니다. 설명이나 예제가 틀린 것이 넷(17단원의 502, 14단원의 오류 번호, 02단원의 `free`와 `OOMKilled`), 결과는 맞고 견주는 법이 좁았던 것이 둘(PID의 자릿수, 네트워크 장치의 수)이었습니다. 저마다 원인을 재고 고친 뒤 전체를 다시 돌렸습니다([기록](COURSE.md)).
- 메모리 제한을 넘긴 컨테이너를 80번 만들었더니 종료 코드는 80번 모두 137(자식이 죽은 예제는 0)로 같았고, `OOMKilled`는 11번이 `false`였습니다. §22에서는 도커 안의 도커 때문이라고 보았는데, 이번에는 가상 머신의 도커에서도 같았습니다. **§22의 그 짐작은 틀렸습니다.**
- 검사가 만든 컨테이너, 볼륨, 네트워크, 이미지, 빌드 캐시는 적어 둔 ID로만 지웠고, 전부터 있던 것은 그대로입니다.

**발행 전 검토**: 처음 보는 검토자 셋이 단원 01~09, 단원 10~17과 바뀐 모듈, 코드를 나눠 읽었습니다. 틀린 설명 14개와 코드 문제를 찾아 고친 다음 위의 검사를 돌렸습니다.

**확인하지 못한 것 (NOT RUN)**

- `e2e:functional`의 images와 netvol 구역: 쓰지 않는 이미지·네트워크·볼륨을 통째로 지우는 검사가 들어 있습니다. v0.4.1에서 통과한 코드와 같습니다.
- `scripts/vm-verify.sh`: 빈 Engine에서만 돌립니다.
- `helper-root-check.sh`, 설치 센터와 `daemon.json`의 실제 sudo: 그 코드가 v0.4.1과 같습니다.
- 과정에서: docker 그룹에 넣어 권한 오류를 고치기(root 필요), rootless, 전체 prune, NAT 규칙 직접 보기(root 필요), 주소 없는 이미지 push(Docker Hub로 나감). 글과 근거 문서만 있고, 단원에도 돌려 보지 않았다고 적었습니다.
- 진짜 휴대폰, 프로젝터, snap판 Firefox, 창이 있는 데스크톱, 로그인이 필요한 레지스트리, 외부 보안 스캐너.

**발행한 뒤에 확인한 것 (2026-12-31)**

| 확인 | 결과 |
|---|---|
| 태그 `v0.5.0`과 합친 커밋 | 둘 다 `8b435a8` |
| 공개된 파일 셋의 체크섬 | 일치. 꾸러미의 파일 596개, 릴리스 파일 목록 327개도 일치 |
| 소스 번들과 태그 | 같은 파일. 태그에서 다시 만든 번들의 SHA-256도 같음 |
| 태그로 새 설치(`install.sh`, 따로 둔 자료 폴더와 포트) | 켜짐. 화면 4개 정상, 콘솔 오류 0, 보안 검증 화면에 "릴리스 v0.5.0 파일과 같습니다" |
| 과정에 저장된 결과 | 단원 17개, 명령 281개(성공 226, 예상한 실패 29, 정답 17, 모듈의 설명 9) |
| `npm audit` 다시 | 높음 0, 보통 1, 낮음 1. 둘 다 `glob` 14.0.9(`@fastify/static` 11.0.0이 씀) |

`glob`의 두 경고(GHSA-ph72-6qx5-m2gq, GHSA-w4g8-mp59-hhc3)는 DAC에 닿지 않습니다. `@fastify/static`은 `wildcard: false`일 때만 `glob`을 부르고, DAC는 그 설정을 쓰지 않습니다(`apps/server/main.ts`). 고친 판은 `glob` 15에 있고 `@fastify/static`의 최신판(11.0.0)은 아직 14를 씁니다. `npm audit fix --force`는 `@fastify/static`을 7.0.4로 내리므로 쓰지 않습니다.

## 24. 정규 과정 심화 (2027-01-01 KST)

`work/dac-course-depth`에서 `e348df1`을 기준으로 확인했습니다. Node 26.15.1, npm 11.21.3에서 `npm ci`로 의존성을 설치했습니다.

| 검사 | 결과 | 확인 범위 |
|---|---|---|
| `npm run typecheck`, `npm run build` | 통과 | 기존 registry.ts 동적·정적 가져오기 중복 경고가 남음 |
| `npm test` | 33개 파일, 714/714 | 17단원 비교 순서, DAC 연결, Bash 묶음 문법 및 아래 저장 기록 포함 |
| 교육 기준 | 281/281 | 성공 226, 예상 실패 29, 정답 17, 모듈 9. 기존 명령과 저장 결과 파일 변경 없음 |
| `npm run check-references`, `npm run contrast` | URL 181개 정상(이동 3개), 대비 408쌍 통과 | 온라인 링크와 8가지 디자인·테마 조합 |
| `e2e:mock` | 100개 화면 이상 없음 | 한국어, 1440·420px, 라이트·다크 |
| `e2e:layout`, `e2e:faults`, `e2e:session` | 78/78, 63/63, 28/28 | 배치·장애 응답과 Chromium·Firefox 세션 |
| `e2e:course` 교육 화면 | 272/272 | Chromium, 17단원 × 디자인 4종 × 라이트·다크 × 1440·360px. 비교 지점 76곳 이동, 설명과 정답을 펼친 배치 검사 |
| `e2e:course` 원문 복사 | 275/275 | 화면에 표시하는 272개 항목과 14단원에서 다시 보여 주는 3개를 클립보드와 대조. 모듈 설명 9개는 단위 시험에서 확인 |

브라우저 검사는 실제 브라우저와 저장소의 시험용 Engine을 사용했습니다. 단위·브라우저 시험에서 생성만 한 컨테이너의 종료 코드, 포트 요청과 게시, UDP의 HTTP 링크, Compose 라벨 누락, 표에서 빠진 오류 출력, 복사 실패 표시를 재현해 고쳤습니다. 14단원의 이동 대상 중복과 CSS 200% 확대 시 본문 넘침도 회귀시험에 넣었습니다.

브라우저 검사와 병행한 단위 시험에서 대용량 YAML 검사 하나가 제한 시간을 넘겼습니다. 제한을 바꾸지 않고 전체 단위 시험을 단독으로 다시 실행해 통과했습니다. 교육 화면 검사도 한 차례 중단돼 처음부터 다시 실행했습니다. 키보드로 결과 펼치기, 다음 명령으로 이동, 전체 화면에서 그림 재생과 단계 이동까지 통과했습니다.

**미실시 (NOT RUN)** 기존 자원과 격리된 전용 Docker Engine을 확보하지 못해 `course:results -- make`와 `check`, `e2e:real`, `e2e:functional`, `scripts/vm-verify.sh`는 실행하지 않았습니다. 위 교육 기준 수치는 저장 기록을 순서대로 기존 판정 함수에 대조한 결과입니다. 실제 CLI와 DAC 화면을 새로 동시 관찰하지 않았습니다.

## 25. v0.6.0 실전 수업 · 2027-01-01~02 KST

[진행표](CLASS_REHEARSAL.md) · [교실 시연](COURSE.md#실시간-시연) · [측정 계획](CLASS_BENCHMARK.md)

이 절은 23·24절 이후의 재시험입니다. 기존 정식판은 `8b435a8`, 교육 브랜치 시작점은 `2ab7f503`, 최종 실행 코드와 교재는 `3fcbc91`입니다. 이후 `0ce85d9`에서 기능 시험의 OOM 증거를 보강했습니다. 실행 코드·의존성·설치 구성과 330개 해시는 동일합니다. `798e39a`는 gate가 기록한 두 줄만 반영합니다. 학습자 대신 자동화로 정해진 절차와 실제 명령을 진행했습니다. 실제 학생의 수료·학습 효과는 측정하지 않았습니다.

Ubuntu 22.04.5 LTS x86_64, 커널 6.8.0-149-generic, 4 vCPU, 시작 시 여유 약 36 GiB. 전용 로컬 Engine 29.1.3, API 1.52, overlayfs, systemd cgroup v2, Compose 2.40.3+ds1-0ubuntu1~22.04.1, Buildx 0.30.1, BuildKit 0.26.2, Node 26.15.1, npm 11.21.3. Node 요구는 22.18 이상입니다. 별도 복제본과 독립 데이터·작업 폴더, 임시 Docker 설정을 사용했습니다. Chromium 159, 세션은 Firefox 159에서도 확인했습니다.

### 저장 기록 재채점

|종류|기대 성공|의도한 실패|해 보기|모듈|합계|
|---|---:|---:|---:|---:|---:|
|17단원 저장 JSON과 예제 YAML 대조|226/226|29/29|17/17|9/9|281/281|

명령 원문과 종류, 순서, 종료 코드, 필수·금지 패턴과 앞뒤 값 관계를 확인했습니다. 의도한 실패에 같은 종료 코드와 무관한 오류 문구를 입력하면 모두 탈락합니다. 저장된 기록을 재채점하는 동안 Docker 명령은 실행하지 않았습니다. 수업 단원 17개, 비교 실습 76개 명령 묶음, 모듈 39개와 Easy 20단계의 연결은 단위 시험에서 확인합니다.

### 실제 Engine에서 명령 재실행

|회차|기대 성공|의도한 실패|해 보기|모듈|합계|
|---|---:|---:|---:|---:|---:|
|원인 확인 전 전체 실행|218/226|29/29|16/17|9/9|272/281|
|원인 확정 뒤 08·12·14만 make|59/59|10/10|3/3|0/0|72/72|
|수정 후 첫 실행 98a927e|226/226|29/29|17/17|9/9|281/281|
|두 번째 실행 98a927e|225/226|29/29|17/17|9/9|280/281|
|스왑 실험 원인 확정 뒤 13만 make|14/14|1/1|1/1|0/0|16/16|
|13 수정 후 첫 회 ed3e12d|226/226|28/29|17/17|9/9|280/281|
|13 수정 후 두 번째 회 ed3e12d|226/226|28/29|17/17|9/9|280/281|
|출력 경로 확인 뒤 07·08만 make|23/23|4/4|2/2|0/0|29/29|
|최종 1회 · 01~17 순서대로|226/226|29/29|17/17|9/9|281/281|
|최종 2회 · 초기 상태 복원, 중단·재개|226/226|29/29|17/17|9/9|281/281|

첫 실행은 제한된 umask로 진행했습니다. 08의 서버 시작, 12의 6개 비교 및 해 보기, 14의 이전 화면과 교체 확인 2개에서 실패했습니다. 다른 조건을 유지하고 예제 소스의 모드만 바꿔 Node의 EACCES와 nginx의 403이 해결되는지 확인했습니다. 기존 명령을 바꾼 08·14와 템플릿을 바꾼 12에만 make를 실행했습니다. 기대 패턴을 완화하지 않았습니다. 단원마다 새 임시 폴더에서 `npm run course:results -- check 06` 형식으로 진행합니다. 단원 종료와 다음 시작 전 자원 수뿐 아니라 컨테이너·네트워크·이미지·태그·볼륨 이름·Buildx 캐시 ID를 대조합니다.

사전에는 기존 기본 네트워크 3개와 이미지 목록 20행, 캐시 ID 110개를 보존했습니다. 컨테이너·볼륨은 비어 있었습니다. 각 시험에서 만든 것만 정리했습니다. 12·14·17, Easy 16과 3계층 템플릿은 같은 이름을 사용할 수 있어 다른 빌드와 함께 실행하지 않았습니다. 10단원과 기능 시험의 인증은 임시 로컬 레지스트리에서만 진행했습니다.

**실제 브라우저와 Engine** · 11단원에서 각 고정 시점의 컨테이너 ID, Image ID, StartedAt을 docker inspect로 독립 대조했습니다. app 인사말의 파일과 해석 결과만 바뀐 시점, restart 후 같은 ID·새 시작 시각, up 후 교체된 app과 유지된 db를 구분했습니다. COPY 변형에서는 편집만 했을 때 태그가 유지됐습니다. 재빌드 시 태그가 바뀌어도 사용자가 받은 원래 응답은 컨테이너 교체 전까지 유지됐습니다. 입력을 그대로 두고 다시 빌드한 로그에 CACHED가 있었고 태그가 가리킨 ID는 달라졌습니다. 캐시 적중만으로 이미지 동일성을 판정하지 않습니다.

|비교 패널에서 한 일|고정 수|관측 결과|
|---|---:|---|
|11단원 기준·저장·restart·up·COPY 첫 배포·편집·빌드·교체|8|모두 HTTP 200. 두 번의 상태 확인과 요청을 포함해 449 / 505 / 539 / 379 / 527 / 523 / 489 / 446ms였습니다.|
|14·17단원 정상·DB 정지·복구·앱 정지·복구|5|같은 GET / 에서 200 → 503 → 200 → 502 → 200. DB 정지 중 app의 /health는 healthy. 요청을 포함한 수집은 각각 616 / 5809 / 625 / 14682 / 382ms였습니다.|

프록시의 지연과 화면 갱신 지연은 구분했습니다. 502 재현은 app을 멈추고 50초 기다린 뒤 같은 요청을 보냈습니다. 별도 단원 명령은 nginx 로그의 113까지 검사합니다. 응답을 고정할 때만 방문 수가 변할 수 있습니다. 표본 요청은 비관리·비실습 URL로 보내지 않습니다.

최종 두 번째 실행 전에는 환경을 기본 목록으로 되돌렸습니다. 06단원 직전 이름 충돌을 만들자 검산기가 코드 3으로 중단됐습니다. 먼저 있던 컨테이너 ID가 그대로인 것을 확인한 뒤 시험에서 만든 충돌용 컨테이너만 회수하고 06단원부터 재개했습니다.

**13단원의 계수 오류** · 98a927e 두 번째 실행에서 스왑을 금지한 실험의 두 번째 숫자가 사라졌습니다. 기존에는 입력 생성, tail과 wc가 모두 같은 16MiB 제한 안에 있었습니다. 표준 오류도 버렸습니다. 같은 파이프를 28번 따로 실행해 보니 OOM으로 종료 코드가 137인 6회 중 3회는 0이 찍혔고 나머지 3회는 아무 숫자도 찍히지 않았습니다. 빈 출력에서도 해당 컨테이너의 oom과 die 이벤트를 모두 확인했습니다. 다른 22회에는 셸이 0으로 끝났습니다. 출력의 부재만으로 0바이트를 입증할 수 없었습니다.

호스트에서 줄바꿈 없는 24MiB를 보내고 받은 바이트를 셌습니다. 컨테이너의 PID 1은 tail 하나입니다. 변수는 스왑 사용 가능 여부입니다. 독립 실행에서 허용 4회 모두 25,165,824바이트와 종료 0, 금지 10회 모두 0바이트와 종료 137을 관측했습니다. 새 단원 명령을 별도로 6회 실행해 두 숫자와 두 종료 코드, 두 한도와 실제 oom 이벤트가 모두 맞은 뒤 13단원만 다시 만들었습니다. 바이트 수, 종료 코드, 제한값 또는 이벤트가 틀리면 실패하는 회귀 시험을 넣었습니다. 호스트에 스왑이 없거나 cgroup에서 제한을 적용할 수 없다면 이 결과를 그대로 기대할 수 없습니다.

**07·08단원의 의도한 실패** · ed3e12d 두 회차에서 각각 한 건씩 저장한 출력과 달랐습니다. 오류의 원인과 종료 코드는 맞았으나 그 실행은 불합격으로 남겼습니다.

- 07의 읽기 전용 볼륨에서 표준 출력과 오류를 별도로 보내자 32회 중 5회에서 오류가 먼저 도착했습니다. 컨테이너 셸에서 `exec 2>&1`로 먼저 합치자 32회 모두 원문 다음에 쓰기 거부가 표시됐습니다. 합성 자료는 그대로였고 64회 모두 종료 1이었습니다. 두 줄이 뒤집히거나 다른 원인으로 실패하면 탈락합니다.
- 08에서는 BuildKit이 전송 시작 줄을 추가로 보냈습니다. 같은 입력으로 일반 진행 표시와 `--progress=quiet`을 6회씩 교차했습니다. 진행 표시를 끈 6회 모두 진단 출력이 바이트 단위로 일치했습니다. 종료 1, 두 경고의 이름과 개수, 원본의 2·3행을 필수로 확인하고 전체 진단도 저장 기록과 대조합니다. 진행률이 필요한 캐시 실습에는 이 옵션을 쓰지 않습니다.

**가변 출력** · 호스트 PID와 안쪽 PID의 관계, IP와 내부 DNS, 재빌드 시 각 단계의 캐시 표시를 단원별로 대조했습니다. 같은 32MiB 제한에서 메모리 부족 이벤트가 발생해도 셸의 마지막 명령에 따라 종료 137과 0이 모두 나왔습니다. 별도로 강제 종료한 컨테이너는 137이고 OOMKilled는 false였습니다. 첫 회의 별도 이벤트 관찰기가 잘못된 필드를 요청해 기록이 빠졌습니다. Actor.ID로 고친 후 다음 회차에 종료 상태와 대조했습니다. 14단원의 내부 루프백 바인드에 최종 회차마다 40번씩 추가로 요청했습니다. 연결 초기화 56은 39회와 35회, 빈 응답 52는 1회와 5회였고 모두 번호와 문구가 일치했습니다. 17단원에서는 502와 프록시 로그 113을 쌍으로 확인했습니다.

**OOM 회귀 시험 보정** · 기능 시험 한 번이 256/257로 끝났습니다. 16MiB를 넘긴 프로세스가 137로 끝났지만 OOMKilled는 false였습니다. 같은 한도로 독립 실행한 20회 중 3회에서 PID 1이 바로 종료됐을 때 die 이벤트만 남았습니다. 종료 직후와 0.5초 뒤 모두 false였습니다. 부모 셸이 자식 상태를 보관하고 1초 후 그 상태로 종료하는 비교군 20회에서는 모두 oom, die와 true를 확인했습니다.

검사에서 자식의 종료 코드를 그대로 전달하게 했습니다. 기존의 true와 137을 계속 요구하며 같은 ID의 실제 oom 이벤트와 16MiB 제한, DAC 응답과 CLI의 일치도 요구합니다. PID 1이 직접 종료된 수업 사례와 별도로 유지합니다. 이 변경은 기능 시험 코드에만 적용됩니다. 첫 실패는 삭제하거나 성공으로 재분류하지 않았습니다. 보강 후 실제 회귀 49건과 기능 시험 257건을 각각 모두 다시 실행했고 통과했습니다.

### 회귀와 보안

- `npm ci`로 175개 패키지를 설치하고 의존성, 타입 검사, 빌드와 `git gate test npm test` 35개 파일 723건을 확인했습니다. 색상 대비 408쌍, 참조 URL 181개를 확인했습니다. 패키지 서명 175개와 증명 66개가 검증됐고 glob 관련 공개 경고 2개 수정 뒤 npm audit 전체와 운영 모두 0건이었습니다.
- 실제 Engine과 DAC 사이의 시험용 소켓 연결만 끊었습니다. 연결 불능이 빈 목록으로 표시되지 않았고, 끊긴 동안 외부에서 만든 무라벨 컨테이너가 재접속 뒤 나타났습니다. 삭제 결과와 토폴로지도 대조했습니다. 편집 파일의 원자적 교체, 잘못된 YAML, 삭제와 복원, 덮어쓰기 직전의 재편집도 확인했습니다. 서버는 409를 반환했고 디스크의 최신 내용과 미저장 편집 모두 남았습니다.
- 실제 Engine의 `e2e:real` 49/49. 컨테이너 안의 vi와 vim, Compose 스케일, TCP 확인, 마운트 파일 저장을 포함합니다.
- 실제 Engine의 `e2e:functional -- --no-global-prune` 257/257. Engine 22, 컨테이너 40, 이미지 23, 네트워크·볼륨 28, 레지스트리 11, Compose 24, 복구 5, 템플릿 36, 모니터링 4, 작업 4, Easy 29, 콘텐츠 5, 장애 안내 8, 동기화 9, UI 8, 정리 1입니다. 별도의 전역 이미지·네트워크·볼륨 prune은 미실시이며 분모에 넣지 않았습니다. 라벨로 한정한 시험 컨테이너 정리는 실행했습니다.
- 보안 재검토 범위와 파일별 검산은 [검증서](SECURITY_AND_TRUST.md)에서 확인합니다. gitleaks, Semgrep, ShellCheck, Bandit, Trivy는 미설치로 미실시입니다. 실제 sudo 설치·제거, 공용 데몬 제어, 운영 설치본 교체, 전역 정리는 하지 않았습니다.

- 가짜 Engine과 실제 브라우저의 `e2e:course` 272화면과 명령 원문 복사 275건 통과. 네 디자인 × 라이트·다크 × 17단원 × 두 너비입니다. 해설 기본 접힘, 비교 대상으로 이동, 링크, 200% 확대, 전체 화면에서 돌아오기와 복사 거부도 검사했습니다. `e2e:faults` 64/64, `e2e:layout` 78/78, `e2e:session` 28/28, 접근·헤더·입력 79/79입니다.
- 모의 데이터로 12개 화면에서 한국어·영어와 라이트·다크, 1366·1920 너비를 교차한 96개 화면 검사에서 검출된 문제는 0건입니다. 모든 조합을 사람이 판독한 수치는 아닙니다. 정규 과정 본문은 한국어입니다.
- 실제 Engine에 연결한 브라우저에서 17단원 타이머 일시 정지, 재개, 초기화 후 180.270초에 0:00까지 해설 접힘을 확인했습니다. 구두 설명의 질은 평가하지 않았습니다.

### 중단과 재시험

- 최초 8회 왕복 시험은 비교표의 긴 명령과 레이어 표시를 수정하면서 중단했습니다. 이후 50회 왕복에서 종료 코드 143으로 끊긴 시도도 있었습니다. 모의 회귀 시험 일부도 도중에 멈췄습니다. 각 실행의 시간과 성공 수를 더하지 않았습니다.
- 실습 네트워크 변경과 브라우저 시험이 겹친 실행에서 첫 동적 모듈 요청이 ERR_NETWORK_CHANGED로 실패했습니다. 첫 진입에서만 한 번 다시 읽도록 제한했습니다. 편집 도중 페이지를 다시 열지 않습니다. 첫 요청을 끊는 회귀 시험을 넣었습니다. 별도 설치 호환 시험에서도 이전판으로 복구한 뒤 화면 대기가 만료됐습니다. 그 시도에는 요청 추적 기록이 없어 원인은 미확정입니다.
- 이전 정식 배포 파일과 새 배포 후보를 격리 경로에 풀어 전체 파일 해시를 대조했습니다. 준비된 npm 캐시와 설치 스크립트로 설치하고 브라우저에서 0.5.0 초기 사용, 0.6.0 새 설치, 자료를 이어 쓰는 업데이트, 백업으로 0.5.0 복귀를 순서대로 확인했습니다. 각 단계에서 버전, Engine, 11·14·17단원을 확인했습니다. 새 설치의 진도는 비어 있었고 업데이트와 복구에서는 설정, 세션 인증에 쓰는 로컬 키, 합성 파일, Easy 진도가 보존됐습니다. 데스크톱 등록 파일은 임시 XDG 경로에서 확인했습니다. 실제 바탕 화면 클릭과 관리자 권한 설치는 시험하지 않았습니다.
- 참조 URL 재검사 한 번은 LXC 소개 페이지의 응답을 받지 못했습니다. URL을 바꾸지 않고 전체 181개를 다시 확인했습니다.

### 재현 방법

새 복제본에서 `git -c alias.gate='!sh memory/gate.sh' gate start`, `npm ci`, `npm run build`를 실행합니다. Chromium과 Firefox는 Playwright가 찾을 수 있어야 합니다. 실제 실습과 가짜 Engine 회귀는 서버와 데이터 경로를 구분합니다. 실제 시험은 로컬 전용 Engine과 비어 있는 실습 폴더에서만 수행합니다. 먼저 Engine과 작업 폴더, 이미지, 여유 용량과 사용 중인 포트를 확인하세요. 해당 단원의 `content/course/examples/NN.yaml` 첫머리 images에 적힌 이미지를 다이제스트가 있는 상태로 준비합니다. 각 시험을 한 번에 하나씩 실행합니다.

- `node tests/e2e/lesson-real.ts --dedicated`는 실행 중인 DAC와 같은 DAC_PORT, DAC_DATA_DIR, DAC_WORKSPACE를 지정합니다. 원본 템플릿과 실습 이름을 다른 사람이 쓰는 동안 실행하지 마세요. 빌드 캐시는 별도로 전후 ID를 대조하고 전용 시험에서 생성한 것만 회수합니다.
- `node tests/e2e/lesson-reconnect.ts --dedicated`는 테스트용 Unix 소켓만 끊습니다. 실제 데몬을 중지하지 않습니다.
- `e2e:functional`은 독립된 DOCKER_CONFIG와 임시 레지스트리에서만 실행합니다. `--no-global-prune`을 붙입니다. [남은 확인](TO_VERIFY.md)을 참고하세요.

### 세 버전 교차 측정

[측정 전 기준](CLASS_BENCHMARK.md)을 적용했습니다. 표의 순서는 p50 / p95 / 최대이며 단위는 ms입니다. 상위 순위는 올림으로 정해 6개의 p95는 최대와 같습니다. 서로 다른 버전의 값은 같은 머신에서 얻었으며 첫 화면은 이미 뜬 서버에 새 브라우저로 접속해 대시보드 버튼이 나타날 때까지입니다.

|동작·버전당 횟수|v0.5.0|2ab7f503|v0.6.0|
|---|---:|---:|---:|
|첫 화면 6|802 / 1354 / 1354|793 / 942 / 942|782 / 921 / 921|
|목록 첫 조작 6|508 / 583 / 583|484 / 556 / 556|514 / 595 / 595|
|학습·목록 전환 72|101 / 810 / 832|89 / 824 / 837|97 / 815 / 853|
|CLI 생성 6|4345 / 4852 / 4852|2328 / 2369 / 2369|29 / 56 / 56|
|CLI 삭제 6|4425 / 4928 / 4928|2362 / 2883 / 2883|319 / 346 / 346|
|vi 저장 6|2313 / 2370 / 2370|2830 / 3359 / 3359|820 / 1326 / 1326|

위 세 행은 동일한 가짜 Engine과 버전 순서를 돌린 18회 실행입니다. 아래 세 행은 실제 전용 Engine을 보는 독립 서버·브라우저 세 쌍입니다. 같은 이름으로 루프백 포트를 바꿔 6회 생성·삭제하고, 각 편집기에 격리된 YAML을 vi로 저장했습니다. CLI가 끝난 시점부터 DOM에서 대응하는 실제 ID나 텍스트를 찾은 시점까지 측정했습니다. 폴링 위상과 브라우저의 감지 간격이 포함되므로 보장 시간으로 쓰지 마세요. 첫 측정에서 vi 최대가 3,388ms로 이전 두 버전 1,402 / 2,377ms에 대한 상대 한도를 초과했습니다. 편집기 확인 주기와 본문 재전송을 고친 뒤 셋 모두 다시 측정했습니다.

|비용 · 중앙값 / 최대|v0.5.0|2ab7f503|v0.6.0|
|---|---:|---:|---:|
|4초 유휴 CPU, 한 코어 %|21 / 25|22 / 29|0 / 1|
|전환 중 CPU, 한 코어 %|137 / 143|133 / 145|114 / 123|
|하위 프로세스 포함 합산 RSS MiB|808 / 817|810 / 812|797 / 807|
|브라우저 JS heap MiB|9 / 12|9 / 11|8 / 9|
|렌더러 TaskDuration ms|2668 / 2901|2560 / 2814|2002 / 2405|
|HTTP 요청 수|103 / 103|103 / 103|85 / 85|
|브라우저 수신 바이트|2798307 / 2798308|2814049 / 2814051|2268529 / 2268532|
|디스크 I/O 바이트 차이|0 / 622592|0 / 634880|0 / 110592|

한 번의 측정은 접속, 목록 진입, 유휴, 6회 왕복입니다. CPU와 RSS는 시험 대상 DAC·브라우저·가짜 Engine 프로세스 트리를 합산했습니다. 브라우저 수신량은 CDP loadingFinished를 더했고 디스크는 목록 진입 이후 /proc의 read_bytes와 write_bytes 합계 차이입니다. 캐시된 읽기나 종료된 프로세스의 I/O가 빠질 수 있습니다. 유휴 CPU는 정수로 반올림합니다. 0은 비용이 전혀 없음을 뜻하지 않습니다. 초기 후보에서는 정지한 SVG의 반복 그리기로 유휴 중앙값이 25%였습니다. 재생 중이고 보일 때만 그리도록 바꾸고, 정지 상태 동작을 브라우저 시험에 넣었습니다. 기본 동작에서 수업 표본 요청과 페이지 오류는 18회 모두 0이었습니다.

```bash
node tests/e2e/class-bench.ts "$V05" "$DEPTH" .
node tests/e2e/class-external.ts --dedicated "$V05" "$DEPTH" .
node tests/e2e/class-bench.ts --soak
```

V05와 DEPTH는 해당 커밋을 별도로 복제해 npm ci와 빌드를 마친 폴더입니다. 외부 변경 시험은 다른 작업이 없는 전용 로컬 Engine과 기존 busybox가 필요합니다. 첫 두 시험을 순차 실행합니다.

공통 항목은 모두 사전 한도 안에 들었습니다. 첫 목록 조작 p95는 이전 정식판보다 12ms, 전환 p95는 5ms 길었습니다. 교차 측정 실행 파일은 정상 종료했습니다. 이를 감싼 로컬 집계 셸은 비어 있는 오류 로그에서 문자열을 찾는 마지막 grep이 1을 반환해 실패로 끝났습니다. 출력 18행과 외부 변경 54행을 독립 파싱해 회차별 표본 수, 오류, 기본 수집 횟수와 허용 기준을 검산했습니다.

### 수업 패널을 열었을 때의 비용

실제 11단원 프로젝트에서 같은 서버와 Chromium 탭을 사용해 세 번 반복했습니다. 닫힘·실시간·고정 후 상태는 각각 10초, 고정은 단추를 누른 뒤 표본이 표시될 때까지 한 번입니다. 표는 각각 중앙값 / 최대입니다. 수업 수집은 전체 브라우저 요청에 포함됩니다. 별도 계측에서 시험 서버와 브라우저 프로세스 트리를 합산했습니다.

|상태|시간 ms|전체 요청|수업 수집|사용자 경로 GET|수신 바이트|CPU 한 코어 %|RSS MiB|JS heap MiB|작업 ms|디스크 I/O 바이트|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|닫힘|10037 / 10047|18 / 19|0 / 0|0 / 0|23806 / 24476|9 / 11|653 / 653|10 / 10|79 / 96|0 / 0|
|실시간|10033 / 10060|21 / 22|3 / 3|0 / 0|34618 / 35346|25 / 29|655 / 655|9 / 9|150 / 223|0 / 0|
|고정 한 번|736 / 1825|4 / 6|1 / 1|1 / 1|6382 / 12778|116 / 149|656 / 659|9 / 9|94 / 517|0 / 0|
|고정 후|10033 / 10033|20 / 20|0 / 0|0 / 0|31770 / 31771|10 / 13|648 / 654|9 / 9|115 / 146|0 / 0|

실시간은 초기 수집을 마친 뒤부터 측정했습니다. 닫혀 있을 때의 9%와 비교해 수집 중 25%, 고정 후에는 10%였습니다. 이 표는 사용자가 패널을 연 뒤의 별도 비용입니다. 평소 유휴 기준은 위의 공통 목록 화면에서 측정했습니다. 이때 파일과 Engine은 다시 읽지만 사용자 경로를 자동 호출하지 않습니다. 고정 한 번의 CPU는 짧은 구간의 값이며 프로세스 시작과 종료에 민감합니다. 전용 Engine 자체와 컨테이너 CPU·메모리는 DAC 프로세스 합계에서 제외합니다.

### 장시간 시험 중 발견한 중복 전송

정지 그림과 편집기를 고친 뒤에도 `98a927e` 연속 시험에서는 첫 10분과 끝 10분의 RSS 중앙값이 690 → 849MiB로 159MiB 늘어 사전 한도 150MiB를 넘었습니다. 241회 왕복의 전환 p95는 앞뒤 172 → 159ms였습니다. 별도 가짜 Engine에서 빠르게 240회 왕복한 뒤 입력을 멈추자 14초 안에 DOM 노드는 13,697 → 1,108개, RSS는 970 → 850MiB가 됐습니다. 이 진단은 60분 판정에 넣지 않았습니다.

단원 화면은 링크를 표시하려고 전체 참고문헌·모듈·Easy 자료를 매번 다시 요청했고 본문 링크에서도 참고문헌을 읽었습니다. 세 원본 목록의 진행 정보 제외 JSON 합계는 91,826바이트였습니다. 단원 응답에 필요한 제목·주소만 담고 본문과 공유하자 추가 자료의 평균은 1,786바이트였습니다. 중복 요청과 공식 문서 링크 누락을 브라우저 회귀에서 검사합니다. 실행 상태나 실습 폴더를 캐시하지 않습니다.

`ed3e12d`로 시작한 다음 60분의 첫 40개 표본 구간에서 HTTP 요청은 689 → 563건, 수신량은 7,311,835 → 3,464,380바이트로 줄었습니다. 첫 10분과 끝 10분의 RSS 중앙값은 674 → 800MiB, 전환 p95는 276 → 287ms였습니다. 이전 두 장시간 시험의 끝부분에는 후속 수정 작업이 진행 중이었으므로 최종 판정은 아래 독립 실행을 사용했습니다. 이들 시험은 실제 명령 실습과 읽기 전용 브라우저를 함께 실행했습니다. 작업 부하의 정확한 순서는 같지 않아 메모리 차이 전부를 단일 원인으로 돌릴 수 없습니다.

### 실제 Engine 연속 수업

각 열은 p50 / p95 / 최대입니다. 단원으로 이동해 비교 지점과 강사 해설을 열고 컨테이너 화면으로 돌아오는 한 쌍을 왕복으로 셉니다. 번호는 01부터 17까지 순환하며 약 15초 간격으로 진행했습니다. 앞뒤 구간은 같은 수의 연속 표본으로 맞췄습니다.

|구간|왕복|한 방향 전환 ms|합산 RSS MiB|JS heap MiB|서버 FD|서버 소켓 FD|
|---|---:|---:|---:|---:|---:|---:|
|첫 10분|40|93/229/846|677/686/695|7/8/9|28/31/38|6/9/16|
|끝 10분|40|96/251/502|767/775/779|8/9/9|28/29/29|6/7/7|
|전체|241|96/255/846|717/770/779|8/9/10|28/29/38|6/7/16|

실행 시간 3600.24초, 전환 482회, 수업 비교 자동 요청 0건, 페이지 오류 0건입니다.

두 구간에서 40개 표본의 처음과 끝을 빼면 요청 582 → 560회, 수신 3,604,327 → 3,230,390바이트, 렌더러 작업 19,312 → 17,967ms, 디스크 I/O는 479,232 → 2,334,720바이트였습니다. 각 구간 안의 차이이므로 첫 표본까지의 로드 비용은 빠집니다. 시작부터 마지막 표본까지 총 3,876회 요청, 31,979,972바이트 수신을 기록했습니다.

전환 p95는 22ms, RSS 중앙값은 90MiB 늘었습니다. FD와 소켓 중앙값은 각각 28개와 6개로 유지됐습니다. 서버에서 센 소켓 FD에는 HTTP 이외 소켓도 포함됩니다. 직전 표본과의 최대 간격은 15.738초였고 0~240번까지 누락이 없었습니다. 정상 종료 후 시험용 수신 포트와 측정 프로세스는 남지 않았습니다. 이전 중단 시도의 빈 작업 폴더와 임시 DB 및 인증 파일은 생성 시각과 소유권을 대조해 따로 회수했습니다.

단일 사용자 환경의 측정입니다. 호스트 과부하나 수강생 여럿이 동시에 접속했을 때의 최대 지연을 보증하지 않습니다.
