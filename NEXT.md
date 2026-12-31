# NEXT — 실제 Engine 검증 인수인계

> **2026-12-23: 보안 릴리스 v0.3.3이 나왔습니다.** 자동 검사(`e2e:real`, `e2e:functional`, `security-check`)를 클라우드의 실제 Docker Engine에서 처음 실행했습니다([TEST_REPORT §18](docs/TEST_REPORT.md)). 남은 것은 Ubuntu 22.04 VM, 실제 sudo, Docker 중지, Firefox입니다. 아래 순서는 그대로이고, 검증은 최신 릴리스로 합니다. 새로 볼 항목은 [docs/TO_VERIFY.md](docs/TO_VERIFY.md)에 있습니다.

> **2026-12-26: v0.4.0(보안 점검, 네 가지 디자인, 새 마스코트).** 클라우드의 실제 Docker Engine과 Chromium에서 자동 검사를 했고([TEST_REPORT §19·§20](docs/TEST_REPORT.md)), Ubuntu 22.04 VM에서 새 설치, 업데이트, 실제 sudo, 자동 검사를 했습니다(§21). 남은 것은 아래의 수동 항목(Docker 중지, `daemon.json`), Firefox, 레지스트리 로그인입니다. VM의 디스크는 20 GB 이상이 필요합니다. 코드(apps, packages, privileged, templates, content, scripts)를 바꾸면 발행하기 전에 `node scripts/security-record.ts release <버전>`과 `report`를 다시 실행해야 앱의 보안 검증 화면이 릴리스와 같다고 표시합니다. 전체 계획은 [로드맵](docs/ROADMAP.md)에 있습니다.

> **2026-12-30: v0.4.1(수업 리허설에서 찾은 문제 수정).** Docker 중지와 복구, `daemon.json` 적용, 템플릿 15종을 Ubuntu 22.04에서 실제 sudo로 확인했습니다([TEST_REPORT §22](docs/TEST_REPORT.md)). 남은 것은 Firefox, 창이 있는 데스크톱, 로그인이 필요한 레지스트리, 외부 보안 스캐너입니다.

> **2026-12-31: v0.5.0(정규 과정 17개 단원).** 단원의 명령 281개와 새 Easy Center 확인을 Ubuntu 22.04의 실제 Engine에서 돌렸습니다([TEST_REPORT §23](docs/TEST_REPORT.md)). 남은 수동 항목은 그대로입니다. 과정의 글이나 예제를 고치면 `npm run course:results -- make <단원>`으로 다시 재고, 돌리는 동안에는 같은 Engine에서 Easy 16이나 3-Tier 템플릿을 켜지 않습니다. `npm audit`에 남은 `glob` 경고 둘은 DAC가 쓰지 않는 기능의 것이고, `@fastify/static`이 `glob` 15를 쓰는 판을 내면 올립니다. `npm audit fix --force`는 쓰지 않습니다(옛 판으로 내려감).

작성 2026-12-20. 다음 할 일은 하나입니다: **Ubuntu 22.04 실습 VM에서 통합 검증의 남은 수동 항목을 실행하고 결과를 기록합니다.**
기능 개발은 끝났습니다. 검증에서 나온 결함 수정 말고는 추가하지 않습니다.

## 1. 현재 상태

- v0.3.1은 로그인 우회(v0.2.0~v0.3.0)를 고치려고 실제 Engine 검증보다 **먼저 릴리스했습니다.**
- 개발 노드에는 Docker가 없었습니다. v0.3.1의 변경은 v0.3.3 릴리스 때 클라우드의 실제 Engine에서 자동 검사로 처음 확인했습니다. 수동 항목은 남아 있습니다.

| 구분 | 상태 | 근거 |
|---|---|---|
| 자동: 단위 165, 타입, 빌드, 레퍼런스 ID | 통과 | [TEST_REPORT §16.3](docs/TEST_REPORT.md) |
| 모의(가짜 Engine): 세션 28, 보안 79, 장애 63, 배치 78, 화면 125 | 통과 | 같은 절 |
| 실제 Engine(클라우드, Ubuntu 24.04): `e2e:real` 44/45, `e2e:functional` 253/254 | 실행함 (v0.3.3) | [TEST_REPORT §18](docs/TEST_REPORT.md) |
| 실제 Engine과 Chromium(클라우드, Ubuntu 24.04): `e2e:real` 47/47(vim 제외), `e2e:functional` 253/254 | 실행함 (v0.4.0) | [TEST_REPORT §19·§20](docs/TEST_REPORT.md) |
| 실제 Engine: Ubuntu 22.04 VM, 자동 검사와 설치·업데이트 | 실행함 (v0.4.0) | [TEST_REPORT §21](docs/TEST_REPORT.md) |
| 실제 Engine: Ubuntu 22.04 VM, 실제 sudo로 서비스 제어, `daemon.json`, 템플릿 15종 | 실행함 (v0.4.1) | [TEST_REPORT §22](docs/TEST_REPORT.md) |
| 실제 Engine: Ubuntu 22.04 VM, 수동 C·D·E·G를 계획의 순서대로 | **미검증**(E의 설치·제거, 서비스, `daemon.json`은 따로 확인) | [통합 검증 계획](docs/verification/V031_INTEGRATION_PLAN.md) |

## 2. VM 준비

1. 운영 자원이 없는 Ubuntu 22.04 VM, 여유 공간 20 GB 이상, sudo 가능한 일반 사용자. **설치 전 스냅샷**을 만듭니다(수동 E6에 필요).
2. 릴리스 파일을 받아 확인하고 풉니다.
   ```bash
   mkdir -p ~/dac-release && cd ~/dac-release
   for f in dac-dock-v0.5.0-source.tar.gz dac-dock-v0.5.0-files.sha256 SHA256SUMS; do
     curl -fLO https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/download/v0.5.0/$f
   done
   sha256sum -c SHA256SUMS && tar -xzf dac-dock-v0.5.0-source.tar.gz && cd dac-dock-0.5.0
   ```
3. Docker Engine·Buildx·Compose 설치: [공식 Ubuntu 절차](https://docs.docker.com/engine/install/ubuntu/), [docker 그룹](https://docs.docker.com/engine/install/linux-postinstall/). 다시 로그인한 뒤 `docker version`이 sudo 없이 되어야 합니다. 설치 확인용 `hello-world`를 실행했다면 그 컨테이너와 이미지를 지웁니다.
4. Node.js와 브라우저 라이브러리. `install.sh`는 sudo 없이 Node.js(`~/.nvm`)를 준비합니다.
   ```bash
   ./install.sh && . ~/.nvm/nvm.sh
   sudo env "PATH=$PATH" npx playwright install-deps chromium firefox
   ```
5. **두 번째 스냅샷**을 만듭니다.

## 3. 검증 순서

1. `scripts/vm-verify.sh` — 빈 Engine에서만 실행됩니다. 결과: `~/dac-verify-<시각>/summary.tsv`(REAL / FAKE / AUTO 구분). 종료 코드 0만 통과입니다.
2. 수동 검증: [계획 §4](docs/verification/V031_INTEGRATION_PLAN.md)의 C → D → G → E 순서. C9~11과 E는 Docker를 멈추므로 실습 VM에서만 합니다.
3. 결과를 `docs/TEST_REPORT.md`의 새 절 §24에 적습니다. §13~§23은 고치지 않습니다. 실행하지 않은 항목은 "미검증"으로 남깁니다.

## 4. 알아 둘 것

- `e2e:functional`의 새 검사(12초 중지, 대기만 종료, 템플릿 복사본 2개)는 v0.3.3 때 클라우드의 실제 Engine에서 처음 통과했습니다. VM에서 실패하면 검사 오류인지 제품 결함인지 먼저 가립니다.
- 이름을 바꾼 템플릿 복사본 15종을 실제 Compose가 해석하는지는 한 번도 확인하지 못했습니다(계획 D2·D3).
- 보안 검증 화면은 "릴리스 v0.5.0 파일과 같음"이어야 합니다. 다르다고 나오면 내려받은 파일부터 다시 확인합니다.
- `vm-verify.sh`를 실행할 때 `DAC_DOCKER_SOCK`을 설정하지 않습니다. 가짜 소켓을 가리키면 모의 결과가 REAL로 기록됩니다.
- 결과 폴더를 전달하기 전에 `environment.txt`와 로그에 남은 VM 이름·경로를 확인합니다.
- 압축파일에는 Git 이력이 없습니다. VM에서 고친 내용은 패치로 가져와 커밋합니다. 이미 공개된 태그와 파일은 바꾸지 않고 다음 버전으로 냅니다.

## 5. 잔여 위험 8건

모두 **수용 미확정**이며 결정은 프로젝트 소유자가 합니다: [위험 검토](docs/verification/RISK_REVIEW_V031.md). R1·R2는 계획 E, R4는 계획 G, R6은 계획 D10, R8은 계획 F의 결과를 보고 판단합니다.

## 6. 하지 말 것

공개된 태그·릴리스 변경 · 강제 push · 승인 없는 위험 수용 확정 · 기능 추가.

통과한 뒤: README·KNOWN_ISSUES·보안 기록의 "미검증"을 실제 결과로 바꾸고 위험 8건을 결정합니다.
