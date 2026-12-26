# Security & Trust — DAC Dock (Docker Administration Center)

> 이 문서는 `content/security/assurance.json`에서 생성됩니다(`node scripts/security-record.ts report`). DAC 웹 화면 **보안 검증**(`#/trust`)도 같은 기록을 보여 줍니다.
> 홍보용 배지가 아니라 검증 기록입니다. 실행하지 않은 검사는 미검증으로 표시합니다.

## 요약

| 항목 | 값 |
|---|---|
| 제품 / 버전 | DAC Dock (Docker Administration Center) / 0.2.0 |
| 검증 대상 커밋 | `b7f5d88` |
| 소스 SHA-256 (파일 222개 목록의 해시) | `sha256:233e822bbb6b4bb76f238afec5a3704774eb64f5acff19155ea804312fdb4317` |
| 최종 검사 | 2026-12-10T04:54:00+09:00 |
| 환경 | Ubuntu 22.04.5 LTS VM (Linux 6.8) · Docker Engine 29.10.1 (API 1.57) · Compose 5.8.1 · Node.js 26.14.0 · 격리된 데이터 폴더·워크스페이스·DOCKER_CONFIG를 쓰는 별도 DAC 인스턴스와 가짜 Engine |
| 실제 실행한 공통 검사 | 10 / 10 |
| 공통 검사 상태 | PASS 8 · ACCEPTED RISK 2 |
| DAC 특화 검사 상태 | PASS 12 · BLOCKED 2 · ACCEPTED RISK 2 · MITIGATED 1 |
| 미해결 중대 위험 | 0건 |

**조건부: 로컬(127.0.0.1) 단일 사용자 도구로 사용 가능. 정식 배포 판정은 아님** 정정(2026-12-23): 이 검증(커밋 b7f5d88)은 v0.2.0~v0.3.0에 있던 로그인 우회(SEC-16)와 쿠키를 통한 토큰 유출(SEC-17)을 찾지 못했습니다. 두 문제는 v0.3.1에서 고쳤습니다. 접속 토큰이 프로세스 목록에 보이던 문제(SEC-18) 등 6건도 찾지 못했고 v0.3.2에서 고쳤습니다. 이전 버전은 사용하지 마세요. 출력이 아주 많을 때 멈출 수 있던 문제(SEC-24) 등 2건은 v0.3.3에서 고쳤습니다. v0.3.1 이후의 변경은 클라우드의 실제 Docker Engine(Ubuntu 24.04)에서 확인했고 Ubuntu 22.04 VM에서는 검증하지 않았습니다. 아래는 당시 기록입니다. 검사에서 찾은 문제는 모두 수정하고 같은 방법으로 다시 확인했습니다. 당시에는 남은 인증 우회·임의 명령 실행·비밀 유출·데이터 파괴 문제를 확인하지 못했습니다. 다만 실제 sudo 경로는 아직 실행해 보지 않았고(BLOCKED), 몇 가지 위험은 설계상 받아들인 것(ACCEPTED RISK)입니다. 정식 배포 판정은 이 항목들을 확인한 뒤 내립니다.

- 127.0.0.1에만 바인딩한 상태로 씁니다. DAC_HOST로 다른 주소에 노출하면 토큰이 평문 HTTP로 오갑니다.
- DAC 접속 토큰은 Docker 접근 권한, 즉 그 호스트의 root와 같은 권한입니다. 다른 사람과 공유하지 마세요.
- root helper를 NOPASSWD로 설치하면 그 사용자의 모든 프로세스가 helper를 부를 수 있습니다. docker 그룹과 같은 수준의 신뢰가 필요합니다.
- 보안 검사는 이 버전의 코드에 대한 것입니다. 코드가 바뀌면 이 화면이 경고를 표시합니다.

검증 대상은 이 저장소의 서버(Fastify)·웹(React)·root helper·설치 스크립트·템플릿입니다. Docker Engine 자체, 운영체제, 사용자가 직접 띄운 컨테이너 이미지는 검증 대상이 아닙니다. 실제 sudo 권한이 필요한 경로는 컨테이너 안의 실제 root와 가짜 sudo로 대신 검증했고, 실제 sudo 실행은 BLOCKED로 남겼습니다. 릴리스 v0.2.0은 이 검증 커밋(b7f5d88)과 비교해 실행 코드 범위에서 package.json·package-lock.json의 version 값만 다릅니다(git diff로 확인). 소스 SHA-256 목록은 v0.2.0 파일로 다시 만들었습니다. v0.2.0에서 다시 실행한 것은 단위 테스트·타입 검사·빌드·이 화면·인증·보안 헤더·실행 중 무결성 대조이고, 나머지 검사 결과는 b7f5d88 기준입니다.

## 릴리스 무결성 — v0.4.0

위의 판정과 아래 공통 보안 검사 결과는 검증 커밋 `b7f5d88` 기준입니다. 릴리스 `v0.4.0`(2026-12-26)는 그 기록을 그대로 두고 아래 값을 따로 가집니다.

| 항목 | 값 |
|---|---|
| 기준 검증 커밋 | `b7f5d88` |
| 검증 커밋 이후 바뀐 범위 | 2026-12-25 코드 점검에서 찾은 약점을 고침: 남이 쓴 파일·이미지 라벨·프로젝트·출력을 믿던 곳(목록은 docs/SECURITY_LESSONS.md). HSF 1.3.0의 네 가지 디자인과 새 마스코트를 더함. 저장소에 빠져 있던 HSF 파일 13개를 더해 새로 받은 폴더에서도 빌드된다. |
| 릴리스 소스 SHA-256 (파일 266개 목록 `content/security/RELEASE-SHA256SUMS`의 해시) | `sha256:e687fc6a880359238a6b05b6743be5dbf59837b5473661422f67f1d7a895a7b1` |
| 다시 실행하지 않은 검사 | Firefox, Docker 서비스 중지와 복구, 실제 daemon.json 적용, 레지스트리 로그인, 창이 있는 데스크톱에서 브라우저 열기, 22.04 VM에서의 모든 템플릿, 공통 10개 분야의 외부 스캐너(Semgrep·Gitleaks·Trivy·ZAP·ClamAV 등)는 이번 릴리스에서 실행하지 않았다. |

이 릴리스에서 실행한 검사:

- **자동 검사 (Engine 없음)** — 단위 테스트 445/445, 타입 검사, 프로덕션 빌드, 레퍼런스 ID, 글자 대비 408쌍 통과. npm audit 취약점 0
- **실제 Docker Engine 29.10.2 (클라우드, Ubuntu 24.04)** — e2e:functional 253/254(12-25에 245/246, 12-26에 화면 구역 8/8), e2e:real 47/47(vim 제외), security-check 79/79. 통과하지 못한 항목은 이 환경의 제한이며 이유는 docs/TEST_REPORT.md §19
- **Ubuntu 22.04.5 가상 머신 (실제 sudo, Docker Engine 29.10.2, 2026-12-26)** — 새 설치와 Docker 설치, v0.3.3에서 업데이트, 네 디자인과 웹 터미널 104/104, security-check 79/79, e2e:real 46/46, helper-root-check 36/36, 실제 sudo 작업 10/10, e2e:functional 208/210(화면·템플릿 구역 제외, 남은 2개는 다시 돌려 통과). 자세히: docs/TEST_REPORT.md §21
- **root helper (Ubuntu 22.04 컨테이너 안의 실제 root)** — helper-root-check 36/36 (2026-12-25)
- **브라우저 검사 (가짜 Engine, Chromium)** — 장애 화면 63/63, 배치·대비 78/78, 로그인·편집기 14/14, 1440·420폭 화면 100개 중 문제 0

SHA-256은 파일이 손상·변경되지 않았는지 확인하는 값이며 배포자를 증명하는 서명이 아닙니다.

## 공통 보안 검증 10개 분야

| ID | 검사 | 도구 | 결과 | 일자 |
|---|---|---|---|---|
| 01 | SAST — 정적 코드 분석 | [Semgrep](https://semgrep.dev/docs/) 1.188.0, [ShellCheck](https://www.shellcheck.net/) 0.12.0, [Bandit](https://bandit.readthedocs.io/en/latest/) 1.9.4 | **PASS** | 2026-12-10 |
| 02 | SCA — 의존성 취약점·출처 | [npm audit](https://docs.npmjs.com/cli/v11/commands/npm-audit) npm 11.21.3, [Trivy](https://trivy.dev/) 0.77.0 | **PASS** | 2026-12-10 |
| 03 | Secret — 비밀정보 노출 검사 | [Gitleaks](https://github.com/gitleaks/gitleaks) 8.30.1, [Trivy secret](https://trivy.dev/) 0.77.0 | **PASS** | 2026-12-10 |
| 04 | DAST — 동적 웹 취약점 검사 | [OWASP ZAP](https://www.zaproxy.org/docs/) 2.17.1 | **ACCEPTED RISK** | 2026-12-10 |
| 05 | Malware — 악성코드 검사 | [ClamAV](https://github.com/Cisco-Talos/clamav) 1.5.5 (DB 28206) | **PASS** | 2026-12-10 |
| 06 | Network — 네트워크 트래픽 | [TShark](https://www.wireshark.org/docs/man-pages/tshark.html) 4.6.10 | **PASS** | 2026-12-10 |
| 07 | Behavior — 실행 행위 추적 | [strace](https://man7.org/linux/man-pages/man1/strace.1.html) 5.16 | **PASS** | 2026-12-10 |
| 08 | Integrity — 무결성 | sha256sum GNU coreutils, [npm audit signatures](https://docs.npmjs.com/cli/v11/commands/npm-audit) npm 11.21.3 | **PASS** | 2026-12-10 |
| 09 | Input validation — 입력 검증 | security-check tests/e2e/security-check.ts, Vitest 단위 테스트 | **PASS** | 2026-12-10 |
| 10 | Access control — 인증·권한·세션 | security-check tests/e2e/security-check.ts, helper-root-check tests/e2e/helper-root-check.sh | **ACCEPTED RISK** | 2026-12-10 |

### 01 SAST — PASS

- **검사 대상**: TypeScript 서버·웹·패키지 전체(Semgrep: javascript·typescript·react·nodejsscan·owasp-top-ten·command-injection·secrets·dockerfile·docker-compose 규칙), 셸 스크립트 7개(ShellCheck), 저장소의 Python 파일 2개(Bandit). 정규식은 100 KB 입력으로 실행 시간을 따로 측정했습니다.
- **결과**: Semgrep 9건: 정규식 DoS 경고 8건, 템플릿 컨테이너의 0.0.0.0 바인딩 1건. ShellCheck: 첫 검사 13건(warning 3, info 10) → 최종 10건(info만). Bandit 1건(위와 같은 템플릿의 0.0.0.0).
- **발견한 문제**: ShellCheck warning 3건(SC2337: pipefail 모드에서 grep -q의 종료 코드 경쟁)은 실제 결함이었습니다(SEC-01, 컨테이너 실제 root로 재현). 나머지 ShellCheck info는 의도된 단어 분리·런타임 source 경로·사람용 출력입니다. Semgrep 정규식 8개는 100 KB 입력에서 선형 시간으로 측정돼 오탐이고, 0.0.0.0은 컨테이너 안의 주소라 해당 없음입니다(호스트에는 127.0.0.1로만 게시). 도구가 잡지 못한 문제 2건은 수동 검토와 측정으로 찾았습니다: 작업 로그 마스킹 정규식의 처리 시간 폭증(SEC-03), root helper의 경로 검사 우회(SEC-02).
- **수정과 재검사**: SEC-01·02·03을 수정한 뒤 같은 측정과 실제 root 실행으로 다시 확인했습니다(2905 ms → 9 ms, 경로 우회 거부, 버전 확인 10/10 통과). 최종 커밋에서 다시 실행한 결과는 Semgrep 같은 9건(모두 오탐·해당 없음), ShellCheck warning 0건입니다.
- **검증하지 못한 부분**: Semgrep이 YAML 콘텐츠 파일 10개를 파싱하지 못했습니다. 실행 코드가 아닌 데이터 파일입니다.

### 02 SCA — PASS

- **검사 대상**: package-lock.json의 의존성 전체(운영 112개 포함 223개)와 npm 레지스트리 서명·출처 증명, Trivy 파일시스템 취약점 검사.
- **결과**: 알려진 취약점 0건(critical·high·moderate·low 모두 0). 설치된 패키지 177개 모두 레지스트리 서명이 검증됐고, 65개는 출처 증명(attestation)도 검증됐습니다.
- **발견한 문제**: 없음.
- **수정과 재검사**: 해당 없음.
- **검증하지 못한 부분**: 템플릿이 쓰는 컨테이너 베이스 이미지의 OS 패키지 취약점(trivy image)은 검사하지 않았습니다. 취약점 DB는 매일 바뀌므로 이 결과는 검사 시점 기준입니다.

### 03 Secret — PASS

- **검사 대상**: Git 이력 전체(커밋 17개), 빌드 결과물(dist/web), 작업 트리. 실행 중에는 토큰·비밀번호가 로그·DB·응답에 남는지 함께 확인했습니다.
- **결과**: 이력·빌드 결과물·작업 트리에서 비밀정보 0건. 인증 없는 첫 페이지에 토큰 없음, 작업 기록의 password 인자 삭제, 로그 마스킹 단위 테스트 통과.
- **발견한 문제**: 없음.
- **수정과 재검사**: 해당 없음.
- **검증하지 못한 부분**: 사용자가 만든 프로젝트 파일과 사용자의 Docker 설정(config.json)은 검사 대상이 아닙니다.

### 04 DAST — ACCEPTED RISK

- **검사 대상**: 가짜 Engine에 연결한 격리 DAC 인스턴스에 능동 스캔(GET 경로 42개와 UI가 보내는 POST·PUT 본문 7개를 시드), 실제 Engine에 연결한 격리 인스턴스에는 수동(passive) 스캔. 인증 토큰은 헤더로 넣었습니다.
- **결과**: 첫 능동 스캔(가짜 Engine): High 2건, Medium 2종, Low 2종. 수정 후 최종 능동 스캔: High 1건(SSTI, 의도된 기능), Medium 2종(CSP unsafe-inline, SRI), Low 2종(Private IP, Timestamp). 실제 Engine 수동 스캔 최종: Medium 1종(CSP unsafe-inline), Low 2종. 첫 수동 스캔의 'Application Error Disclosure'는 수정 후 사라졌습니다.
- **발견한 문제**: High 'SQL Injection (SQLite)'(/api/jobs)은 오탐입니다. 쿼리는 매개변수화되어 있고, 숫자가 아닌 값이 500 오류와 드라이버 메시지로 끝났을 뿐입니다(SEC-12로 수정). 재스캔 한 번에서 /api/http-check에 나온 SQL Injection도 오탐입니다(DB를 쓰지 않는 경로, 응답 시간 값이 매번 달라 비교가 흔들림). High 'Server Side Template Injection'은 의도된 기능입니다. --format 연습 화면이 사용자가 쓴 Go 템플릿을 docker CLI로 렌더링하며, 템플릿에서는 명령 실행이나 파일 접근이 불가능하고 결과는 토큰 보유자가 이미 볼 수 있는 컨테이너 목록입니다. Medium 'CSP style-src unsafe-inline'은 받아들인 위험입니다(코드 편집기와 터미널이 실행 중에 스타일을 넣음). 'SRI 속성 없음'은 모든 스크립트가 같은 출처라 해당 없음, 'Private IP·Timestamp 노출'은 컨테이너 IP와 생성 시각을 보여 주는 것이 제품의 목적이라 해당 없음입니다. 실제 Engine 수동 스캔은 없는 폴더의 빌드 컨텍스트 조회가 500으로 끝나는 결함을 찾았습니다(SEC-14).
- **수정과 재검사**: SEC-12·SEC-14를 수정한 뒤 두 스캔을 같은 계획으로 다시 실행했습니다.
- **검증하지 못한 부분**: Docker 작업 실행·sudo·서버 재시작·원격 스크립트 다운로드·Docker Hub 경로와 WebSocket은 실제 자원을 바꾸거나 외부로 나가므로 능동 스캔에서 뺐습니다. 이 경로의 인증·입력 검증은 security-check(73개)와 기능 감사(248개)로 확인했지만 퍼징은 하지 않았습니다. 퍼징이 파일 쓰기 API로 만든 파일 300개는 모두 격리 워크스페이스 안에만 생겼습니다.

### 05 Malware — PASS

- **검사 대상**: 저장소 전체(node_modules·빌드 결과물 포함) 16,103개 파일, 517 MiB. 서명 3,628,211개.
- **결과**: 감염 파일 0개.
- **발견한 문제**: 없음.
- **수정과 재검사**: 해당 없음.
- **검증하지 못한 부분**: 템플릿 컨테이너 이미지와 실행 중 내려받는 스크립트(get.docker.com)는 검사하지 않았습니다. 서명 기반 검사라 알려지지 않은 악성코드는 잡지 못합니다.

### 06 Network — PASS

- **검사 대상**: 실제 Engine에 연결한 격리 인스턴스를 security-check·실제 Engine 실측(e2e:real)·유휴 60초 동안 루프백에서 캡처. 외부 연결은 strace의 connect()로 함께 확인.
- **결과**: HTTP 715건 모두 127.0.0.1↔127.0.0.1. 인증 없이 200을 받은 API 응답 0건. 응답 357건 중 351건에 CSP·nosniff·Referrer-Policy·X-Frame-Options가 있고, 나머지 6건은 WebSocket 업그레이드(101)입니다. 토큰은 Set-Cookie에서 HttpOnly·SameSite=Strict입니다. 외부 연결은 Docker Hub 검색과 설치 스크립트 미리보기를 일부러 눌렀을 때만 생겼고, 시작·유휴·일반 작업 중에는 0건이었습니다.
- **발견한 문제**: 토큰이 URL에 담긴 요청 3건은 첫 로그인 링크입니다. 서버가 곧바로 쿠키를 주고 토큰 없는 주소로 이동시키고, Referrer-Policy가 no-referrer입니다(받아들인 위험으로 기록).
- **수정과 재검사**: 보안 헤더가 없던 문제(SEC-05)를 수정한 뒤 캡처했습니다.
- **검증하지 못한 부분**: 루프백 이외 인터페이스는 캡처하지 않았습니다(외부 연결은 strace로 확인). 원격 노드·다른 호스트에서의 접근은 해당 없음(127.0.0.1 바인딩).

### 07 Behavior — PASS

- **검사 대상**: 같은 실행 동안 DAC 프로세스와 모든 자식 프로세스의 execve·connect·bind·파일 쓰기·삭제·권한 변경을 추적.
- **결과**: 실행한 프로그램은 docker·docker compose·buildx와 상태 확인용 명령(id, which, getent, systemd-detect-virt 등)뿐이고 sudo는 0회. 파일 쓰기는 데이터 폴더·워크스페이스·DOCKER_CONFIG 안에서만 일어났습니다. 리슨 소켓은 127.0.0.1 하나입니다.
- **발견한 문제**: 없음.
- **수정과 재검사**: 해당 없음.
- **검증하지 못한 부분**: 실제 sudo로 실행하는 설치·Engine 설정 작업은 추적하지 않았습니다(BLOCKED).

### 08 Integrity — PASS

- **검사 대상**: 검증한 코드의 파일별 SHA-256 목록(content/security/SHA256SUMS)과 실행 중 코드 대조, 의존성 레지스트리 서명, 설치 스크립트가 내려받는 외부 스크립트.
- **결과**: 이 화면이 열릴 때마다 실행 중인 코드의 SHA-256을 기록과 대조합니다. 의존성 177개 서명 검증. nvm 설치 스크립트는 이제 SHA-256이 맞을 때만 실행됩니다(변조본 거부 확인).
- **발견한 문제**: 설치 스크립트가 nvm 설치 스크립트를 태그로만 고정해 내려받아 바로 실행했습니다(SEC-13).
- **수정과 재검사**: SEC-13: 내용 해시로 고정. 정상본은 통과, 한 바이트를 바꾼 사본은 거부됨을 확인.
- **검증하지 못한 부분**: 서명된 릴리스·태그는 아직 없습니다(공개 단계에서 진행, DEFERRED). 빌드 결과물(dist/web)은 해시 목록에 없습니다(소스에서 다시 빌드). get.docker.com 편의 스크립트는 매번 바뀌므로 해시 고정 대신 내용을 화면에 보여 주고 --dry-run만 실행합니다.

### 09 Input validation — PASS

- **검사 대상**: 경로 순회·심볼릭 링크·인코딩된 경로, 볼륨의 호스트 경로, CLI 옵션 주입, 템플릿 경로, 네트워크 테스트 대상, 작업 ID, 내부 HTTP 확인의 대상, 읽기 전용 Engine 프록시, 요청 크기, 오류 메시지, 정규식 처리 시간.
- **결과**: 실제 Engine 인스턴스에서 입력 검사 36/36 통과(수정 전 코드에서는 당시 31개 중 5개 실패, 이후 ZAP 결과로 5개 추가).
- **발견한 문제**: SEC-06(작업 ID), SEC-07(이미지 참조의 옵션 주입), SEC-08(필터 키), SEC-11·SEC-12·SEC-14(잘못된 입력이 500으로 끝남).
- **수정과 재검사**: 모두 400·404로 거부하도록 수정하고 security-check와 ZAP으로 다시 확인했습니다.
- **검증하지 못한 부분**: 파일 저장의 검사-쓰기 사이 경쟁 조건(TOCTOU)은 막지 않고 받아들인 위험으로 기록했습니다.

### 10 Access control — ACCEPTED RISK

- **검사 대상**: 모든 API·WebSocket 경로의 인증, 토큰 변형, Host 검사(DNS rebinding), Origin 검사(CSRF·교차 사이트 WebSocket), 쿠키 속성, 파일 권한, 리슨 주소, 설정으로 바인딩 주소 변경, root 작업의 비밀번호 요구, root helper의 고정 작업·인자 검사(컨테이너 안의 실제 root).
- **결과**: 접근 통제 32/32, 보안 헤더 5/5 통과. root helper 검사 27/27 통과(수정 전 코드에서는 당시 24개 중 11개 실패, 이후 리뷰로 3개 추가).
- **발견한 문제**: SEC-01·SEC-02·SEC-15(root helper), SEC-09(데이터 폴더 권한), SEC-10(토큰 비교).
- **수정과 재검사**: 모두 수정 후 다시 확인했습니다.
- **검증하지 못한 부분**: 정정(2026-12-20): 경로를 정상 표기로만 요청해 로그인 우회(SEC-16)를 놓쳤고, 쿠키가 다른 포트로 전송되는 문제(SEC-17)를 검사하지 않았습니다. 둘 다 v0.3.1에서 고치고 검사를 추가했습니다. 실제 sudo로 helper를 실행하는 경로는 실행하지 않았습니다(BLOCKED). 받아들인 위험: NOPASSWD helper는 root와 같은 권한, 로그인 링크에 토큰, 1년짜리 쿠키와 로그아웃 없음(v0.3.1에서 해결)(토큰 파일을 지우고 재시작하면 새 토큰).

## DAC 특화 검증

| ID | 항목 | 결과 | 방법과 근거 |
|---|---|---|---|
| D01 | Docker 소켓·API 접근 통제 | **PASS** | 인증 없이 API 59개·WebSocket 5개 호출, 읽기 전용 Engine 프록시의 위험 경로(archive·export·images/get·attach) 호출. 모두 401 또는 403·404. 토큰 없이 Docker API에 닿는 경로 없음(실제 Engine). 정정: 주소 표기를 바꾸면 우회할 수 있었습니다(SEC-16, v0.3.1에서 수정). |
| D02 | Action Registry 허용 작업·인자 검증 | **PASS** | 등록되지 않은 ID·프로토타입 ID(constructor, __proto__, toString) 실행, 옵션처럼 보이는 인자. 404·400으로 거부(수정 전 500). 기존 기능 감사 248/248과 함께 확인. |
| D03 | Root Helper 고정 작업·인자 (실제 root, 컨테이너) | **PASS** | helper를 네트워크 없는 컨테이너의 실제 root로 실행해 27개 검사: 비root 거부, 모르는 작업, 서비스 화이트리스트, 버전 목록, daemon.json 경로·링크·상위 경로·소유자·검사한 내용 그대로 설치. 27/27 통과(수정 전 코드는 당시 24개 중 13개 통과). |
| D04 | Root Helper를 실제 sudo로 실행 | **BLOCKED** | 실제 sudo 권한과 되돌릴 수 있는 VM 스냅샷이 필요합니다. 최소 절차는 내부 보고서에 있습니다. 가짜 sudo와 컨테이너 root로 대신 확인. |
| D05 | Compose·Dockerfile Studio 파일 접근 | **PASS** | 상대·절대·인코딩된 상위 경로, 워크스페이스 밖 쓰기, Engine이 아는 Compose 프로젝트 밖 경로. 모두 400. 외부 변경과 충돌하면 409로 덮어쓰지 않음(기능 감사). |
| D06 | 심볼릭 링크·경로 정규화 (이전 수정 재검증) | **PASS** | 워크스페이스 밖을 가리키는 링크로 읽기, 끊긴 링크로 밖에 쓰기, 순환 링크(실제 인스턴스와 단위 테스트). 모두 거부, 밖에 파일이 만들어지지 않음. |
| D07 | 파일 쓰기 경쟁 조건(TOCTOU) | **ACCEPTED RISK** | 경로 검사와 쓰기 사이에 짧은 틈이 있습니다. 이 틈을 이용하려면 프로젝트 폴더에 이미 쓸 수 있어야 하고, 영향은 DAC 실행 사용자 권한 안의 파일로 한정됩니다(인증 우회·권한 상승 아님). 사용자 판단이 필요한 위험으로 남깁니다. |
| D08 | 볼륨 이름·bind mount 범위 (이전 수정 재검증) | **PASS** | 볼륨 탐색·백업·복원에 호스트 경로와 루트 경로를 넣음(실제 Engine). 모두 400. 실제 볼륨만 허용. |
| D09 | 웹 터미널 인증·세션 | **PASS** | 토큰 없이·다른 Origin에서 /ws/exec 연결, 실제 컨테이너 터미널 중 Engine 연결 끊기(DEF-24). 거부. 연결이 끊기면 터미널에 오류가 표시되고 DAC는 계속 동작. 정정: 주소 표기를 바꾸면 우회할 수 있었습니다(SEC-16, v0.3.1에서 수정). |
| D10 | 레지스트리 인증정보 보호 | **PASS** | 로그인 비밀번호 전달 방식, 인증 상태 API 응답, 작업 기록·로그, 로그인 실패 시 프로세스. 비밀번호는 stdin으로만 전달, API는 레지스트리 이름만 반환, 기록에서 삭제·마스킹. 자식이 먼저 끝나도 DAC가 죽지 않음(SEC-04 수정). |
| D11 | 빌드 컨텍스트·비밀 보호 | **ACCEPTED RISK** | 빌드 API의 컨텍스트 경로, 컨텍스트 미리보기. UI는 작업 폴더만 보내지만 API는 토큰 보유자에게 다른 컨텍스트 경로도 허용합니다(토큰 = Docker 권한, 경계 우회 아님). 미리보기의 민감 파일 경고는 아직 없습니다(DEFERRED). 사용자 판단이 필요한 위험으로 남깁니다. v0.3.1에서 프로젝트 폴더 밖의 컨텍스트·Dockerfile을 거부합니다(실제 Engine 확인 전). |
| D12 | Docker Context와 관리 대상 Engine | **PASS** | 격리 인스턴스를 strace로 추적해 DAC가 여는 Engine 소켓과 Docker CLI 설정 위치를 확인. Engine API와 docker CLI가 같은 소켓을 씀(CLI에 DOCKER_HOST로 그 소켓을 지정). 연결한 Engine 소켓은 하나뿐이고, CLI 설정은 지정한 DOCKER_CONFIG만 읽고 씀. |
| D13 | 바인딩 주소 변경·외부 노출 | **PASS** | 설정 API로 host 변경 시도, 리슨 주소 확인. 변경 불가, 127.0.0.1에만 리슨. 운영자가 DAC_HOST 환경 변수로 바꾸는 것은 받아들인 위험으로 기록. |
| D14 | CSP·HTTP 보안 헤더 | **MITIGATED** | 페이지·API·자산·401 응답 헤더, CSP 적용 상태로 전 화면 감사와 실제 Engine 실측. 수정 전 0/5 → 5/5. 스크립트는 self만 허용, style-src 'unsafe-inline'은 남음. |
| D15 | 삭제·정리 범위 통제 | **PASS** | 백업 실패 시 정리(DEF-27), 빌드 캐시 정리 실패 표시(DEF-29), 검사 후 Docker 자원을 검사 전 기준선과 비교. 실패하면 만든 파일만 지우고 실패로 표시. 검사 전후 기존 이미지·볼륨·네트워크 변화 없음. |
| D16 | 이전 감사 DEF 재검증 (13·24·26·27·29·32·33·35) | **PASS** | 코드 검토로 갈음하지 않고 실행으로 확인: DEF-24는 실제 Engine(터미널 중 Engine 연결 끊기), DEF-13·26·27·29·33은 장애를 주입하는 가짜 Engine, DEF-32·35는 가짜 sudo와 컨테이너 root. 8건 모두 실행 검사 통과(단위 테스트 10개, 실제 Engine 1건). |
| D17 | DEF-13·32·35의 실제 환경 검증 | **BLOCKED** | DEF-13은 호스트 dockerd를 멈춰야 하고, DEF-32·35는 실제 sudo가 필요합니다. 최소 절차는 내부 보고서에 있습니다. 위 D16의 대체 환경 검증만 완료. |

## 발견 사항과 보완 이력

| ID | 문제 | 유형 · 심각도 | 위험 | 수정 | 재검사 | 남은 제한 |
|---|---|---|---|---|---|---|
| SEC-01 | root helper가 제공된 Docker 버전을 가끔 거부 | 결함(가용성) · Low | 버전 목록이 길면 설치가 무작위로 실패 | 수정됨 privileged/dac-helper.sh, run.sh | **PASS** ShellCheck SC2337이 가리킨 곳. 컨테이너 실제 root, 5,000줄 목록으로 10회 재현 → 수정 후 10/10 통과 | 실제 sudo 실행은 BLOCKED |
| SEC-02 | root helper의 daemon.json 경로 검사 우회 | 실제 취약점 · Medium | NOPASSWD 설치 시 사용자 프로세스가 root만 읽는 파일을 Engine 설정 위치로 복사시킬 수 있음 | 수정됨 privileged/dac-helper.sh | **PASS** 컨테이너 실제 root에서 상위 경로·링크·정상 경로 | 실제 sudo 실행은 BLOCKED |
| SEC-03 | 작업 로그 마스킹 정규식의 처리 시간 폭증 | 실제 취약점(DoS) · Medium | 긴 빌드 로그 한 줄로 서버가 수 초간 멈춤 | 수정됨 apps/server/lib/jobs.ts | **PASS** 100 KB 입력 2905 ms → 9 ms, 단위 테스트에 시간 예산 |  |
| SEC-04 | 권한 자식 프로세스가 먼저 끝나면 DAC가 종료됨 | 실제 취약점(가용성) · Medium | sudo 거부·잘못된 로그인 입력으로 DAC 전체가 멈춤 | 수정됨 apps/server/lib/exec.ts | **PASS** 실제 인스턴스에 재현 후 수정본에서 계속 동작·오류 메시지 확인 |  |
| SEC-05 | CSP와 HTTP 보안 헤더 없음 | 실제 취약점(심층 방어) · Medium | 화면에 주입된 마크업이 스크립트를 실행하면 Docker(=root) 권한 세션을 쓸 수 있음 | 수정됨 apps/server/main.ts | **MITIGATED** security-check 헤더 5/5, CSP 상태로 전 화면 감사·실제 Engine 실측 | style-src 'unsafe-inline' 유지 |
| SEC-06 | 프로토타입 이름의 작업 ID가 500 | 결함(입력 검증) · Low | 오류 처리 경로 노출 | 수정됨 apps/server/actions.ts | **PASS** security-check, 단위 테스트 |  |
| SEC-07 | 이미지 참조가 CLI 옵션으로 전달됨 | 실제 취약점(옵션 주입) · Low | 토큰 보유자가 조회 명령에 옵션을 끼워 넣을 수 있음 | 수정됨 apps/server/routes/api.ts | **PASS** security-check |  |
| SEC-08 | --format 연습 필터 키 검사 강화 | 강화 · Info | 악용은 확인되지 않음 | 수정됨 apps/server/routes/api.ts | **PASS** security-check |  |
| SEC-09 | 이미 있던 데이터 폴더의 권한을 고치지 않음 | 강화 · Low | 다른 로컬 사용자가 작업 기록·로그를 읽을 수 있음(토큰 파일 자체는 0600) | 수정됨 apps/server/lib/store.ts | **PASS** security-check 파일 권한 |  |
| SEC-10 | 토큰 비교가 상수 시간이 아님 | 강화 · Low | 이론적 시간 측정 공격 | 수정됨 apps/server/main.ts | **PASS** security-check 토큰 변형 7종 | 응답 시간 차이 자체는 측정하지 않음 |
| SEC-11 | 로컬 HTTP 확인 거부가 500 | 결함(입력 검증) · Info | 없음(거부는 되고 있었음) | 수정됨 apps/server/lib/verify.ts | **PASS** security-check, TShark |  |
| SEC-12 | 작업 기록 limit에 숫자가 아닌 값이 500 | 결함(입력 검증) · ZAP의 SQL 주입 경고는 오탐 · Low | DB 드라이버 오류 메시지 노출. 쿼리는 매개변수화되어 있어 주입은 불가 | 수정됨 apps/server/routes/api.ts | **PASS** ZAP 재스캔, security-check |  |
| SEC-13 | nvm 설치 스크립트를 태그로만 고정해 실행 | 공급망 강화 · Low | 태그가 옮겨지거나 다운로드가 변조되면 그대로 실행 | 수정됨 install.sh | **PASS** 정상본 통과·변조본 거부 | nvm이 내려받는 Node.js는 nvm의 검증에 따름 |
| SEC-14 | 파일시스템 오류(없는 폴더 등)가 500 | 결함(입력 검증) · Low | 없음(오류 상태 코드만 틀림) | 수정됨 apps/server/main.ts | **PASS** security-check, ZAP 수동 재스캔 |  |
| SEC-15 | root helper daemon.json 적용의 검사-사용 경쟁 조건 | 실제 취약점(심층 방어) · Low | 검사 뒤 같은 경로를 다른 파일로 바꿔치기할 틈. 기본 Ubuntu 커널 설정(protected_symlinks·hardlinks)이 링크 방식은 막음 | 수정됨 privileged/dac-helper.sh | **PASS** 컨테이너 실제 root: 링크·root 소유 파일·호출자 정보 없음 거부, 검사한 내용 그대로 설치 | 경쟁 자체를 결정적으로 재현하는 검사는 없음. 커밋 후 자동 보안 리뷰로 발견 |
| SEC-16 | 주소 표기를 바꾸면 로그인 검사를 우회 (v0.2.0~v0.3.0) | 실제 취약점(인증 우회) · Critical | DAC 포트에 접속할 수 있는 프로그램이나 다른 로컬 사용자가 토큰 없이 API와 WebSocket(웹 터미널 포함)을 사용. Docker 권한, 즉 호스트 root와 같은 권한 | 수정됨 apps/server/main.ts (v0.3.1) | **PASS** v0.2.0·v0.2.1·v0.3.0에서 재현. 등록된 API 60개·WebSocket 5개를 여러 표기로 토큰 없이 요청: v0.3.0은 2,748건 중 662건 열림 → v0.3.1은 2,796건 중 0건. 단위 테스트와 security-check에 검사 추가(가짜 Engine) | 실제 Engine 환경에서는 검증하지 않음. 이전 버전은 설정으로 막을 수 없어 업데이트가 필요 |
| SEC-17 | 로그인 쿠키가 같은 127.0.0.1의 다른 포트로 접속 토큰을 전송 (v0.2.0~v0.3.0) | 실제 취약점(비밀 유출) · High | 실습 컨테이너의 웹 화면을 같은 브라우저로 열면 그 컨테이너가 DAC 토큰을 받음 | 수정됨 apps/server/lib/session.ts, apps/web/src/lib/session.ts (v0.3.1) | **PASS** Chromium·Firefox에서 재현 → 쿠키를 없애고 포트별로 분리되는 세션 키로 바꾼 뒤 다른 포트가 아무 자격 증명도 받지 않음(tests/e2e/session-check.ts, 가짜 Engine) | 접속 주소 안의 토큰은 남음. DAC를 끈 뒤 같은 포트를 다른 프로그램이 쓰면 브라우저가 같은 사이트로 봄. 실제 Engine 환경에서는 검증하지 않음 |
| SEC-18 | 브라우저를 열 때 접속 토큰이 프로세스 목록에 보임 (v0.2.0~v0.3.1) | 실제 취약점(비밀 유출) · High | 데스크톱에서 run.sh로 켜면 같은 컴퓨터의 다른 사용자가 ps로 토큰을 읽을 수 있음. 토큰은 Docker 권한, 즉 호스트 root와 같은 권한 | 수정됨 apps/server/main.ts (v0.3.2) | **PASS** 실제 서버를 켜고 프로세스 목록에서 재현 → 수정 후 보이지 않고, 임시 파일의 코드는 한 번만 통함. 단위 테스트 추가 | 실제 데스크톱 브라우저와 snap 브라우저에서는 검증하지 않음. 업데이트 뒤 토큰을 직접 바꿔야 함 |
| SEC-19 | 이미지 라벨에 적힌 원격 Compose 파일을 실행할 수 있음 (v0.2.0~v0.3.1) | 실제 취약점(입력 검증) · Medium | 라벨을 만든 사람이 정한 원격 Compose 파일이 사용자의 up으로 실행될 수 있음 | 수정됨 apps/server/actions.ts (v0.3.2) | **PASS** 실제 Docker Compose로 원격 파일을 받아들이는 것을 확인 → 수정 후 400. 단위 테스트 추가 | 실제 Engine에서는 검증하지 않음 |
| SEC-20 | 라벨·네트워크 별칭이 정규식으로 쓰임 (v0.2.0~v0.3.1) | 실제 취약점(서비스 거부) · Medium | 특수한 라벨이 있는 컨테이너가 있으면 구성도가 깨지거나 서버가 멈춤 | 수정됨 apps/server/lib/topology.ts (v0.3.2) | **PASS** 수정 전 오류와 수십 초 멈춤을 재현 → 수정 후 정상. 단위 테스트 추가 | 실제 Engine에서는 검증하지 않음 |
| SEC-21 | 작업 기록에 비밀 값의 일부가 남음 (v0.2.0~v0.3.1) | 실제 취약점(비밀 유출) · Low | 값에 공백·쉼표·따옴표가 있거나 이름이 *_PWD, *_PASSPHRASE이면 작업 기록에 남음 | 수정됨 apps/server/lib/jobs.ts (v0.3.2) | **PASS** 단위 테스트에서 수정 전 실패, 수정 후 통과 | 이미 저장된 기록은 바뀌지 않음 |
| SEC-22 | 복사용 명령에 라벨 값이 따옴표 없이 들어감 (v0.2.0~v0.3.1) | 실제 취약점(입력 검증) · Low | 라벨에 셸 문법을 넣으면 복사해 붙여 넣은 명령에서 함께 실행됨 | 수정됨 apps/web/src/pages/Compose.tsx, apps/web/src/components/Topology.tsx (v0.3.2) | **PASS** 단위 테스트 추가 | 브라우저 화면에서는 검증하지 않음 |
| SEC-23 | 학습 화면의 lang 값으로 다른 .md 파일을 읽을 수 있음 (v0.2.0~v0.3.1) | 실제 취약점(경로 조작) · Low | 로그인한 사람이 .md 파일만 읽을 수 있음 | 수정됨 apps/server/lib/content.ts (v0.3.2) | **PASS** 단위 테스트에서 수정 전 실패, 수정 후 통과 |  |
| SEC-24 | 출력이 아주 많으면 DAC가 메모리를 계속 쓰거나 멈춤 (v0.2.0~v0.3.2) | 실제 취약점(서비스 거부) · Medium | 출력이 끝없이 나오는 컨테이너나 명령을 DAC에서 실행하거나 볼 때 DAC가 멈출 수 있음. 컨테이너와 Engine은 영향 없음 | 수정됨 packages/actions/clip.ts, apps/server/lib/exec.ts, apps/server/lib/jobs.ts, apps/server/adapters/docker.ts, apps/server/routes/ws.ts (v0.3.3) | **PASS** 실제 Engine에서 재현 → 수정 후 같은 방법으로 메모리가 한도 안에 머물고 출력의 끝과 종료 코드가 남음. 단위 테스트 추가 | 작업 기록의 개수에는 한도가 없음. Ubuntu 22.04 VM에서는 검증하지 않음 |
| SEC-25 | 나뉘어 도착한 비밀 값의 뒷부분이 작업 기록에 남음 (v0.2.0~v0.3.2) | 실제 취약점(비밀 유출) · Low | 명령이 비밀 값을 출력하고 그 출력이 값 중간에서 나뉘면 뒷부분이 가려지지 않음 | 수정됨 apps/server/lib/jobs.ts, apps/server/lib/mask.ts (v0.3.3) | **PASS** 단위 테스트에서 수정 전 실패, 수정 후 통과 | 이미 저장된 기록은 바뀌지 않음. 출력이 값 중간에서 오래 멈추거나 값 하나가 1초 넘게 걸려 나오면 나뉜 것으로 봄 |
| ZAP-SSTI | ZAP High: Server Side Template Injection | 오탐(의도된 기능) · Info | --format 연습은 Go 템플릿을 docker CLI로 렌더링하는 기능. 명령 실행·파일 접근 불가 | 수정 불필요  | **N/A**  |  |
| ZAP-SQLi2 | ZAP High: SQL Injection (/api/http-check) | 오탐 · Info | 이 경로는 DB를 쓰지 않음. 응답 시간 값이 매번 달라 비교가 흔들림 | 수정 불필요  | **N/A**  |  |
| SAST-RE | Semgrep 정규식 DoS 경고 8건 | 오탐 · Info | 100 KB 입력에서 선형 시간으로 측정 | 수정 불필요  | **N/A** 단위 테스트에 시간 예산 |  |

## 남은 위험과 검증하지 못한 항목

| 상태 | 항목 | 이유 |
|---|---|---|
| **NOT TESTED** | Ubuntu 22.04 VM의 수동 검증: Docker 중지·복구, daemon.json 적용 | 설치, 업데이트, 자동 검사는 v0.4.0에서 Ubuntu 22.04 VM으로 확인했습니다(docs/TEST_REPORT.md §21). 이 두 가지는 실행하지 않았습니다(docs/verification/V031_INTEGRATION_PLAN.md, docs/TO_VERIFY.md) |
| **BLOCKED** | root helper를 실제 sudo로 실행하는 경로(Engine 설정·서비스·DEF-32·DEF-35) | 설치·제거·권한 정리는 v0.4.0에서 실제 sudo로 확인(docs/TEST_REPORT.md §21). 나머지는 컨테이너 root와 가짜 sudo로 대신 검증 |
| **BLOCKED** | 실제 dockerd 중지·재시작 중 동작(DEF-13) | 호스트 Docker 서비스를 멈춰야 함. 가짜 Engine으로 소켓 사라짐·권한 거부를 대신 검증 |
| **ACCEPTED RISK** | NOPASSWD helper는 root와 같은 권한 | 선택 설치입니다(setup-helper.sh를 sudo로 직접 실행해야 켜짐). 켜면 그 사용자로 실행되는 어떤 프로세스든 비밀번호 없이 helper의 고정 작업(Docker 설치·제거, Docker 데이터 삭제, daemon.json 적용, docker 그룹 추가 등)을 root로 실행할 수 있어 결국 root가 될 수 있습니다. 이미 docker 그룹에 속한 사용자라면 더 잃는 권한은 없지만, 비밀번호 확인이라는 장벽은 사라집니다. 고정 작업·인자 검사를 강화했습니다(SEC-01·02·15). 사용자 판단 필요: 여러 사람이 쓰거나 신뢰하지 않는 프로그램을 실행하는 호스트에서는 설치하지 마세요. |
| **ACCEPTED RISK** | 비밀번호 방식에서 사용자 소유 helper 파일을 root로 실행 | 그 파일을 바꿀 수 있는 프로세스는 이미 그 사용자 권한. 고정 설치(setup-helper)는 root 소유 사본 사용 |
| **ACCEPTED RISK** | CSP style-src 'unsafe-inline' | 코드 편집기·터미널이 실행 중 스타일을 넣음. 스크립트는 self만 허용 |
| **ACCEPTED RISK** | 접속 주소의 토큰 | 로컬 전용. v0.3.1에서 쿠키를 없애고 로그아웃과 30일 만료를 추가함. 접속 주소 자체는 Docker 전체 권한이므로 공유하지 않아야 함. DAC 포트를 다른 프로그램이 쓰지 않아야 함 |
| **ACCEPTED RISK** | 파일 저장의 검사-쓰기 경쟁 조건 | 악용 조건: 웹 토큰을 가진 사용자가 파일을 열거나 저장하는 바로 그 순간, 프로젝트 폴더에 쓸 수 있는 다른 프로세스(같은 사용자의 프로세스나 그 폴더를 쓰기 가능하게 마운트한 컨테이너)가 경로 검사와 실제 쓰기 사이의 짧은 틈에 그 경로를 폴더 밖으로 바꿔야 합니다. 영향: DAC 실행 사용자가 원래 쓸 수 있는 폴더 밖 파일 하나에 사용자가 저장하던 내용이 쓰이거나, 읽을 수 있는 파일 내용이 토큰 보유자의 화면에만 표시됩니다. 인증 우회나 root 권한 상승은 아닙니다. 그 폴더에 쓸 수 있는 쪽은 이미 compose.yaml·Dockerfile을 바꿀 수 있습니다. 완화: 신뢰하지 않는 컨테이너에 프로젝트 폴더를 쓰기 가능하게 마운트하지 않습니다. 사용자 판단 필요. |
| **MITIGATED** | 빌드 API가 프로젝트 밖 컨텍스트를 허용 | v0.3.1에서 프로젝트 폴더 밖의 컨텍스트·Dockerfile을 거부함. 가짜 Engine과 단위 테스트로만 확인 |
| **DEFERRED** | 빌드 컨텍스트 미리보기의 민감 파일 경고 | 새 기능이라 이번 단계에서 만들지 않음 |
| **ACCEPTED RISK** | DAC_HOST로 127.0.0.1 밖에 노출 | 운영자 환경 변수로만 가능, 웹·API로는 바꿀 수 없음. 평문 HTTP라 권장하지 않음 |
| **ACCEPTED RISK** | java-tomcat 템플릿이 root로 실행(Trivy HIGH 설정 경고) | 학습용 템플릿, 포트는 127.0.0.1에만 게시 |
| **NOT TESTED** | 템플릿 베이스 이미지의 OS 패키지 취약점 | trivy image를 실행하지 않음 |
| **NOT TESTED** | 작업 실행·sudo·WebSocket 경로의 DAST 퍼징 | 실제 자원을 바꾸므로 능동 스캔에서 제외. 인증·입력 검증은 다른 검사로 확인 |
| **DEFERRED** | 릴리스·태그 서명 없음 | 이 저장소에는 신뢰할 수 있는 서명 체계(GPG·SSH 서명 키, Sigstore)가 없어 태그와 릴리스 파일에 서명하지 않았습니다. 릴리스 파일의 SHA-256은 내려받은 파일이 깨지거나 바뀌지 않았는지만 확인하며, 누가 배포했는지는 증명하지 않습니다. |
| **NOT TESTED** | Chromium 이외 브라우저, Ubuntu 22.04 이외 OS | 검증 환경 한 가지에서만 실행. v0.3.1의 로그인과 편집기는 Firefox에서도 가짜 Engine으로 확인 |

## 상태의 뜻

| 상태 | 의미 |
|---|---|
| PASS | 검사를 실행했고 남은 문제가 없음 |
| FAIL | 검사에서 문제를 찾았고 아직 고치지 않음 |
| RETEST REQUIRED | 고쳤지만 다시 검사하지 않음 |
| MITIGATED | 위험을 줄였지만 일부가 남음 |
| ACCEPTED RISK | 알려진 위험을 이유와 함께 받아들임. PASS가 아님 |
| BLOCKED | 환경·권한이 없어 실행하지 못함 |
| NOT TESTED | 검사하지 않음 |
| DEFERRED | 다음 단계로 미룸 |
| N/A | 이 제품에 해당하지 않음 |

## 직접 다시 검증하기

```bash
npm test
bash tests/e2e/helper-root-check.sh
node tests/e2e/security-check.ts --base http://127.0.0.1:<port> --data <DATA_DIR> --ws <WORKSPACE> --out security-check.json
SEC_TOOLS=<dir> SEC_VENV=<venv> scripts/security-scan.sh
sha256sum -c --quiet content/security/SHA256SUMS
git diff b7f5d88 v0.2.0 -- apps packages privileged templates content scripts run.sh install.sh package.json package-lock.json tsconfig.json ":!content/security"
```

관련 문서: `docs/SECURITY_AND_TRUST.md`, `docs/SECURITY_ASSURANCE_REPORT.md`, `docs/TEST_REPORT.md`
