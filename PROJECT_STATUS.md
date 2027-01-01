# PROJECT_STATUS

2027-01-02 · v0.6.0 · [v0.5.0 대비 변화](CHANGELOG.md) · [실측](docs/TEST_REPORT.md) · [설치와 복구](docs/STUDENT_INSTALL_KO.md)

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
| — | v0.3.1~v0.5.0 Ubuntu 22.04 VM 통합 검증 | 이전판별 범위와 미실시는 [검증표](docs/TO_VERIFY.md)에 기록 |
| 07-A+ | v0.6.0 실전 수업과 외부 변경 관찰 | [실행 결과](docs/TEST_REPORT.md) · [진행표](docs/CLASS_REHEARSAL.md) |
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

정규 과정 17단원, 비교 실습 76개 명령 묶음, 학습 모듈 39개와 Easy Center 20단계를 유지합니다. 단원에서 저장된 실습 기록을 읽고 Compose Studio에서 현재 Engine의 두 수업 프로젝트를 실측합니다. 명령 복사만으로 실행되거나 진도가 바뀌지 않습니다. 3분 진단은 학생이 설명하는 시간을 재며 답안을 저장하지 않습니다.

## 실전 수업 검증

01~17단원을 실제 Docker에서 두 차례 실행해 각각 281건을 통과했습니다. 각 단원 후 원래 자원 목록과 대조했고 34회 모두 일치했습니다. 저장 기록 재채점도 281건입니다. 11단원의 8개 시점과 3계층의 5개 시점은 실제 브라우저에서 CLI와 대조했습니다. [수업 화면과 명령](docs/COURSE.md#실시간-시연) · [설치·업데이트·복구](docs/STUDENT_INSTALL_KO.md)

## 확인한 환경

Ubuntu 22.04.5 amd64, Docker 29.1.3, Compose 2.40.3, Buildx 0.30.1, overlayfs, cgroup v2, Node 26.15.1입니다. 설치에 필요한 Node 최저 버전은 22.18입니다. 실제 실습은 한 번에 한 프로젝트군만 전용 Engine에서 실행합니다. [시험 보고서](docs/TEST_REPORT.md)에서 저장 기록·실제 명령·가짜 Engine을 구분합니다.

## 남은 확인

실제 학생의 수료와 학습 효과는 측정하지 않았습니다. 관리자 설치와 서비스 제어는 이번 변경 검증 범위에서 실행하지 않았습니다. 영어 인터페이스에서도 정규 과정 본문과 일부 관리 화면은 한국어입니다. [다음 확인](NEXT.md)과 [남은 항목](docs/TO_VERIFY.md)을 따릅니다. 이전 버전별 상태는 [개발 기록](docs/DEVELOPMENT_LOG.md)에 있습니다.
