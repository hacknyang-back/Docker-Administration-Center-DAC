# Security Assurance Report — DAC Dock (상세 기술 보고서)

> 공개용 요약은 `docs/SECURITY_AND_TRUST.md`와 DAC 화면 **기타 → 보안 검증**(`#/trust`)입니다. 둘 다 `content/security/assurance.json` 하나에서 나옵니다.
> 이 문서는 검사 방법과 판단 근거를 적은 상세 기록입니다. v0.2.0 공개 전에 공개 적합성을 다시 검토했습니다(§8.2): 인증정보·토큰·원본 로그·사용자 홈 경로는 없고, 아직 남은 위험의 악용 절차도 적지 않았습니다. 원본 증거는 저장소 밖으로 내보내지 않는 `.security/raw/<날짜>/`(git 무시)에 있습니다.
> 요청서가 언급한 첨부 "GUIDE 02 — Security Assurance"는 받지 못했습니다. 요청서 본문의 10개 분야·상태 정의·분류 기준을 따랐습니다.

## 1. 대상과 범위

| 항목 | 값 |
|---|---|
| 제품 | DAC Dock (Docker Administration Center) 0.1.0 → 릴리스 0.2.0 (차이는 version 값뿐, §8.2) |
| 검증 대상 커밋 | `b7f5d88` (`content/security/assurance.json`의 `verifiedCommit`). 067ac33 위의 보안 수정 751770b + helper 보완 b7f5d88. 서버·웹 코드는 두 커밋이 같음 |
| 검사일 | 2026-12-10 (KST) |
| 환경 | Ubuntu 22.04.5 LTS VM, Linux 6.8, Docker Engine 29.10.1 (API 1.57), Compose 5.8.1, Buildx 0.39.1, Node.js 26.14.0, npm 11.21.3 |
| 검사 인스턴스 | 사용자 인스턴스(8002)와 데이터를 공유하지 않는 별도 DAC: 실제 Engine 연결(데이터 폴더·워크스페이스·DOCKER_CONFIG 분리), 장애 주입용 가짜 Engine 연결, 수정 전 코드(`git archive 067ac33`) |
| 범위 밖 | Docker Engine·containerd 자체, 운영체제, 사용자가 실행한 이미지, 원격 노드 |

이전 기능 실증 감사(067ac33: 기능 102개, `e2e:functional` 248/248, 결함 36건, 템플릿 15/15, Easy 20/20, 시나리오 6/6)는 다시 하지 않았습니다. 그 결과 중 "코드로만 확인"한 8건(DEF-13·24·26·27·29·32·33·35)만 실행으로 다시 확인했습니다(§6.3).

## 2. 위협 모델과 공격 표면

DAC의 접속 토큰은 Docker 소켓 접근과 같고, Docker 소켓 접근은 그 호스트의 root와 같습니다. 그래서 보안 경계는 "토큰 보유자가 무엇을 할 수 있나"가 아니라 **토큰이 없는 쪽이 토큰 보유자의 권한에 닿을 수 있나**입니다.

| # | 공격 표면 | 신뢰 경계 | 공격자 |
|---|---|---|---|
| S1 | HTTP API 59개 (`/api/*`) | 토큰(쿠키·Bearer), Host 허용 목록, Origin 검사 | 같은 PC의 다른 사용자, 사용자가 연 악성 웹 페이지(CSRF·DNS rebinding) |
| S2 | WebSocket 5개 (logs·stats·events·exec·jobs) — exec는 컨테이너 셸 | 위와 같음 | 교차 사이트 WebSocket |
| S3 | 웹 화면 | CSP, 출력 이스케이프 | 컨테이너 이름·로그·레이블·파일 내용에 심은 마크업(XSS → 토큰 세션 탈취) |
| S4 | Engine 읽기 전용 프록시 (`/api/docker/*`) | GET만, 위험 경로 차단 | 토큰 보유자의 실수, XSS |
| S5 | Action Registry → docker CLI·Engine API | 고정 ID, `need()` 인자 검증, 배열 인자(셸 미경유) | CLI 옵션 주입, 프로토타입 키 |
| S6 | Studio 파일 읽기·쓰기, 템플릿 복사, 볼륨 탐색·백업·복원 | `projectPath()`·`wsPath()` 격리, 해시 충돌 검사 | 악성 프로젝트 내용(심볼릭 링크), 경로 순회 |
| S7 | root helper (`privileged/dac-helper.sh`) | 비밀번호 방식: `sudo -S`, 고정 작업 ID. NOPASSWD 방식: 사용자의 모든 프로세스가 호출 가능 | 같은 사용자 권한의 악성 프로세스 → root |
| S8 | 데이터 폴더(토큰·DB·서버 로그) | 파일 권한 0700/0600 | 같은 PC의 다른 사용자 |
| S9 | 작업 로그·기록 | `mask()`, args의 password 삭제 | 비밀번호·토큰 기록, 긴 입력으로 인한 정지 |
| S10 | 외부 연결 (Docker Hub, get.docker.com, nvm 설치) | 사용자가 누를 때만, 설치 스크립트 해시 | 공급망 |
| S11 | 리슨 주소 | 127.0.0.1, `DAC_HOST`는 환경 변수만 | 네트워크의 다른 호스트 |

## 3. 적용한 검사와 제외한 검사

| # | 분야 | 적용 | 제외·대체 | 이유 |
|---|---|---|---|---|
| 01 | SAST | Semgrep(TS/JS·React·Node·OWASP·명령 주입·Dockerfile·Compose), ShellCheck, 정규식 시간 측정 | Bandit은 저장소의 Python 2개 파일에만 | TS/Node 제품에 Python 전용 도구를 억지로 쓰지 않음 |
| 02 | SCA | npm audit(전체·운영), npm audit signatures, Trivy fs | trivy image(템플릿 베이스 이미지) | 사용자가 고르는 이미지, 범위 밖으로 기록 |
| 03 | Secret | Gitleaks(이력·빌드 결과물), Trivy secret(작업 트리), 실행 중 토큰 노출 검사 | — | |
| 04 | DAST | ZAP 능동 스캔(가짜 Engine), ZAP 수동 스캔(실제 Engine) | 작업 실행·sudo·재시작·원격 스크립트·Hub·WebSocket 경로는 능동 스캔에서 제외 | 실제 자원 변경·외부 요청. 인증·입력 검증은 security-check와 기능 감사로 확인 |
| 05 | Malware | ClamAV(저장소 전체, node_modules·빌드 포함) | 이미지 | |
| 06 | Network | TShark 루프백 캡처 | 외부 인터페이스 캡처 → strace connect로 대체 | 127.0.0.1 바인딩 |
| 07 | Behavior | strace(execve·connect·bind·파일 쓰기·삭제·권한) | 실제 sudo 작업 | BLOCKED |
| 08 | Integrity | 파일별 SHA-256 목록 + 실행 중 대조, 레지스트리 서명, 설치 스크립트 해시 | 서명 릴리스 | 공개 단계(STEP 06) |
| 09 | Input | security-check 입력 36개, 단위 테스트, ZAP 퍼징 | — | |
| 10 | Access | security-check 접근 32개·헤더 5개, helper 실제 root 검사 27개 | 실제 sudo | BLOCKED |

## 4. 도구·버전·명령

`$OUT` = `.security/raw/2026-12-10`. 같은 정적 검사는 `scripts/security-scan.sh`로 다시 실행할 수 있습니다(설치되지 않은 도구는 "not-run"으로 기록, 통과로 치지 않음).

| 도구 | 버전 | 명령 (요지) | 종료 코드 |
|---|---|---|---|
| Gitleaks | 8.30.1 | `gitleaks git --redact .` / `gitleaks dir --redact dist/web` | 0 / 0 |
| Semgrep | 1.188.0 | `semgrep scan --metrics=off --config p/javascript p/typescript p/react p/nodejsscan p/owasp-top-ten p/command-injection p/secrets p/dockerfile p/docker-compose` | 0 (경고는 결과 파일에, `--error` 미사용) |
| ShellCheck | 0.12.0 | `shellcheck -f json1 install.sh run.sh privileged/*.sh scripts/*.sh tests/e2e/helper-root-check.sh` | 1 (경고 있음) |
| Bandit | 1.9.4 | `bandit -f json scripts/gen-reference-mapping.py templates/python-app/app.py` | 1 (경고 있음) |
| npm audit | npm 11.21.3 | `npm audit --json`, `npm audit --omit=dev --json`, `npm audit signatures` | 0 |
| Trivy | 0.77.0 | `trivy fs --scanners vuln,secret,misconfig --skip-dirs node_modules,dist,.security .` | 0 |
| ClamAV | 1.5.5, DB 28206 | `clamav/clamav:stable` 컨테이너, 저장소 읽기 전용 마운트, `freshclam; clamscan -r -i` | 0 |
| OWASP ZAP | 2.17.1 | `zaproxy/zap-stable` 컨테이너, Automation Framework: replacer(Authorization) → requestor(시드) → spider → passiveScan-wait → activeScan(가짜 Engine만) → 보고서 | 0 |
| TShark | 4.6.10 | `alpine` 컨테이너(`--net=host`, NET_RAW·NET_ADMIN), `tshark -i lo -f 'tcp port <port>'` | 0 |
| strace | 5.16 | `strace -f -tt -e trace=execve,connect,bind,listen,openat,unlinkat,unlink,renameat2,rename,chmod,fchmodat,mkdir,mkdirat node apps/server/main.ts` | — |
| security-check | 저장소 | `node tests/e2e/security-check.ts --base <url> --data <DATA_DIR> --ws <WORKSPACE> --out <json>` | 0 |
| helper-root-check | 저장소 | `bash tests/e2e/helper-root-check.sh` (네트워크 없는 컨테이너의 실제 root, apt·systemctl 등은 가짜) | 0 |
| Vitest | 5.1.2 | `npm test` (보안 단위 테스트 `tests/unit/security.test.ts` 포함) | 0 |

검사용 컨테이너에는 `com.hacknyang.dac.audit=security` 레이블을 붙였고, 끝난 뒤 모두 지웠습니다.

## 5. 발견 사항과 위험 평가

분류: **실제 취약점** / **결함** / **강화** / **오탐·해당 없음** / **환경 의존** / **미검증**.

### 5.1 실제 취약점·결함 (모두 수정)

| ID | 분류 | 심각도 | 내용 | 영향 범위 | 찾은 방법 |
|---|---|---|---|---|---|
| SEC-01 | 결함(가용성) | Low | helper의 버전 확인이 `grep -q`로 일찍 끝나면 앞 단계가 SIGPIPE를 받고 `pipefail` 때문에 제공된 버전도 거부 | 설치 실패(무작위) | ShellCheck SC2337(warning 3건: helper 1, run.sh 2) → 컨테이너 실제 root, 5,000줄 목록 10회 → 10회 거부 |
| SEC-02 | 실제 취약점 | Medium | `daemon.apply`의 경로 검사가 상위 디렉터리 표기를 걸러내지 못함 | NOPASSWD 설치에서 사용자 권한 프로세스가 root만 읽는 파일 내용을 Engine 설정 위치로 옮길 수 있음. 비밀번호 방식에서는 사용자가 비밀번호를 넣어야 함 | 수동 검토 → 컨테이너 실제 root로 재현 |
| SEC-03 | 실제 취약점(DoS) | Medium | 작업 로그 마스킹 정규식이 키워드 반복 입력에서 역추적 폭증 | 빌드 로그 한 줄로 이벤트 루프 수 초 정지 | 100 KB 입력 측정 2905 ms |
| SEC-04 | 실제 취약점(가용성) | Medium | 자식 프로세스가 stdin을 읽기 전에 끝나면 EPIPE가 처리되지 않아 DAC 종료 | sudo 거부·잘못된 로그인 인자로 DAC 전체 정지 | 단위 테스트의 처리되지 않은 오류 → 실제 인스턴스 재현 |
| SEC-05 | 실제 취약점(심층 방어) | Medium | CSP·nosniff·Referrer-Policy·X-Frame-Options 없음 | XSS가 생기면 토큰 세션으로 Docker(=root) 작업 가능, 프레임 삽입 | security-check, TShark |
| SEC-06 | 결함 | Low | `constructor`·`__proto__`·`toString` 작업 ID가 500 | 오류 경로 | security-check |
| SEC-07 | 실제 취약점(옵션 주입) | Low | 이미지 매니페스트 조회의 참조가 `-`로 시작하면 CLI 옵션으로 전달 | 토큰 보유자 한정, 조회 명령 | security-check |
| SEC-08 | 강화 | Info | `--format` 연습의 필터 키가 `-`로 시작 가능 | 값 뒤에 붙어 악용 불가 확인 | security-check |
| SEC-09 | 강화 | Low | 이미 있던 데이터 폴더의 권한을 고치지 않음(775) | 작업 기록·서버 로그 노출(토큰 파일은 0600) | security-check(수정 전 코드) |
| SEC-10 | 강화 | Low | 토큰 비교가 상수 시간이 아님 | 이론적 시간 측정 | 수동 검토 |
| SEC-11 | 결함 | Info | 로컬 HTTP 확인 거부가 500 | 없음 | TShark 상태 코드 분석 |
| SEC-12 | 결함 | Low | 작업 기록 `limit`에 숫자가 아닌 값이 SQLite까지 가서 500과 드라이버 메시지 | 정보 노출(쿼리는 매개변수화, 주입 불가) | ZAP(SQL Injection 경고) |
| SEC-13 | 공급망 강화 | Low | 설치 스크립트가 nvm 설치 스크립트를 태그로만 고정해 바로 실행 | 태그 이동·다운로드 변조 시 실행 | 수동 검토 |
| SEC-14 | 결함 | Low | 파일시스템 오류(없는 폴더 등)가 500 | 없음 | ZAP 수동 스캔(Application Error Disclosure, 실제 Engine) |
| SEC-15 | 실제 취약점(심층 방어) | Low | `daemon.apply`가 경로를 검사한 뒤 `--validate`와 `install`에서 다시 열어, 그 사이에 링크나 다른 내용으로 바꿔치기할 틈 | 기본 Ubuntu(`fs.protected_symlinks`·`protected_hardlinks`=1)에서는 링크·하드링크 방식이 막힘. 내용 바꿔치기는 검증 안 된 설정 설치(실패 시 백업 복구) | 751770b 커밋 후 자동 보안 리뷰 |

### 5.2 오탐·해당 없음

| 도구 | 경고 | 판단 | 근거 |
|---|---|---|---|
| Semgrep | regex_dos 8건 | 오탐 | 각 정규식을 100 KB 입력으로 측정, 선형. 단위 테스트에 시간 예산(250 ms) |
| Semgrep·Bandit | 템플릿 앱의 0.0.0.0 바인딩 | 해당 없음 | 컨테이너 내부 주소. 호스트 게시는 127.0.0.1 |
| Semgrep | YAML 10개 파싱 오류(첫 검사에서는 장면 파일 1개 시간 초과도) | 미검사로 기록 | 데이터 파일 |
| ShellCheck | SC2086·SC1091·SC2012 (info) | 오탐(의도) | 의도된 단어 분리, 런타임 source 경로, 사람용 출력. warning SC2337은 실제 결함 → SEC-01 |
| Trivy | java-tomcat 템플릿 root 실행(HIGH), HEALTHCHECK 없음(LOW) | 받아들인 위험 | 학습용, 127.0.0.1 게시 |
| ZAP | SQL Injection — `/api/jobs` | 오탐(→ SEC-12 결함은 수정) | 매개변수화 쿼리 |
| ZAP | SQL Injection — `/api/http-check` | 오탐 | 이 경로는 DB를 쓰지 않음. 응답의 응답 시간(ms) 값이 매번 달라 참/거짓 비교가 흔들림 |
| ZAP | Server Side Template Injection — `/api/cli-format` | 의도된 기능 | Go 템플릿을 docker CLI가 렌더링. 템플릿 함수에 명령 실행·파일 접근 없음, 결과는 토큰 보유자가 이미 보는 목록, 형식 길이 300자 |
| ZAP | CSP style-src unsafe-inline | 받아들인 위험 | CodeMirror·xterm.js가 실행 중 `<style>` 삽입. script-src는 self |
| ZAP | SRI 속성 없음 | 해당 없음 | 모든 스크립트가 같은 출처, CDN 없음 |
| ZAP | Private IP·Timestamp 노출 | 해당 없음 | 컨테이너 IP·생성 시각 표시가 제품 기능 |
| ZAP | Suspicious Comments — `/api/files` | 해당 없음 | ZAP이 퍼징으로 만든 파일 이름. 300개 모두 격리 워크스페이스 안에만 생김(밖 0개) |

## 6. 수정과 재검사

### 6.1 수정 내용

| ID | 파일 | 수정 |
|---|---|---|
| SEC-01 | `privileged/dac-helper.sh`, `run.sh` | `grep -q` 대신 끝까지 읽는 `grep -xF … >/dev/null` |
| SEC-02 | `privileged/dac-helper.sh` | 경로를 고정 형식 정규식(`/tmp/dac-daemon-<숫자>-<숫자>.json`)으로 검사, 일반 파일이고 링크가 아닐 것 |
| SEC-03 | `apps/server/lib/jobs.ts` | 키워드 뒤 반복을 `{0,64}`로 제한 |
| SEC-04 | `apps/server/lib/exec.ts` | 자식 stdin의 error 처리(종료 코드가 실패를 보고) |
| SEC-05 | `apps/server/main.ts` | 모든 응답에 CSP(`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'` 등), nosniff, no-referrer, X-Frame-Options DENY, COOP·CORP, API는 `Cache-Control: no-store` |
| SEC-06 | `apps/server/actions.ts` | 자기 속성(`Object.hasOwn`)만 작업으로 인정 → 404 |
| SEC-07·08 | `apps/server/routes/api.ts` | 첫 글자가 `-`가 아닐 것 → 400 |
| SEC-09 | `apps/server/lib/store.ts` | 시작할 때 데이터 폴더 0700 |
| SEC-10 | `apps/server/main.ts` | `timingSafeEqual` |
| SEC-11 | `apps/server/lib/verify.ts` | 파싱 불가·비로컬 URL → 400 |
| SEC-12 | `apps/server/routes/api.ts` | 양의 정수만, 최대 1000 → 그 외 400 |
| SEC-13 | `install.sh` | 내려받은 nvm 설치 스크립트의 SHA-256 확인 후 실행 |
| SEC-14 | `apps/server/main.ts` | 공통 오류 처리기: 파일시스템 오류 ENOENT·ENOTDIR → 404, EACCES·EPERM → 403 (spawn 오류 제외) |
| SEC-15 | `privileged/dac-helper.sh` | 후보 파일을 디스크립터 하나로 열고, 그 디스크립터가 검사한 일반 파일(같은 device:inode)이며 sudo 호출자(SUDO_UID) 소유인지 확인한 뒤 root 소유 임시 사본으로 검증·설치 |

### 6.2 재검사 결과 (수정 전 → 후)

| 검사 | 수정 전 코드 | 최종 코드 | 환경 |
|---|---|---|---|
| security-check | 57/68 (접근 31/32, 헤더 0/5, 입력 26/31) | **73/73** (접근 32/32, 헤더 5/5, 입력 36/36) | 실제 Engine |
| helper-root-check | 13/24 | **27/27** (SEC-15 검사 3개 추가) | 컨테이너 실제 root |
| 마스킹 정규식 100 KB | 2905 ms | 9 ms | — |
| EPIPE 재현 | DAC 프로세스 종료 | 계속 동작, 500과 메시지 | 실제 인스턴스 + 가짜 sudo |
| ZAP 능동(가짜 Engine) | High 2 (SQLi `/api/jobs`, SSTI) | 최종: High 1 (SSTI, 의도된 기능), Medium 2종(CSP unsafe-inline, SRI), Low 2종. 중간 재스캔 한 번에서만 `/api/http-check` SQLi 오탐 | 가짜 Engine |
| ZAP 수동(실제 Engine) | Application Error Disclosure 1 (SEC-14) | 최종: 사라짐. Medium 1종(CSP unsafe-inline), Low 2종(해당 없음) | 실제 Engine |
| nvm 스크립트 | 검사 없이 실행 | 정상본 통과, 1바이트 바꾼 사본 거부 | — |

### 6.3 이전 감사 "코드로만 확인" 8건의 실행 재검증

| DEF | 내용 | 이번 검증 | 환경 | 결과 |
|---|---|---|---|---|
| DEF-13 | dockerd가 안 떠도 설치 성공 표시 | 소켓을 치우고 연결을 끊은 뒤 확인 → "Cannot connect"로 실패, 권한 000 → 재로그인 필요 | 가짜 Engine (단위 테스트) | PASS · 실제 dockerd 중지는 **BLOCKED** |
| DEF-24 | 터미널 소켓 오류로 DAC 종료 | 실제 컨테이너 셸 연결 중 Engine 연결을 끊음(소켓 프록시 종료) | **실제 Engine** | PASS — 터미널에 `read ECONNRESET`과 종료 표시, DAC는 200 응답 계속 |
| DEF-26 | inspect 오류에 컨테이너가 조용히 빠짐 | inspect 500 주입 → 오류 표시, 404는 제외 | 가짜 Engine | PASS |
| DEF-27 | 실패한 백업 파일이 남음 | 백업 실패 주입 → 같은 파일 `rm -f` | 가짜 Engine | PASS |
| DEF-29 | 빌드 캐시 정리 실패 무시 | build prune 500 주입 → 작업 실패 | 가짜 Engine | PASS |
| DEF-32 | helper 실패를 모두 비밀번호 오류로 표시 | 가짜 sudo: "Sorry, try again" → 비밀번호 오류, "not in sudoers" → 다른 오류 | 가짜 sudo | PASS · 실제 sudo **BLOCKED** |
| DEF-33 | 스트림 끊김이 "aborted"로만 남음 | 스트림 중간 절단 주입 → "connection lost" | 가짜 Engine | PASS |
| DEF-35 | 예측 가능한 /tmp 임시 파일 | 같은 이름의 링크를 미리 심음 → EEXIST, 대상 파일 안 생김. helper는 링크·상위 경로 거부(컨테이너 root) | 단위 테스트 + 컨테이너 root | PASS · 실제 sudo **BLOCKED** |

이전에 고친 심볼릭 링크(DEF-01)와 볼륨 마운트 범위 수정은 실제 Engine 인스턴스에서 security-check로 다시 확인했습니다: 링크를 통한 읽기, 끊긴 링크로 밖에 쓰기, `../` 쓰기, 인코딩된 상위 경로, 볼륨 탐색·백업·복원의 호스트 경로 → 모두 400, 밖에 파일 생성 없음.

## 7. 회귀 검사 (최종 코드)

| 검사 | 결과 | 환경 |
|---|---|---|
| `npm test` | 8 파일, 35 테스트 통과 | — |
| `npm run typecheck` / `npm run build` | 오류 0 / 성공 | — |
| `npm run check-references` | 126 URL 실접속 OK | 인터넷 |
| `npm run e2e:real` | **49/49** (CSP 적용 상태) | 실제 Engine |
| security-check | **73/73** | 실제 Engine |
| helper-root-check | **27/27** | 컨테이너 실제 root |
| 전 화면 감사 | §7.1 | 가짜 Engine |
| 보안 검증 화면 감사 | 8 화면(1440·390 × 라이트·다크 × ko·en) 문제 0, 콘솔 오류 0 | 실제 Engine |
| ZAP 최종 재스캔 | §7.1 | 가짜·실제 Engine |
| 정적 검사 재실행(`scripts/security-scan.sh`) | §7.1 | 커밋된 최종 코드 |

### 7.1 최종 재실행 결과

정적 검사는 최종 코드 커밋 b7f5d88에서 `scripts/security-scan.sh`로 다시 실행했습니다(`runs.jsonl`에 도구별 버전·종료 코드·시각). 서버·웹 코드는 751770b와 b7f5d88이 같으므로(b7f5d88은 helper와 검사 스크립트만 바꿈) 동적 검사는 751770b 코드로 한 결과입니다.

| 검사 | 최종 결과 | 첫 검사 |
|---|---|---|
| Gitleaks 이력 / 빌드 결과물 | 커밋 17개 0건 / 0건 | 커밋 15개 0건 / 0건 |
| Semgrep | 9건(regex_dos 8 오탐, 0.0.0.0 1 해당 없음), YAML 파싱 오류 10 | 같음(+ 시간 초과 1) |
| ShellCheck | 10건, 모두 info | 13건(warning 3 = SEC-01) |
| Bandit | 1건(템플릿 0.0.0.0, 해당 없음) | 같음 |
| npm audit 전체·운영 | 0 / 0 | 0 / 0 |
| npm audit signatures | 서명 177개, 출처 증명 65개 검증 | 같음 |
| Trivy fs | 취약점 0, 비밀 0, 템플릿 설정 경고(java-tomcat HIGH 1·MEDIUM 1, HEALTHCHECK LOW 3) | 같음 |
| ClamAV 1.5.5 (DB 28206) | 16,103개 파일, 감염 0 | 15,992개, 감염 0 |
| helper-root-check | 27/27 | 13/24 |
| ZAP 능동 (가짜 Engine, 751770b) | High 1(SSTI 의도), Medium 2종, Low 2종 | High 2, Medium 2종, Low 2종 |
| ZAP 수동 (실제 Engine, 751770b) | Medium 1종(CSP), Low 2종 | + Application Error Disclosure(SEC-14) |
| 전 화면 감사 (가짜 Engine, 25경로 × 1440·390 × 라이트·다크 × ko·en) | 200 화면, 콘솔 오류 0, CSP 위반 0. 경고 4화면 = 390px 설치 관리 표 줄바꿈(수정 전 코드 067ac33에서도 같음, 기존 문제) | — |
| 전 화면 감사 (실제 Engine, 1440·420, 이전 UI 감사와 같은 폭) | 200 화면, 콘솔 오류 0. 경고 2화면(모니터링 420px의 숫자 칸) → 다시 실행하면 수정 전·후 코드 모두 통과(실행 중 값에 따른 일시적 경고) | — |


## 8. 미검증 항목과 잔여 위험

| 상태 | 항목 | 이유·대체 검증 |
|---|---|---|
| BLOCKED | root helper를 실제 sudo로 실행(설치·daemon.json 적용·복원·DEF-32·DEF-35) | 실제 sudo와 되돌릴 수 있는 VM 필요. 컨테이너 실제 root + 가짜 sudo로 대체 |
| BLOCKED | 실제 dockerd 중지·재시작(DEF-13) | 호스트 Docker 서비스를 멈춰야 함. 가짜 Engine으로 대체 |
| ACCEPTED RISK | NOPASSWD helper = root 권한 | docker 그룹과 같은 신뢰 수준. 작업 ID·인자 검사 강화 |
| ACCEPTED RISK | 비밀번호 방식에서 사용자 소유 helper를 root로 실행 | 파일을 바꿀 수 있는 프로세스는 이미 그 사용자 권한(sudo 별칭 바꿔치기와 같은 수준). 고정 설치는 root 소유 사본 |
| ACCEPTED RISK | CSP `style-src 'unsafe-inline'` | 라이브러리 요구. 스크립트 실행은 막힘 |
| ACCEPTED RISK | 로그인 링크의 토큰, 쿠키 1년, 로그아웃·교체 기능 없음 | 로컬 전용. 링크는 곧바로 쿠키로 바뀌고 no-referrer. 토큰 파일을 지우고 재시작하면 새 토큰(24바이트 난수) |
| ACCEPTED RISK | 파일 저장 검사-쓰기 경쟁 조건 | 이미 프로젝트 폴더 쓰기 권한이 있어야 함 |
| ACCEPTED RISK | 빌드 API가 프로젝트 밖 컨텍스트 허용 | UI는 보내지 않음. 토큰 = Docker 권한 |
| ACCEPTED RISK | `DAC_HOST`로 다른 주소에 노출 | 운영자 환경 변수만. 평문 HTTP이므로 권장하지 않음 |
| ACCEPTED RISK | java-tomcat 템플릿 root 실행 | 학습용, 127.0.0.1 |
| DEFERRED | 빌드 컨텍스트 미리보기의 민감 파일 경고 | 새 기능. 이번 단계 범위 밖 |
| DEFERRED | 서명된 릴리스·태그 | STEP 06 |
| NOT TESTED | 템플릿 베이스 이미지 OS 패키지 취약점 | trivy image 미실행 |
| NOT TESTED | 작업 실행·sudo·WebSocket 경로 퍼징 | 실제 자원 변경. 인증·입력 검증은 다른 검사로 확인 |
| NOT TESTED | Chromium 외 브라우저, Ubuntu 22.04 외 OS | 단일 환경 |

> **정정 (2026-12-20)**: 아래 판정 당시의 코드에는 로그인 우회(SEC-16)와 쿠키를 통한 토큰 유출(SEC-17)이 있었고, 이 검사가 찾지 못했습니다. v0.3.1에서 고쳤습니다(§8.4).

미해결 중대 위험(인증 우회·임의 명령 실행·비밀 유출·데이터 파괴): **확인된 것 없음**. 다만 BLOCKED 항목이 남아 있어 **정식 배포 가능 판정은 하지 않았습니다**.

### 8.1 BLOCKED 항목의 최소 실행 절차 (되돌릴 수 있는 VM 스냅샷에서)

실제 운영 호스트에서 하지 마세요. 아래는 Docker 서비스를 멈추고 `/etc/docker/daemon.json`을 바꿉니다.

```bash
# 0) 스냅샷을 만든 뒤, DAC를 별도 데이터 폴더로 실행
DAC_PORT=8012 DAC_DATA_DIR=/tmp/dac-sec/data DAC_WORKSPACE=/tmp/dac-sec/ws ./run.sh

# 1) helper 인자 검사 (실제 sudo). 기대값: 3 (거부)
sudo bash privileged/dac-helper.sh daemon.apply /tmp/dac-daemon-1-1/../../etc/hostname; echo "exit=$?"
ln -s /etc/hostname /tmp/dac-daemon-2-2.json; sudo bash privileged/dac-helper.sh daemon.apply /tmp/dac-daemon-2-2.json; echo "exit=$?"; rm -f /tmp/dac-daemon-2-2.json
sudo bash privileged/dac-helper.sh install.packages 'no-such-version'; echo "exit=$?"
sudo bash privileged/dac-helper.sh service.restart 'docker;id'; echo "exit=$?"

# 2) DEF-32: DAC 화면에서 읽기 전용 root 작업(Engine → 방화벽 규칙 보기, firewall.inspect)을 틀린 비밀번호로 실행 → "비밀번호가 올바르지 않습니다",
#    sudo 권한이 없는 사용자로 DAC 실행 → 다른 오류 메시지(비밀번호 오류로 표시되지 않아야 함)

# 3) DEF-35·daemon.json: Engine → daemon.json에서 log-level만 바꿔 적용 → 적용·재시작 성공 → 복원
#    적용 직후 ls -l /tmp/dac-daemon-* 에 남은 파일이 없어야 함

# 4) DEF-13: DAC 대시보드를 연 상태로
sudo systemctl stop docker docker.socket   # → "Engine 중지" 표시, DAC 계속 동작
sudo systemctl start docker                 # → 자동 복구

# 5) NOPASSWD 설치 후 1)을 sudo -n 으로 반복, 끝나면 제거
sudo ./privileged/setup-helper.sh && sudo -n /usr/local/lib/dac/dac-helper.sh check
sudo ./privileged/setup-helper.sh --remove
```

### 8.2 v0.2.0 공개 전 재검토 (2026-12-10, STEP 06)

전체 검사를 반복하지 않고, 릴리스 변경과 공개에 직접 관련된 범위만 확인했습니다.

**검증 대상과 릴리스의 차이**: `git diff b7f5d88 -- apps packages privileged templates content scripts run.sh install.sh package.json package-lock.json tsconfig.json ':!content/security'`의 바뀐 줄은 `package.json`(1줄)과 `package-lock.json`(2줄)의 `"version": "0.1.0"` → `"0.2.0"`뿐입니다. SHA-256 목록은 v0.2.0 파일로 다시 만들었고(222개, 바뀐 줄 2개), 검증 대상 커밋 표시는 `b7f5d88`로 유지했습니다.

**남은 위험의 실제 영향 (소스코드로 다시 확인)**. 아래 세 가지는 인증 우회나 의도된 권한 경계 우회가 아니라고 판단했습니다. 그래도 최종 수용 여부는 운영자가 판단할 위험으로 표시했습니다.

| 위험 | 악용 조건 | 영향 범위 | 완화와 수용 근거 |
|---|---|---|---|
| 파일 저장의 검사-쓰기 경쟁 조건 (`projectPath()` → `readFileSync`/`writeFileSync`) | 웹 토큰을 가진 사용자가 파일을 열거나 저장하는 순간, 프로젝트 폴더에 쓸 수 있는 다른 프로세스(같은 사용자의 프로세스나 그 폴더를 쓰기 가능하게 마운트한 컨테이너)가 경로 검사와 쓰기 사이의 짧은 틈에 그 경로를 폴더 밖으로 바꿔야 함 | DAC 실행 사용자(root 아님)가 원래 쓸 수 있는 폴더 밖 파일 하나에, 사용자가 저장하던 내용이 쓰임. 읽기는 토큰 보유자 화면에만 표시 | 토큰 없이 실행할 수 없음. 그 폴더에 쓸 수 있는 쪽은 이미 compose.yaml·Dockerfile을 바꿀 수 있어 새 능력을 얻지 않음. 정적인 심볼릭 링크는 실제 경로 검사로 막힘(DEF-01). 신뢰하지 않는 컨테이너에 프로젝트 폴더를 쓰기 가능하게 마운트하지 말 것 |
| 빌드 API의 프로젝트 밖 컨텍스트 (`build.run`의 `context`·`file`) | 웹 토큰 필요. 웹 화면은 작업 폴더·태그·타깃·캐시 옵션만 보내고 컨텍스트·Dockerfile 경로는 보내지 않음 | 토큰 보유자가 넓은 경로를 컨텍스트로 지정하면 사용자 권한으로 읽을 수 있는 파일이 이미지 레이어에 들어갈 수 있음 | 토큰 = Docker 권한(= root)이라 경계를 넘지 않음. 남는 위험은 실수로 비밀을 이미지에 넣는 것(미리보기 경고는 DEFERRED) |
| NOPASSWD helper | 사용자가 `setup-helper.sh`를 sudo로 직접 실행해 설치했을 때만 해당 | 그 사용자의 어떤 프로세스든 비밀번호 없이 고정 작업(설치·제거, `/var/lib/docker` 삭제, daemon.json 적용, docker 그룹 추가 등)을 root로 실행 → 사실상 root | 선택 기능. 이미 docker 그룹이면 추가로 잃는 권한은 없으나 비밀번호 확인이 사라짐. 인자 검사 강화(SEC-01·02·15). 여러 사람이 쓰는 호스트에는 설치하지 말 것 |

이전 기능 감사에서 고친 심볼릭 링크(DEF-01)와 볼륨 마운트(볼륨 이름만 허용, 호스트 경로 거부) 문제는 STEP 05에서 실제 Engine으로 다시 확인한 결과(D06·D08 PASS)를 그대로 씁니다. 로그인 링크의 토큰·1년 쿠키, `DAC_HOST`, CSP 인라인 스타일, java-tomcat root 실행은 §8 표의 판단에서 바뀐 것이 없습니다.

**공개 대상 민감정보 점검**:
- Gitleaks 8.30.1로 전체 이력 18커밋과 추적 파일 전체를 검사했고, 유출은 0건입니다.
- 실행 중인 DAC 토큰 문자열은 이력 전체에서 0건입니다.
- 텍스트에서 홈 경로·호스트명·이메일·인증값 형태를 찾았습니다. 3건이 나왔고 모두 테스트용 가짜 값, 예시 경로 `/home/me`, 시험 서브넷이었습니다.
- 공개 예정 스크린샷 134장은 전체 경로를 표시하는 화면(Dockerfile Studio·Build의 프로젝트 폴더 카드, 설정)이 들어 있지 않음을 코드와 대표 캡처로 확인했습니다. 다른 화면은 `~`나 격리 인스턴스의 `/tmp` 경로만 보여 줍니다.
- `.security/raw/`, `dist/`, `node_modules/`, 토큰·DB는 추적하지 않습니다.

### 8.3 v0.2.1 변경 범위 검증 (2026-12-10, STEP 07-A)

v0.2.1은 교육 그림·문구를 고친 수정 릴리스입니다. 전체 전문 검사는 반복하지 않았고, 위 판정과 10개 분야 결과는 검증 커밋 `b7f5d88` 기준으로 그대로 둡니다. 검증 기록과 릴리스의 무결성 정보는 따로 둡니다.

| 구분 | 파일 | 기준 |
|---|---|---|
| 검증 기록 | `content/security/SHA256SUMS` (222개, 바꾸지 않음) | v0.2.0 파일 = `b7f5d88` + version 값 |
| 릴리스 | `content/security/RELEASE-SHA256SUMS` (222개) | v0.2.1 파일. `assurance.json`의 `release` 항목(`node scripts/security-record.ts release 0.2.1`) |

보안 검증 화면은 실행 중인 코드가 둘 중 어느 쪽과 같은지 보여 줍니다. v0.2.1을 실행하면 "릴리스 v0.2.1 파일과 같음, 공통 검사 결과는 `b7f5d88` 기준"으로 표시되고, 검증 기록과는 28개 파일이 다릅니다.

**`b7f5d88` 이후 바뀐 범위**: 웹 화면 표시(장면 데이터·렌더러·문구), 템플릿 3개의 흐름 문구, 학습·Easy·트러블슈팅 콘텐츠, 보안 검증 화면의 릴리스 무결성 표시. 서버·root helper·설치 스크립트·Action 정의 중 바뀐 파일은 `apps/server/lib/assurance.ts` 하나입니다. 이 파일은 고정된 이름의 목록 파일(`content/security/` 안)만 읽습니다. 의존성 목록은 같고 `package-lock.json`은 version 값만 다릅니다.

| 검사 | 결과 |
|---|---|
| `tests/e2e/security-check.ts` (격리 인스턴스) | **73/73** — 접근 통제 32/32, 보안 헤더 5/5, 입력 검증 36/36 |
| npm audit (npm 11.21.3) · npm audit signatures | 운영·전체 의존성 취약점 0건 · 레지스트리 서명 31개, attestation 12개, 무효·누락 없음 |
| 변경분 패턴 검사 (`git diff b7f5d88`의 추가된 줄) | 토큰·키·비밀번호 형태 0건, 위험한 출력·실행 코드(`dangerouslySetInnerHTML`·`innerHTML`·`eval`·`new Function`·`child_process`) 추가 0건. Gitleaks가 이 환경에 없어 정규식으로 대신했습니다 |
| 단위 테스트 · 타입 검사 · 빌드 | 53/53 · 통과 · 통과 |
| 실제 Engine `e2e:real` (core·vim 설치 제외) | 30/30, 테스트 전후 Docker 자원 차이 없음 |
| 브라우저 재검증 | 화면 34개 문제 0, 콘솔 오류·CSP 위반 0, 실행 중 코드 = 릴리스 파일 222개 일치 |

**공개 전 민감정보 점검**:
- 실행 중인 두 DAC 인스턴스의 토큰은 모든 커밋과 공개 대상 트리에서 0건입니다.
- 개인 홈 경로와 이메일은 트리와 이력에서 0건입니다.
- 이 VM의 실제 호스트 이름이 가짜 Engine 픽스처(`tests/fixtures/fake-engine.ts`의 `Name`)에 있었습니다. 2026-12-05 커밋 `0448ac1`부터 이미 공개된 이력입니다. v0.2.1 트리에서는 `dac-lab-vm`으로 바꿨습니다. 이력은 다시 쓰지 않았으므로 이전 커밋과 v0.2.0에는 남아 있습니다. 웹 화면은 호스트 이름을 표시하지 않으므로 공개 스크린샷에는 나오지 않습니다.
- 새 이미지 파일은 없습니다.

**다시 실행하지 않은 것**: 공통 10개 분야의 외부 도구(Semgrep·ShellCheck·Bandit·Trivy·Gitleaks·OWASP ZAP·ClamAV·TShark·strace)와 helper 실제 root 검사. 이 도구들은 이 환경에 설치되어 있지 않고, 이번 범위의 변경은 서버 권한 경계에 닿지 않습니다. 다음 전체 검증 때 v0.2.1 이후 코드로 다시 실행해야 합니다.

## 9. 내부 증거 위치 (git 무시, 저장소 밖으로 내보내지 않음)

| 파일 (`.security/raw/2026-12-10/`) | 내용 |
|---|---|
| `gitleaks-git.json`, `gitleaks-dist.json` | Gitleaks 결과(마스킹) |
| `semgrep.json`, `shellcheck.json`, `bandit.json` | SAST 원본 |
| `npm-audit-*.json`, `npm-audit-signatures.txt`, `trivy-fs.json` | SCA·secret·설정 |
| `clamav.log` | ClamAV 요약 |
| `security-check-before.json`, `security-check-after.json`, `security-check-final.json` | 수정 전·후·최종 |
| `helper-root-before.jsonl`, `helper-root-after.jsonl`, `helper-root-final.jsonl` | helper 실제 root 검사 |
| `strace-8012.log`, `strace-summary.json` | 행위 추적(원본은 경로 포함, 공개 금지) |
| `tshark-summary.json` | 트래픽 요약(pcap 원본은 토큰 포함 → 임시 폴더에만 두고 삭제) |
| `def24-exec-drop.txt` | DEF-24 실제 Engine 결과 |
| `zap-*.json`, `zap-*.html` | ZAP 보고서(토큰은 헤더 치환 규칙에만 있고 보고서에는 없음) |
| `runs.jsonl` | `scripts/security-scan.sh`의 도구별 버전·종료 코드·시각 |

### 8.4 v0.3.1 보안 수정 (2026-12-20)

| ID | 문제 | 해당 버전 | 심각도 | 수정 |
|---|---|---|---|---|
| SEC-16 | 주소 표기를 바꾼 로그인 우회 | v0.2.0~v0.3.0 | Critical | 연결된 경로를 기준으로 로그인 검사 |
| SEC-17 | 쿠키가 다른 포트로 접속 토큰을 전송 | v0.2.0~v0.3.0 | High | 쿠키 제거, 포트별로 분리되는 세션 키, 로그아웃·만료, 이전 토큰 교체 |

**놓친 이유**: 접근 통제 검사는 모든 경로를 시험했지만 정상 표기만 썼습니다. 쿠키는 속성만 확인하고 다른 포트로 전송되는지는 보지 않았습니다. 두 경우 모두 `security-check`와 `e2e:session`에 상설 검사로 넣었습니다.

**실행한 검사와 하지 않은 검사**: [TEST_REPORT §16](TEST_REPORT.md). 공통 10개 분야의 외부 스캐너와 실제 Engine 검사는 다시 실행하지 않았으므로, §1~§8.2의 판정은 여전히 `b7f5d88` 기준입니다.

### 8.5 v0.3.2 보안 수정 (2026-12-23)

코드를 직접 읽는 점검에서 6건을 확인하고 고쳤습니다. 모두 v0.2.0~v0.3.1에 해당합니다. 수정 전 코드에서 실패하고 수정 후 통과하는 회귀 테스트를 `tests/unit`에 넣었습니다.

| ID | 문제 | 심각도 | 수정 |
|---|---|---|---|
| SEC-18 | 브라우저를 열 때 접속 토큰이 프로세스 목록에 보임 | High | 본인만 읽는 임시 파일과 한 번만 쓰는 코드로 엶 |
| SEC-19 | 이미지 라벨의 원격 Compose 파일을 실행할 수 있음 | Medium | 프로젝트 폴더 안에 있는 파일만 사용 |
| SEC-20 | 라벨·네트워크 별칭이 정규식으로 쓰임 | Medium | 특수 문자를 모두 이스케이프 |
| SEC-21 | 작업 기록에 비밀 값의 일부가 남음 | Low | 글자로 만들기 전에 이름을 기준으로 가림 |
| SEC-22 | 복사용 명령에 라벨 값이 따옴표 없이 들어감 | Low | 셸 따옴표로 감쌈 |
| SEC-23 | `lang` 값으로 다른 `.md` 파일을 읽을 수 있음 | Low | 두 글자 언어 코드만 허용 |

**실행한 검사와 하지 않은 검사**: [TEST_REPORT §17](TEST_REPORT.md). 외부 스캐너, 브라우저, 실제 Engine 검사는 다시 실행하지 않았습니다.

### 8.6 v0.3.3 보안 수정 (2026-12-23)

모두 v0.2.0~v0.3.2에 해당합니다. 실제 Engine에서 재현한 뒤 고쳤고, 고치기 전에 실패하고 고친 뒤 통과하는 회귀 테스트를 `tests/unit/output-limits.test.ts`에 넣었습니다.

| ID | 문제 | 심각도 | 수정 |
|---|---|---|---|
| SEC-24 | 출력이 아주 많으면 메모리를 계속 쓰거나 멈춤 | Medium | 로그와 결과에 크기 한도를 두고 처음과 끝을 남김. 실시간 화면은 받는 속도에 맞춰 읽음. 통째로 읽어야 하는 값은 64 MB를 넘으면 오류 |
| SEC-25 | 나뉘어 도착한 비밀 값의 뒷부분이 작업 기록에 남음 | Low | 끝나지 않은 줄은 0.1초, 끝나지 않은 비밀 값은 약 1초 동안 나머지를 기다린 뒤 가림. 표준 출력과 오류 출력은 따로 기다림. 긴 출력을 줄일 때도 이름과 값 사이를 자르지 않음 |

**실행한 검사와 하지 않은 검사**: [TEST_REPORT §18](TEST_REPORT.md). 외부 스캐너, 실제 sudo, Ubuntu 22.04 VM 검사는 실행하지 않았습니다.
