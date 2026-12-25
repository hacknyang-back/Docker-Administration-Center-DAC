# 직접 확인할 항목

작성 2026-12-23, 고침 2026-12-26. 확인 예정: 2027년 2~3월, 한 번에.

아래에서 **NOT RUN**은 수업에서 쓰는 환경에서 실행하지 않았다는 뜻이고, 결과를 적기 전에는 통과로 보지 않습니다. 자동 검사의 결과는 [TEST_REPORT §18~§20](TEST_REPORT.md)에 있습니다.

## 준비

- 운영 자원이 없는 Ubuntu 22.04 **데스크톱** VM. 스냅샷을 먼저 찍습니다.
- Docker Engine·Compose와 릴리스 파일 준비: [NEXT.md](../NEXT.md) §2

## v0.4.0에서 바뀐 것

"클라우드"는 Ubuntu 24.04에서 실제 Docker Engine 29.10.2와 Chromium으로 확인했다는 뜻입니다(2026-12-26).

| # | 할 일 | 나와야 하는 것 | 관련 | 결과 |
|---|---|---|---|---|
| 1 | v0.3.3을 쓰던 브라우저로 새 버전 열기 | 클래식으로 열리고 밝기, 언어, 접은 메뉴가 그대로 | [디자인](verification/HSF_DESIGN.md) | 클라우드에서 통과(다크, 영어, 접은 메뉴를 저장해 둔 브라우저) |
| 2 | 네 디자인 × 라이트·다크로 대시보드, 컨테이너, Compose Studio, 터미널 보기 | 겹치거나 잘린 글자가 없음 | 디자인 | 클라우드에서 통과. 셸을 연 터미널 화면은 NOT RUN |
| 3 | 창을 420px로 좁혀 2번 반복 | 메뉴가 서랍으로 열리고 옆으로 넘치지 않음 | 디자인 | 클라우드에서 통과(위와 같음) |
| 4 | Ctrl+K, Tab, 화살표로 메뉴 쓰기. 터미널 안에서 vim 쓰기 | 키보드로 모두 되고, 터미널 안의 키는 DAC가 가로채지 않음 | 디자인 | NOT RUN |
| 5 | Firefox에서 2번 반복 | 같음 | 디자인 | NOT RUN |
| 6 | 평소 쓰는 Compose 프로젝트에서 up, stop, down | 예전과 같은 프로젝트 이름과 파일. 새 프로젝트가 따로 생기지 않음 | [약점](SECURITY_LESSONS.md) 8, 9 | NOT RUN |
| 7 | 터미널에서 `sleep 300`을 켜고 탭 닫기, 이어서 다시 켜고 로그아웃 | `docker top`에서 앞의 것은 남고 뒤의 것은 사라짐 | 약점 18 | 클라우드의 실제 Engine에서 통과. 브라우저로는 NOT RUN |
| 8 | 비밀번호 없는 helper를 쓰던 VM에서 업데이트 | 설정 화면이 설치된 helper가 이 DAC의 helper와 다르다고 알리고, `setup-helper.sh`를 다시 실행하면 사라짐 | 약점 22~25 | NOT RUN |
| 9 | 설치 센터 → 설치 후 작업 → `~/.docker` 권한 정리 (실제 sudo) | 내 계정의 폴더만 바뀜. 링크로 바꿔 두면 거절 | 약점 22 | 컨테이너 안의 실제 root에서 통과. VM은 NOT RUN |
| 10 | Docker가 켜진 채로 데이터 삭제 누르기 (스냅샷 뒤) | 실행 중이라고 알리고 아무것도 지우지 않음 | 약점 23 | 위와 같음 |
| 11 | 프로젝트를 백업하고 `ls -l ~/dac-workspace/backups` | 파일은 `-rw-------`, 복원하면 내용이 같음 | 약점 6 | 클라우드의 실제 Engine에서 통과. 22.04는 NOT RUN |
| 12 | 로그인이 필요한 레지스트리에 로그인, push, 로그아웃 | 예전과 같음 | 레지스트리 | NOT RUN |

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
| 1 | `npm ci && npm run build && npm test && npm run typecheck` | 모두 통과, 오류 0 | 전체 | NOT RUN (22.04) |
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
| `tests/e2e/helper-root-check.sh` | 실패 없음 | 클라우드: 36/36 통과 (컨테이너 안의 실제 root) |
| `tests/e2e/security-check.ts` (사용법은 파일 첫머리) | 79/79 | 클라우드: 79/79 |

v0.3.1에서 넘어온 실제 Engine 검증은 [통합 검증 계획](verification/V031_INTEGRATION_PLAN.md)과 [NEXT.md](../NEXT.md)를 따릅니다.
