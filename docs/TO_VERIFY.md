# 직접 확인할 항목 — v0.3.3

작성 2026-12-23. 확인 예정: 2027년 2~3월, 한 번에.

v0.3.3의 자동 검사는 클라우드의 실제 Docker Engine(Ubuntu 24.04)에서 실행했습니다([TEST_REPORT §18](TEST_REPORT.md)). 아래에서 **NOT RUN**은 수업에서 쓰는 환경에서 실행하지 않았다는 뜻이고, 결과를 적기 전에는 통과로 보지 않습니다.

## 준비

- 운영 자원이 없는 Ubuntu 22.04 **데스크톱** VM. 스냅샷을 먼저 찍습니다.
- Docker Engine·Compose와 릴리스 파일 준비: [NEXT.md](../NEXT.md) §2

## v0.3.3에서 바뀐 것

| # | 할 일 | 나와야 하는 것 | 관련 수정 | 결과 |
|---|---|---|---|---|
| 1 | 평소 쓰는 이미지를 Build Center에서 두 번 빌드 | 단계 목록과 `CACHED` 수가 예전과 같음 | SEC-24 | NOT RUN |
| 2 | 로그가 많은 컨테이너의 로그와 터미널을 열어 두고 1분 보기 | 끊기지 않고 이어짐 | SEC-24 | NOT RUN (22.04) |
| 3 | 노트북을 잠자기로 두었다가 깨우기 | 로그와 작업 화면이 저절로 다시 이어짐 | SEC-24 | NOT RUN |
| 4 | 설치 센터에서 Docker 설치 | 로그가 실시간으로 나오고 단계가 끝까지 표시됨 | SEC-25 | NOT RUN |
| 5 | v0.3.2의 데이터 폴더 그대로 v0.3.3 켜기 | 로그인, 작업 기록, 학습 진행이 그대로 | 업데이트 절차 | 클라우드에서 확인(v0.3.2 → v0.3.3 → v0.3.2). 22.04는 NOT RUN |

## v0.3.2에서 바뀐 것

| # | 할 일 | 나와야 하는 것 | 관련 수정 | 결과 |
|---|---|---|---|---|
| 1 | `npm ci && npm run build && npm test && npm run typecheck` | 229개 통과, 오류 0 | 전체 | NOT RUN (22.04) |
| 2 | 데스크톱 터미널에서 `./run.sh` | 브라우저가 열리고 바로 로그인됨 | SEC-18 | NOT RUN |
| 3 | 기본 브라우저를 snap판 Firefox로 두고 2번 반복 | 같음 | SEC-18 | NOT RUN |
| 4 | 켜자마자 다른 터미널에서 `pgrep -af 'token='` | 아무것도 나오지 않음 | SEC-18 | NOT RUN |
| 5 | 1분 뒤 `ls ~/dac-workspace/dac-login-*.html` | 파일이 없음 | SEC-18 | NOT RUN |
| 6 | DAC를 끄고 [토큰 재설정](STUDENT_INSTALL_KO.md#관리자-토큰-재설정) 뒤 다시 켜기 | 이전 주소와 열려 있던 화면은 거절, 새 주소는 로그인됨 | 업데이트 절차 | NOT RUN |
| 7 | 평소 쓰는 Compose 프로젝트를 Compose Studio에서 up, down | 예전과 똑같이 동작 | SEC-19 | NOT RUN |
| 8 | `-f`로 프로젝트 폴더 밖의 파일을 쓰는 프로젝트에서 up | 400 오류로 거절 | SEC-19 | NOT RUN |
| 9 | 여러 프로젝트를 띄우고 구성도 열기 | 모든 서비스와 연결이 나옴 | SEC-20 | NOT RUN |
| 10 | 환경 변수 `MYSQL_PWD="a b"`로 컨테이너를 만들고 작업 기록 보기 | 값이 모두 가려짐 | SEC-21 | NOT RUN |
| 11 | 구성도와 Compose 화면의 명령 복사 | 보통 이름은 따옴표 없이 예전과 같음 | SEC-22 | NOT RUN |
| 12 | 학습 화면에서 한국어와 영어 표시로 레슨 열기 | 둘 다 열림(영어 본문이 없는 레슨은 한국어로 나옴) | SEC-23 | NOT RUN |

## 브라우저 자동 검사

`npx playwright install chromium firefox` 뒤에 실행합니다. 가짜 Engine을 쓰므로 Docker는 필요 없습니다.

| 할 일 | 나와야 하는 것 | 결과 |
|---|---|---|
| `npm run mock`을 켜 두고 `npm run e2e:mock` | 문제 0 | 클라우드 Chromium: 1440폭 100개 중 문제 0 |
| `npm run e2e:faults` | 63/63 | 클라우드 Chromium: 63/63 |
| `npm run e2e:layout` | 78/78 | 클라우드 Chromium: 78/78 |
| `npm run e2e:session` | 28/28 | 클라우드 Chromium: 14/14. Firefox 절반은 NOT RUN |

## 실제 Engine 자동 검사

| 할 일 | 나와야 하는 것 | 결과 |
|---|---|---|
| `./run.sh --no-browser`로 켜고 `npm run e2e:real` | 모든 줄이 ✓ | 클라우드: 44/45. 22.04는 NOT RUN |
| `scripts/vm-verify.sh` (빈 Engine에서만) | 종료 코드 0 | NOT RUN |
| `tests/e2e/helper-root-check.sh` | 실패 없음 | 클라우드: 27/27 통과 (컨테이너 안의 실제 root) |
| `tests/e2e/security-check.ts` (사용법은 파일 첫머리) | 79/79 | 클라우드: 79/79 |

v0.3.1에서 넘어온 실제 Engine 검증은 [통합 검증 계획](verification/V031_INTEGRATION_PLAN.md)과 [NEXT.md](../NEXT.md)를 따릅니다.
