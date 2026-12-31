# PROJECT_STATUS

갱신: 2026-12-31 · 버전 0.5.0 · 브랜치 `master` · 태그 `v0.5.0` (v0.3.0 이하는 로그인 우회가 있어 사용하지 않음)

## 개발 진행도

| STEP | 단계 | 상태 |
|---|---|---|
| 01 | Core Product Development | Completed |
| 02 | Development Environment | Completed |
| 03 | Enterprise UI/UX Redesign | Completed |
| 04 | Deep Functional Audit & Remediation | Completed — limitations documented |
| 05 | Security Assurance & Trust Center | Completed — limitations documented |
| 06 | Stable Baseline Release (v0.2.0) | Completed (v0.2.0) — limitations documented |
| 07-A | Technical Accuracy & Visualization Assurance (v0.2.1) | Completed (v0.2.1) — 미검증 항목은 `docs/TEST_REPORT.md` §11·§12 |
| 07-A+ | Security & Stability Update (v0.3.1) | Released — 실제 Engine 검증 전 |
| 07-A+ | Security Update (v0.3.2) | Released |
| 07-A+ | Security & Stability Update (v0.3.3) | Released — 클라우드의 실제 Engine에서 자동 검사 |
| 07-A+ | 보안 점검, HSF 1.3.0 디자인, 새 마스코트 (v0.4.0) | Released — 클라우드의 실제 Engine과 Chromium에서 자동 검사 |
| 07-A+ | 수업 리허설에서 찾은 문제 수정 (v0.4.1) | Released — Ubuntu 22.04의 실제 Engine과 실제 sudo로 검사 |
| 07-A+ | 정규 과정 17개 단원 (v0.5.0) | Released — 단원의 명령 281개를 Ubuntu 22.04의 실제 Engine에서 실측 |
| — | v0.3.1~v0.5.0 Ubuntu 22.04 VM 통합 검증 | **Next** — `NEXT.md`, `docs/TO_VERIFY.md` |
| 07-B | Real Classroom Validation | Planned |
| 08 | Targeted Educational Enhancement | Planned |
| 09 | Final Educational & Functional Regression | Planned |
| 10 | Educational Product Release | Planned |

**v0.5.0 정규 과정 (2026-12-31, [Release](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.5.0)).** 처음부터 끝까지 이어지는 17개 단원을 넣었습니다. 화면의 결과는 모두 실제 Docker에서 잰 것입니다. Easy Center는 작업 완료와 학습 목표를 나눠 확인합니다. 관리 기능은 바뀌지 않았습니다. [만든 과정](docs/COURSE.md) · [개발 기록](docs/DEVELOPMENT_LOG.md) · [`docs/TEST_REPORT.md` §23](docs/TEST_REPORT.md)

**v0.4.1 수업 리허설에서 찾은 문제 수정 (2026-12-30, [Release](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.4.1)).** 정상 종료한 컨테이너를 실패로 알리던 것, 회수 가능 용량, 확인 단추의 이름, 도커 중지와 `daemon.json` 적용 등을 고쳤습니다. 새 기능은 없습니다. [리허설](docs/CLASS_REHEARSAL.md) · [개발 기록](docs/DEVELOPMENT_LOG.md) · [`docs/TEST_REPORT.md` §22](docs/TEST_REPORT.md)

**v0.4.0 보안 점검, 새 디자인, 새 마스코트 (2026-12-26, [Release](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.4.0)).** 남이 쓴 파일·라벨·출력을 믿던 곳을 고치고, 공통 디자인을 HSF 1.3.0의 네 가지로 바꿨습니다. 마스코트는 홈페이지와 같은 고양이입니다. [약점 기록](docs/SECURITY_LESSONS.md) · [개발 기록](docs/DEVELOPMENT_LOG.md) · [로드맵](docs/ROADMAP.md) · [`docs/TEST_REPORT.md` §19·§20](docs/TEST_REPORT.md).

**v0.3.3 보안·안정화 릴리스 (2026-12-23, [Release](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.3.3)).** 출력이 아주 많을 때 DAC가 메모리를 계속 쓰거나 멈출 수 있던 문제 등을 고쳤습니다. v0.3.1 이후의 변경을 실제 Docker Engine(클라우드, Ubuntu 24.04)에서 처음 실행했습니다: `e2e:functional` 253/254, `e2e:real` 44/45. Ubuntu 22.04 VM과 실제 sudo는 남아 있습니다 — [`docs/TEST_REPORT.md` §18](docs/TEST_REPORT.md), 직접 확인할 항목: [`docs/TO_VERIFY.md`](docs/TO_VERIFY.md).

**v0.3.2 보안 릴리스 (2026-12-23, [Release](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.3.2)).** 접속 토큰이 프로세스 목록에 보이던 문제 등 6건을 고쳤습니다. **실제 Engine과 브라우저에서는 검증하지 않았습니다** — [`docs/TEST_REPORT.md` §17](docs/TEST_REPORT.md), 직접 확인할 항목: [`docs/TO_VERIFY.md`](docs/TO_VERIFY.md).

**v0.3.1 보안·안정화 릴리스 (2026-12-20, [Release](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.3.1)).** 로그인 우회(v0.2.0~v0.3.0)와 쿠키를 통한 토큰 유출을 고쳤고, 상태 정확성·취소 구분·템플릿 복사본·helper 무결성·토폴로지를 개선했습니다. **실제 Engine에서는 검증하지 않았습니다** — [`docs/TEST_REPORT.md` §13~§16](docs/TEST_REPORT.md). 다음: 실습 VM에서 [통합 검증 계획](docs/verification/V031_INTEGRATION_PLAN.md) 실행([`NEXT.md`](NEXT.md)). [위험 검토](docs/verification/RISK_REVIEW_V031.md)(8건 수용 미확정).

**v0.3.0 디자인 통합 정식 릴리스.** [검증 기록](docs/verification/DOCK_DESIGN.md) · [실제 화면](README.md#화면-둘러보기) · [설치 및 업데이트](docs/STUDENT_INSTALL_KO.md).

**v0.2.1 (2026-12-10, [Release](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.2.1))**: STEP 07-A 교육 그림·애니메이션 정확성 수정(오류 16종 + 표현 보완 4건)과 보안 검증 화면의 릴리스 무결성 표시. 공통 보안 검사 기록은 검증 커밋 `b7f5d88` 기준 그대로 두고, v0.2.1의 변경 범위 검사와 파일 SHA-256 목록을 따로 기록했습니다(`docs/SECURITY_ASSURANCE_REPORT.md` §8.3, `docs/TEST_REPORT.md` §12).

**v0.2.0 (2026-12-10, [Release](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.2.0), 태그 커밋 `af3c2ca`)**: 보안 검증 커밋 `b7f5d88`과 실행 코드 범위의 차이는 version 값뿐입니다. 릴리스 트리에서 단위 테스트 35/35, 타입 검사, 빌드, 레퍼런스 ID, 실제 Engine에 연결된 주요 화면 18개(콘솔 오류·CSP 위반 0), 인증·보안 헤더, 실행 중 무결성(파일 222개 일치)을 다시 확인했습니다. 나머지 검사 결과는 각 단계의 커밋 기준입니다(`docs/TEST_REPORT.md` §10).

## 현재 단계

**실제 Docker Engine 실측 단계.** Docker 29.10.1이 설치되어 핵심 운영·외부 자원 발견·Compose 토폴로지·Studio 파일 충돌·웹 터미널 PTY를 실제 Engine에서 검증했습니다 (`npm run e2e:real` 49/49, 상세: `docs/TEST_REPORT.md` §4).
제품 원칙(실제 상태 = CLI = GUI = 시각화)은 `CLAUDE.md` 맨 위에 있습니다.
UI/UX 고도화(기능 추가 없음) 완료: 변경 전후 캡처, 개선 노트, 검증 결과는 `docs/ui/README.md`에 있습니다 (전 화면 감사 248 화면 문제 0, e2e:real 49/49).
**기능 실증 감사 완료 (2026-12-10)**: 기능 102개 중 83개를 실제 Engine에서 L4 이상으로 확인했습니다(PASS 52, FIXED 31). 결함 36건을 수정했고, `e2e:functional` 248/248입니다. root helper 작업은 BLOCKED입니다. 상세: `docs/verification/`.
**보안 검증 완료 (2026-12-10)**: 10개 분야(SAST·SCA·Secret·DAST·Malware·Network·Behavior·Integrity·Input·Access)를 실행했습니다(PASS 8, ACCEPTED RISK 2). 문제 15건을 수정하고 다시 검사했습니다(security-check 73/73, helper 실제 root 27/27, e2e:real 49/49). 미해결 중대 위험은 확인되지 않았지만, root helper의 실제 sudo 실행은 BLOCKED라 정식 배포 판정은 하지 않았습니다. 화면: 기타 → 보안 검증. 문서: `docs/SECURITY_AND_TRUST.md`, `docs/SECURITY_ASSURANCE_REPORT.md`.

| 단계 | 구현 | 화면 검증 (가짜 Engine) | 실제 Docker 실측 |
|---|---|---|---|
| M0 기반 | ✅ | ✅ | — (Docker 불필요) |
| M1 설치 센터 | ✅ | ✅ 확인 창·CLI 미리보기까지 E2E | ⏳ Docker가 DAC 밖에서 설치됨 → 깨끗한 VM에서 재실측 필요 |
| M2 핵심 운영 | ✅ | ✅ | ✅ 컨테이너·이미지·네트워크·볼륨·로그·stats·터미널(vi/vim) |
| M3 Dockerfile·Build·Registry | ✅ | ✅ | ✅ 빌드·Build Checks·재빌드·취소, 로컬·인증 레지스트리 · Docker Hub push ⏳(계정) |
| M4 Compose·Templates | ✅ | ✅ | ✅ config = CLI, 배포·재배포·데이터 유지, 템플릿 15종 |
| M5 교육 | ✅ | ✅ | ✅ Easy 20단계 verify, 학습 39개 열기 |
| M6 Engine·Monitoring | ✅ | ✅ | ◐ 모니터링·이벤트·보안표·Context·정리 ✅ · daemon.json 적용·서비스 ⏳(sudo) |
| M7 문서·감사 | ✅ | ✅ 전 화면 감사 | — |

## 환경

| 항목 | 값 |
|---|---|
| OS | Ubuntu 22.04.5 LTS (jammy), kernel 6.8, VMware, amd64, 4 vCPU, 7.7 GB |
| Node.js | 26.x (TS 직접 실행) |
| Docker | Engine 29.10.1 (API 1.57), Compose 5.8.1, Buildx 0.39.1 — DAC 밖에서 설치됨 |
| 테스트 브라우저 | Playwright Chromium (`~/.cache/ms-playwright`) |

## 차단 요소

1. 깨끗한 Ubuntu → DAC 설치 센터로 Docker 설치 실측은 스냅샷 복원과 sudo가 필요 (USER_ACTIONS #1·#2·#6).
2. Playwright MCP 플러그인은 `/opt/google/chrome`을 요구 → 프로젝트 로컬 Chromium 스크립트로 대체 중 (USER_ACTIONS #7, 선택).

## 미완료 / 알려진 한계

- 실제 환경 미검증 항목: `docs/TEST_REPORT.md` §4.4.
- 통신 근거는 환경 변수·명령·bind mount 파일만 읽음 (이미지 안의 설정 파일은 읽지 않음 → TCP 확인으로 직접 검증).
- 영어(en) 모드: 메뉴, 상단 상태, 화면 제목·설명, 공용 컴포넌트, 확인 창, 대시보드, 주요 목록은 번역됨. 설치·Engine·Compose·Dockerfile·터미널 본문과 학습 콘텐츠는 한국어.
- CSP는 2026-12-10에 추가했습니다. `style-src 'unsafe-inline'`은 CodeMirror·xterm.js 때문에 남겼습니다(받아들인 위험).
- 보안 검증의 미검증 항목: root helper 실제 sudo, 실제 dockerd 중지, 템플릿 이미지 취약점 (`docs/SECURITY_AND_TRUST.md`).
- Compose Watch는 설명과 명령 안내만 (DAC가 watch 프로세스를 띄우지 않음).
- Docker Scout, SSH 원격 Context, Rootless 설치는 소개만.
- 방화벽 규칙 변경 기능 없음 (요구사항상 읽기 전용).

## 다음 작업

0. **v0.3.1~v0.5.0 통합 검증**: 별도 Ubuntu 22.04 실습 VM에서 `NEXT.md` 순서대로 실행하고 `docs/TEST_REPORT.md` §24에 기록합니다.
1. 깨끗한 VM 스냅샷 + sudo: 설치 센터 → Docker 설치 → docker 그룹 → `sg docker`, 서비스 관리, daemon.json 적용·복원, 제거. root 관련 수정(DEF-13, 32, 35, SEC-01, 02, 15)도 이때 실측합니다. 절차: `docs/SECURITY_ASSURANCE_REPORT.md` §8.1.
2. `docs/verification/REMEDIATION_REPORT.md`의 남은 제한(터미널에서 바꾼 원격 Context 표시, 파일 쓰기 TOCTOU, Engine 상태 시간 초과)을 검토합니다. 파일 쓰기 TOCTOU·빌드 컨텍스트·NOPASSWD helper는 사용자 판단이 필요한 위험으로 기록했습니다(`docs/SECURITY_ASSURANCE_REPORT.md` §8.2).
3. 릴리스 서명: 신뢰할 수 있는 서명 키 체계가 생기면 태그와 릴리스 파일에 서명합니다. v0.2.0·v0.2.1은 서명하지 않았습니다.
4. STEP 07-B: 실제 강의에서 `docs/CLASSROOM_FEEDBACK.md`의 검토 대상을 확인하고 요구를 기록합니다.
