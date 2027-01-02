# HackNyang DAC · Dock · 독

**Compose에서 파일을 고친 뒤 컨테이너 응답이 그대로인 이유를 추적합니다.**

[다운로드 v0.6.0](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.6.0)　·　Ubuntu　·　[English](README.en.md)

**빠른 시작**　소스 압축을 풀고 실습용 Ubuntu에서 install.sh와 run.sh를 차례로 실행합니다.

17단원 중 11단원의 앱과 DB를 띄우고 같은 요청으로 재시작과 재생성을 비교하세요.

<p align="center"><img src="docs/screenshots/v0.6.0/comparison.png" width="620" alt="HackNyang DAC · Dock · 독 — Compose에서 파일을 고친 뒤 컨테이너 응답이 그대로인 이유를 추적합니다."></p>

<details>
<summary><strong>설치 파일과 SHA-256</strong></summary>

#### [v0.6.0](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.6.0) · 2027-01-01 UTC

- [dac-dock-v0.6.0-source.tar.gz](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/download/v0.6.0/dac-dock-v0.6.0-source.tar.gz)  
  SHA-256 `878c3b159916964c78cf9b131cc99ec0778af5246080515e53f0b659fc48a281`

[dac-dock-v0.6.0-files.sha256](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/download/v0.6.0/dac-dock-v0.6.0-files.sha256) · [SHA256SUMS](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/download/v0.6.0/SHA256SUMS)

실행 전 받은 파일의 SHA-256을 위 값과 대조하세요.

</details>

<details>
<summary><strong>검증 결과와 한계 · 개발 기록</strong></summary>

실제 Docker에서 외부 생성 표시 p95가 4,852→56ms로 줄었습니다. 판별 6회라 p95가 최댓값과 같고 다중 사용자 결과는 없습니다.

[설치·사용](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/blob/1fbfc58ac538789245ff85ecbfabd029006ef317/docs/STUDENT_INSTALL_KO.md) · [검증](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/blob/1fbfc58ac538789245ff85ecbfabd029006ef317/docs/TEST_REPORT.md) · [개발 기록](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/blob/1fbfc58ac538789245ff85ecbfabd029006ef317/CHANGELOG.md) · [계획·남은 검증](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/blob/1fbfc58ac538789245ff85ecbfabd029006ef317/docs/ROADMAP.md)

</details>

---

> **상세 사용법과 개발 기록**

<div align="center">

<img src="assets/brand/dock.png" alt="HackNyang DAC의 고양이 독(Dock): 머리에 상자를 얹고 책상에서 컨테이너를 정리하는 모습" width="128">

# HackNyang DAC Dock

**Docker Administration Center** · 실제 Docker Engine을 설치·관리·운영하고, 그 구조와 변화를 눈으로 확인하는 웹 콘솔<br>
<sub>Install, operate and see a real Docker Engine on your Ubuntu VM: every click shows the CLI and Engine API behind it.</sub>

![Version](https://img.shields.io/badge/version-0.6.0-0D9488)
![Ubuntu](https://img.shields.io/badge/Ubuntu-22.04_%7C_24.04-E95420?logo=ubuntu&logoColor=white)
![Docker Engine API](https://img.shields.io/badge/Docker-Engine_API-2496ED?logo=docker&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22.18%2B-5FA04E?logo=nodedotjs&logoColor=white)
![Stack](https://img.shields.io/badge/React_19-Fastify_5-14B8A6?logo=react&logoColor=white)
![Language](https://img.shields.io/badge/%ED%95%9C%EA%B5%AD%EC%96%B4_%2F_English-Light_%2F_Dark-0D9488)
![Bind](https://img.shields.io/badge/bind-127.0.0.1%3A8002-555)

[핵심 차별점](#핵심-차별점) · [주요 기능](#주요-기능) · [아키텍처](#제품-아키텍처) · [화면](#화면-둘러보기) · [검증 성과](#검증-성과) · [Security & Trust](#security--trust) · [진행도](#개발-진행도) · [빠른 시작](#빠른-시작) · [문서](#문서)

</div>

## 파일도 바꿨고 재시작도 했는데 왜 예전 화면이 나오지?

[정규 과정 11단원](docs/COURSE.md#실시간-시연)에서 실습용 app과 db를 올립니다. Compose Studio의 해당 프로젝트에서 **실시간 수업 비교**를 열고 **같은 요청 보내고 고정**을 누릅니다. vi 저장, restart, up 뒤에 같은 동작을 반복합니다. 기준 표본을 고르고 바뀐 행을 누르면 관측값과 확인 명령이 보입니다. 실행은 터미널에서 직접 합니다.

- **이미지** · COPY 대상 수정, 빌드, 교체를 나눠 고정합니다. 같은 태그에서 새 이미지 ID와 컨테이너가 쓰는 ID가 언제 달라지는지 확인합니다.
- **장애** · 14·17단원에서 프록시를 통과하는 요청과 앱 자체 헬스체크를 대조합니다. 구성도의 선을 골라 근거를 확인하고 복구 뒤 같은 URL로 다시 요청합니다.
- **설명** · 강사 해설은 접혀 있습니다. 학습자는 17단원의 3분 타이머를 켜고 두 가설과 반증, 최소 복구와 재확인을 설명합니다.

![11단원에서 재빌드 전후 태그와 두 파일시스템 레이어를 비교한 실제 화면](docs/screenshots/v0.6.0/comparison.png)

수업용 예제의 실제 화면입니다. 접속 대상 식별 줄은 촬영에서 제외했습니다.

v0.5.0에서 v0.6.0으로 바꿨을 때 실제 Engine의 외부 생성 표시 p95는 4,852ms에서 56ms로, vi 저장 표시는 2,370ms에서 1,326ms로 줄었습니다. 버전별 6회 표본의 p95는 최대와 같습니다.

실시간 수업 비교를 열면 3초마다 확인합니다. 11단원 실시간 수집 중 CPU 중앙값은 한 코어의 25%였습니다. 설명 중에는 표본을 고정하면 자동 수집이 멈춥니다. [전체 수치와 한계](docs/TEST_REPORT.md)를 함께 보세요.

[강사 진행표](docs/CLASS_REHEARSAL.md) · [설치·업데이트·복구](docs/STUDENT_INSTALL_KO.md) · [실측과 한계](docs/TEST_REPORT.md) · [성능 기준](docs/CLASS_BENCHMARK.md)

> **보안 공지 (2026-12-23)**: v0.3.1 이하에는 데스크톱에서 DAC를 켤 때 **접속 토큰이 프로세스 목록에 보이는 문제**가 있고, v0.3.0 이하에는 **로그인 우회**도 있습니다. [v0.6.0으로 업데이트](docs/STUDENT_INSTALL_KO.md#기존-설치-업데이트와-복구)한 뒤 [토큰을 바꾸세요](docs/STUDENT_INSTALL_KO.md#관리자-토큰-재설정). [자세히](#v032-보안-업데이트). v0.3.2 사용자도 [안정성 문제](#v033-보안-업데이트) 때문에 업데이트를 권장합니다

---

DAC Dock은 Ubuntu VM 한 대의 **실제 Docker Engine**을 브라우저에서 설치하고 관리하는 콘솔입니다. 화면에 나오는 컨테이너·이미지·네트워크·볼륨·Compose 프로젝트는 모두 Engine API와 Docker CLI에서 읽은 값입니다. 터미널에서 `docker run`·`docker compose up`으로 만든 자원도 라벨 없이 자동으로 나타납니다.

DAC에서 누른 버튼은 실행 전에 해당 `docker` 명령과 Engine API 경로를 보여 주고, 실행 뒤에는 실제 명령과 결과를 작업 기록에 남깁니다. 그래서 DAC에서 한 작업은 터미널의 `docker` 명령으로, 터미널에서 한 작업은 DAC 화면에서 그대로 확인할 수 있습니다. 운영 도구이면서, 같은 화면에서 Docker의 동작 원리를 배우는 교육 도구이기도 합니다.

## 핵심 차별점

**실제 Docker 상태 = CLI 결과 = DAC 화면 = 시각화.** DAC가 그리는 구성도는 네 가지를 서로 다른 표시로 구분합니다.

| 구분 | 어디서 오나 | 화면 표시 |
|---|---|---|
| **Docker 사실** | Engine의 `inspect` 결과: 네트워크 연결, 마운트, 게시 포트, 실행 상태 | 실선, `실제 환경` 배지 |
| **설정 근거** | Compose 파일·환경 변수·bind mount 파일에 적힌 연결 (예: `DB_HOST=db`) | 점선, `미검증` |
| **검증된 통신** | 사용자가 누른 TCP 확인이 그 컨테이너의 네트워크에서 성공한 경우 | 초록 선, `TCP 연결 성공` |
| **개념도** | 동작 원리를 설명하는 교육용 그림 (`docker run` → dockerd → containerd → runc) | `개념도` 배지 |

TCP 확인은 **포트에 연결이 열린다**는 사실만 확인합니다. 애플리케이션이 정상 동작하거나 인증에 성공한다는 뜻은 아닙니다.

- 실제 컨테이너·이미지·네트워크·볼륨과 Compose 프로젝트의 서비스 관계를 한 화면의 토폴로지로 봅니다. Compose 프로젝트는 하나의 경계로 묶입니다.
- Compose Studio와 Dockerfile Studio는 실제 파일을 엽니다. DAC 밖(vi, git, 다른 탭)에서 파일이 바뀌면 덮어쓰지 않고 충돌을 알립니다.
- 상태를 바꾸는 작업은 실행될 CLI·Engine API·위험도·영향 범위를 먼저 보여 주고, 되돌릴 수 없는 작업과 root 작업은 확인 창을 거칩니다.

## 주요 기능

| 영역 | 기능 |
|---|---|
| **설치 센터** | 사전 점검(OS·커널·충돌 패키지·디스크·네트워크·방화벽), Docker 공식 APT 저장소 설치, 설치 후 작업(docker 그룹), 버전 관리, 제거 |
| **Engine 관리 · 보안** | Engine·API 버전 협상, `docker info`, `daemon.json` 검증·적용·복원, Docker Context, 컨테이너 보안 점검표, 서비스 시작·중지 |
| **컨테이너** | 목록·검색·필터, 실행(포트 기본 `127.0.0.1`), 시작·중지·재시작·삭제·일괄 작업, 상세(Inspect·로그·터미널·관계도) |
| **이미지** | pull(레이어별 진행률), 태그, 삭제, dangling 정리, 레이어·히스토리 |
| **Dockerfile Studio** | 편집기, 지시사항 설명, Build Checks, 비주얼 빌더, 레이어와 빌드 컨텍스트(`.dockerignore` 적용) 미리보기 |
| **Build Center** | BuildKit 단계별 빌드 로그, 빌드 비교와 캐시 재사용, 빌드 캐시, Builder·플랫폼 |
| **레지스트리** | Docker Hub 태그 조회, 로컬 레지스트리 push/pull 실습 |
| **네트워크** | 생성(subnet·gateway·internal)·연결·해제·삭제, 호스트 → 브리지 → 컨테이너 → 포트 구성도 |
| **볼륨 · 저장소** | 생성·삭제, 사용 중 컨테이너, 백업·복원, Named Volume과 Bind Mount 비교 실습 |
| **Compose Studio** | `compose.yaml`·`.env` 편집, `config` 검증, up/stop/restart/pull/down, 선언 구성도(YAML)와 실제 토폴로지 비교, 서비스 추가, 로그, Watch |
| **배포 템플릿** | 정적 웹부터 Reverse Proxy, 3-Tier, 로컬 레지스트리까지 15종. 작업 폴더로 복사해 바로 배포 |
| **아키텍처 · 토폴로지** | 실제 구성 탭: 외부에서 만든 Compose 프로젝트 포함 실행 중 구성, 서비스 간 통신 근거와 TCP 확인. 개념·명령 흐름 탭 |
| **모니터링** | 컨테이너별 CPU·메모리·PIDs, Compose 프로젝트별 합계, 이벤트 타임라인, 디스크 사용량 |
| **터미널 · 로그** | 컨테이너 셸(PTY, vi/vim 사용 가능), 실시간 로그 스트림 |
| **작업 실행기 · 기록** | 모든 상태 변경은 Action Registry의 작업으로 실행. 진행 로그, 취소, 결과와 실제 명령을 SQLite에 기록(비밀번호·토큰 마스킹) |
| **자원 정리** | 정리 미리보기 후 컨테이너·이미지·네트워크·볼륨·빌드 캐시 prune, DAC 실습 자원만 정리 |
| **정규 과정** | "컨테이너가 무엇인가"부터 "실행 중인데 왜 안 되지?"까지 17개 단원. 명령마다 **실제 Docker에서 잰 결과**가 함께 있고, 그림을 크게 볼 수 있음. [어떻게 만들고 확인했나](docs/COURSE.md) |
| **Easy Center** | 설치부터 3-Tier 배포까지 20단계. 버튼이 아니라 실제 Docker 상태로 판정하고, 작업 완료와 학습 목표를 나눠 보여 줌 |
| **Learning Center** | Docker 원리 학습 모듈 39개, 단계별 개념도, 공식 문서 레퍼런스 |
| **트러블슈팅** | 오류 메시지를 붙여 넣으면 원인 → 확인 명령 → 해결 방법 (23개 항목) |
| **Security & Trust** | 이 제품 자체의 보안 검증 기록. 실행 중 코드가 검증 대상과 같은지 SHA-256으로 매번 대조 |

화면은 한국어·English, 라이트·다크 테마, 모바일 폭(420px)을 지원합니다. 디자인은 네 가지(클래식·Ember·아레나·한 화면)에서 고릅니다([기록](docs/verification/HSF_DESIGN.md)).

## 제품 아키텍처

```text
사용자 (브라우저)
  │  세션 키 (Authorization 헤더 · 쿠키 없음)
  ▼
웹 콘솔  React 19 + Vite ─ apps/web
  │  /api (REST) · /ws (logs · stats · events · exec · jobs)
  ▼
백엔드 API  Fastify 5, 일반 사용자 권한, 127.0.0.1에만 바인딩 ─ apps/server
  │  Host·Origin 검사(DNS rebinding·CSRF 차단), CSP·보안 헤더, 입력 검증
  ▼
Action Registry ─ packages/actions/registry.ts      작업 ID → 제목 · CLI · Engine API · 위험도 · 권한 · 레퍼런스
  └▶ 작업 실행기 (Job Runner) ─ apps/server/lib/jobs.ts   진행 로그 · 취소 · 기록(SQLite) · 마스킹
       ├─▶ Docker Engine API ─ /var/run/docker.sock (Unix socket, API 버전 협상)
       ├─▶ docker CLI · docker compose · docker buildx (같은 Engine 소켓으로 고정)
       └─▶ root helper ─ privileged/dac-helper.sh   고정 작업 ID만, sudo 비밀번호는 그 작업에만 쓰고 저장하지 않음
  ▼
실제 Docker 자원  컨테이너 · 이미지 · 네트워크 · 볼륨 · Compose 프로젝트 · 빌드 캐시
```

- **권한 구조** 서버와 Docker 작업은 일반 사용자(docker 그룹)로 실행됩니다. root가 필요한 설치·Engine 설정·서비스 제어만 helper의 고정 작업 ID로 전달됩니다. 웹에서 임의 호스트 셸이나 임의 root 명령은 실행할 수 없습니다.
- **토폴로지** `apps/server/lib/topology.ts`가 Engine의 inspect 결과(Docker 사실)와 Compose·환경 변수·bind mount 파일(설정 근거)을 따로 모으고, TCP 확인 결과(검증된 통신)를 덧붙입니다.
- **파일** Studio의 파일 읽기·쓰기는 작업 폴더나 Engine이 아는 Compose 프로젝트 폴더 안만 허용하며, 심볼릭 링크를 따라간 실제 경로로 검사합니다.

자세한 구조는 [아키텍처 문서](docs/ARCHITECTURE.md)에 있습니다.

## 화면 둘러보기

v0.4.0을 실제 Docker Engine 29.10.2에 연결해 Chromium에서 촬영했습니다(2026-12-26, 클라우드의 Ubuntu 24.04). 컨테이너는 DAC의 3-Tier 템플릿과 연습용 nginx입니다.

### 네 가지 디자인

상단의 디자인 버튼에서 고릅니다. 모양만 다르고 메뉴, 주소, 기능은 같습니다.

| | 라이트 | 다크 |
|---|---|---|
| **클래식 (기본)** | [![클래식 라이트](docs/screenshots/v0.4.0/dashboard.webp)](docs/screenshots/v0.4.0/dashboard.webp) | [![클래식 다크](docs/screenshots/v0.4.0/classic-dark.webp)](docs/screenshots/v0.4.0/classic-dark.webp) |
| **Ember** | [![Ember 라이트](docs/screenshots/v0.4.0/ember.webp)](docs/screenshots/v0.4.0/ember.webp) | [![Ember 다크](docs/screenshots/v0.4.0/ember-dark.webp)](docs/screenshots/v0.4.0/ember-dark.webp) |
| **아레나** | [![아레나 라이트](docs/screenshots/v0.4.0/arena.webp)](docs/screenshots/v0.4.0/arena.webp) | [![아레나 다크](docs/screenshots/v0.4.0/arena-dark.webp)](docs/screenshots/v0.4.0/arena-dark.webp) |
| **한 화면** | [![한 화면 라이트](docs/screenshots/v0.4.0/dense.webp)](docs/screenshots/v0.4.0/dense.webp) | [![한 화면 다크](docs/screenshots/v0.4.0/dense-dark.webp)](docs/screenshots/v0.4.0/dense-dark.webp) |

### 주요 화면

| 화면 | 화면 |
|---|---|
| **영어 · 다크 테마**<br>[![영어 · 다크 테마](docs/screenshots/v0.4.0/dashboard-en-dark.webp)](docs/screenshots/v0.4.0/dashboard-en-dark.webp) | **아키텍처 · 실제 구성**<br>[![아키텍처 · 실제 구성](docs/screenshots/v0.4.0/architecture.webp)](docs/screenshots/v0.4.0/architecture.webp) |
| **컨테이너**<br>[![컨테이너](docs/screenshots/v0.4.0/containers.webp)](docs/screenshots/v0.4.0/containers.webp) | **이미지**<br>[![이미지](docs/screenshots/v0.4.0/images.webp)](docs/screenshots/v0.4.0/images.webp) |
| **네트워크**<br>[![네트워크](docs/screenshots/v0.4.0/networks.webp)](docs/screenshots/v0.4.0/networks.webp) | **볼륨**<br>[![볼륨](docs/screenshots/v0.4.0/volumes.webp)](docs/screenshots/v0.4.0/volumes.webp) |
| **Dockerfile Studio**<br>[![Dockerfile Studio](docs/screenshots/v0.4.0/dockerfile.webp)](docs/screenshots/v0.4.0/dockerfile.webp) | **Compose Studio**<br>[![Compose Studio](docs/screenshots/v0.4.0/compose.webp)](docs/screenshots/v0.4.0/compose.webp) |
| **모니터링**<br>[![모니터링](docs/screenshots/v0.4.0/monitoring.webp)](docs/screenshots/v0.4.0/monitoring.webp) | **Learning Center**<br>[![Learning Center](docs/screenshots/v0.4.0/learn.webp)](docs/screenshots/v0.4.0/learn.webp) |
| **Easy Center**<br>[![Easy Center](docs/screenshots/v0.4.0/easy.webp)](docs/screenshots/v0.4.0/easy.webp) | **정보 · 독**<br>[![정보 · 독](docs/screenshots/v0.4.0/about.webp)](docs/screenshots/v0.4.0/about.webp) |

## 검증 성과

검사마다 수행한 단계와 커밋이 다릅니다. 버전별 실행 범위를 함께 기록했습니다. 릴리스마다 다시 실행한 범위는 표의 마지막 줄들에 따로 적었습니다.

| 단계 · 대상 | 검사 | 결과 |
|---|---|---|
| **UI/UX 개편** (STEP 03, `f66a99c`) | 전 화면 감사: 31개 경로 × 1440·420 × 라이트·다크 × ko·en | **248화면, 레이아웃 문제 0**, 콘솔 오류 0 |
| | 상호작용(모바일 서랍, Ctrl+K 검색, 필터, 확인 창) | **21/21** |
| | 실제 Engine 회귀 `npm run e2e:real` | **49/49** |
| **기능 감사** (STEP 04, `067ac33`) | 실제 Engine 기능 감사 `npm run e2e:functional` (15개 영역) | **248/248** |
| | 기능 인벤토리 102개 | PASS 52 · FIXED 31 · PARTIAL 5 · BLOCKED 9 · N/A 3 · NOT TESTED 2 |
| | 발견·수정한 결함 | **36건** (Critical 포함) |
| | 통합 시나리오(생명주기·빌드·네트워크·Compose·장애 복구·CLI 동기화) | **6/6** |
| | 배포 템플릿 · Easy Center | **15/15** · **20/20** |
| **보안 검증** (STEP 05, `b7f5d88`) | 공통 10개 분야(SAST·SCA·Secret·DAST·Malware·Network·Behavior·Integrity·Input·Access) | 10개 모두 실행: PASS 8 · ACCEPTED RISK 2 |
| | 보안 발견 사항 | 실제 문제 **15건 수정·재검사**, 오탐 3건 |
| | `security-check` · helper 실제 root 검사 | **73/73** (수정 전 57/68) · **27/27** (수정 전 13/24) |
| | 단위 · 실제 Engine E2E · 레퍼런스 URL | 35/35 · 49/49 · 126개 OK |
| | 전 화면 감사(가짜 Engine 200 + 실제 Engine 200) | 콘솔 오류 0, CSP 위반 0 |
| **v0.2.0 릴리스** (STEP 06) | 단위 테스트 · 타입 검사 · 빌드 · 레퍼런스 ID | 35/35 · 통과 · 통과 · 통과 |
| | 주요 화면 18개(실제 Engine) · Security & Trust 화면 · 인증·보안 헤더 · 실행 중 무결성 | 문제 0 · 콘솔 오류 0 · 401 거부와 헤더 5개 · 222개 파일 일치 |
| **교육 그림 정확성** (STEP 07-A) | 개념 애니메이션 15개 · 명령 흐름 3개 · 템플릿 흐름 15개 · 실데이터 그림 7개를 공식 문서·명세·소스와 대조 | 오류 16종 수정, 장면 단계 자동 검사(97단계) 겹침·잘림 0 |
| **v0.2.1 릴리스** | 단위 테스트 · 타입 검사 · 빌드 · `security-check` · npm audit · 실제 Engine `e2e:real`(core·vim 제외) | 53/53 · 통과 · 통과 · 73/73 · 취약점 0 · 30/30, 바뀐 화면 34개 문제 0 |
| **v0.3.0 릴리스** | 타입 검사·빌드, 단위 테스트, 실제 Engine, 한·영/라이트·다크, 두 Studio 편집·저장 후 다시 열기 | 통과 · 53/53 · 자원 4종 조회 · Chromium 12개 캡처. [검증 범위](docs/verification/DOCK_DESIGN.md) |

| **v0.3.1 릴리스** | 단위 테스트 · 타입 검사 · 빌드 · npm audit | 165/165 (Node 22·26) · 통과 · 통과 · 취약점 0 |
| | 가짜 Engine: `security-check` · 장애 화면 · 배치·대비 · 로그인과 편집기(Chromium·Firefox) | 79/79 · 63/63 · 78/78 · 28/28 |
| | 로그인 없이 모든 경로를 다른 주소 표기로 요청 | 2,796건 중 열림 0 (v0.3.0은 2,748건 중 662) |
| | 실제 Docker Engine | **미검증**. [남은 검증 계획](docs/verification/V031_INTEGRATION_PLAN.md) |
| **v0.3.2 릴리스** | 단위 테스트 · 타입 검사 · 빌드 · npm audit | 190/190 · 통과 · 통과 · 취약점 0 |
| | Engine 없이: `security-check` | 79개 중 77개 통과. 나머지 2개는 Engine이 있어야 하는 검사이고 v0.3.1에서도 같은 결과 |
| | 실제 Docker Engine · 브라우저 검사 | 릴리스 때는 미검증. 아래 v0.3.3에서 실행 |
| **v0.3.3 릴리스** | 단위 테스트 · 타입 검사 · 빌드 · npm audit | 229/229 · 통과 · 통과 · 취약점 0 |
| | 가짜 Engine(Chromium): 장애 화면 · 배치·대비 · 로그인과 편집기 · 화면 감사 | 63/63 · 78/78 · 14/14 · 1440폭 화면 100개 문제 0 |
| | 실제 Docker Engine 29.10.1(클라우드, Ubuntu 24.04): 기능 감사 · `e2e:real` · `security-check` | 253/254 · 44/45 · 79/79. [통과하지 못한 항목의 이유](docs/TEST_REPORT.md) |
| | Ubuntu 22.04 VM · Firefox · 실제 sudo | **미검증**. [직접 확인할 항목](docs/TO_VERIFY.md) |
| **v0.4.0 릴리스** | 단위 테스트 · 타입 검사 · 빌드 · npm audit · 글자 대비 | 445/445 (Node 22·26) · 통과 · 통과 · 취약점 0 · 408쌍 통과 |
| | 가짜 Engine(Chromium): 장애 화면 · 배치·대비 · 로그인과 편집기 · 화면 감사 | 63/63 · 78/78 · 14/14 · 1440·420폭 화면 100개 문제 0 |
| | 실제 Docker Engine 29.10.2(클라우드, Ubuntu 24.04): 기능 감사 · `e2e:real` · `security-check` | 253/254(12-25에 245/246, 12-26에 화면 구역 8/8) · 47/47(vim 제외) · 79/79. [자세히](docs/TEST_REPORT.md) |
| | **Ubuntu 22.04 VM**, 실제 sudo, Engine 29.10.2: 새 설치(Docker 포함) · v0.3.3에서 업데이트 · 네 디자인과 웹 터미널 · `e2e:real` · `security-check` · 기능 감사 | 통과 · 통과 · 104/104 · 46/46 · 79/79 · 208/210(남은 2개는 다시 돌려 통과). [자세히](docs/TEST_REPORT.md) |
| | Firefox · 레지스트리 로그인 · `daemon.json` 적용 · Docker 중지와 복구 | 릴리스 때는 미검증. 뒤의 두 가지는 아래 v0.4.1에서 실행 |
| **v0.4.1 릴리스** | 단위 테스트 · 타입 검사 · 빌드 · npm audit | 479/479 · 통과 · 통과 · 취약점 0 |
| | 가짜 Engine(Chromium): 장애 화면 · 배치·대비 · 로그인과 편집기 · 화면 감사 | 63/63 · 78/78 · 28/28(Firefox 포함) · 1440·420폭 화면 100개 문제 0 |
| | Ubuntu 22.04 VM, 실제 Engine 29.1.3(docker.io)과 29.10.2(docker-ce): 기능 감사(템플릿 15종 포함) · `e2e:real` · `security-check` | 247/247(처음에 4개는 시험 환경과 검사의 문제로 다시 돌림) · 49/49 · 79/79. [자세히](docs/TEST_REPORT.md) |
| | 실제 sudo: 설치 센터로 설치·제거·다시 설치 · `daemon.json` 적용과 되돌리기 · Docker 중지와 복구 | 통과. [자세히](docs/TEST_REPORT.md) |
| | snap판 Firefox · 로그인이 필요한 레지스트리 · 창이 있는 데스크톱 | **미검증**. [직접 확인할 항목](docs/TO_VERIFY.md) |
| **v0.6.0 실전 수업** | 전용 Docker에서 17단원 281/281 두 번, 저장 기록 재채점 281/281, 단위 시험 723/723 | [회귀·성능·재시험 결과](docs/TEST_REPORT.md) |
| **v0.5.0 릴리스** | 단위 테스트 · 타입 검사 · 빌드 · npm audit | 692/692 · 통과 · 통과 · 높음 0, 보통 1건(DAC가 쓰지 않는 기능). 발행 뒤 같은 라이브러리에 낮음 1건이 더 나옴 |
| | 가짜 Engine: 장애 화면 · 배치·대비 · 로그인과 편집기(Chromium·Firefox) · 화면 감사 | 63/63 · 78/78 · 28/28 · 1440·420폭 화면 100개 문제 0 |
| | Ubuntu 22.04 VM, 실제 Engine 29.1.3(docker.io): **정규 과정의 명령** · 기능 감사(템플릿 15종 포함) · `e2e:real` · `security-check` | 281/281 · 203/203(처음에 하나가 떨어져 고침) · 49/49 · 79/79. [자세히](docs/TEST_REPORT.md) |
| | 기능 감사의 이미지·네트워크·볼륨 정리 구역 · 실제 sudo · 진짜 휴대폰과 프로젝터 | **미검증**(이번 릴리스에서 실행하지 않음). [직접 확인할 항목](docs/TO_VERIFY.md) |

- **실측과 대체 검증을 구분합니다.** root helper를 실제 sudo로 실행하는 경로 가운데 Docker 설치·제거·데이터 삭제와 권한 정리는 v0.4.0에서 버리는 Ubuntu 22.04 VM으로 확인했습니다. `daemon.json` 적용, 서비스 제어, 실제 dockerd 중지는 v0.4.1에서 확인했습니다. 그 전에는 장애를 주입하는 가짜 Engine, 가짜 sudo, 네트워크 없는 컨테이너 안의 실제 root로 확인했고, 이를 실제 호스트 sudo 검증으로 보지 않습니다.
- 재현 방법: `npm test`, `npm run typecheck`, `npm run e2e:real`, `npm run e2e:functional`, `node tests/e2e/security-check.ts`, `bash tests/e2e/helper-root-check.sh`, `scripts/security-scan.sh`

자세한 결과: [테스트 보고서](docs/TEST_REPORT.md) · [UI/UX](docs/ui/README.md) · [기능 감사](docs/verification/FUNCTIONAL_AUDIT.md) · [결함 수정](docs/verification/REMEDIATION_REPORT.md) · [회귀](docs/verification/REGRESSION_REPORT.md)

## Security & Trust

DAC 접속 토큰은 Docker 권한, 즉 그 호스트의 root와 같은 권한입니다. 그래서 제품 자체를 10개 분야에서 검사하고 결과를 공개합니다. 앱의 **기타 → 보안 검증** 화면과 [SECURITY_AND_TRUST.md](docs/SECURITY_AND_TRUST.md)는 같은 기록(`content/security/assurance.json`)에서 나옵니다. 화면은 열 때마다 실행 중인 소스 파일의 SHA-256을 검증 기록(222개)과 릴리스 목록에 대조해, 어느 쪽과 같은지 또는 둘 다 다른지 보여 줍니다. 하나의 보안 점수는 만들지 않습니다.

| 항목 | 값 |
|---|---|
| 검사 일자 · 검증 대상 커밋 | 2026-12-10 · `b7f5d88` |
| 릴리스 v0.2.0과의 관계 | 실행 코드 범위의 차이는 `package.json`·`package-lock.json`의 version 값뿐(`git diff b7f5d88 v0.2.0`로 확인 가능). 검증 기록의 SHA-256 목록(`SHA256SUMS`)은 v0.2.0 파일 기준 |
| 릴리스 v0.6.0과의 관계 | 실습 표본 투영·동시 파일 변경·Engine 대상·의존성을 다시 점검했습니다. [버전별 검증서](docs/SECURITY_AND_TRUST.md) |
| 릴리스 v0.5.0과의 관계 | 정규 과정과 읽기만 하는 확인 조건을 더하고, 공개된 약점이 있는 라이브러리 둘(`ws`, `minimatch`)을 올렸습니다. root 도우미, 로그인, 작업 실행기는 같습니다. v0.5.0 파일 목록과 변경 범위 검사를 따로 기록했습니다. 공통 10개 분야의 외부 스캐너는 다시 실행하지 않았습니다 |
| 릴리스 v0.4.1과의 관계 | 주소 속 비밀번호를 가리는 범위와 관리자 작업의 안내를 고쳤습니다. v0.4.1 파일 목록과 변경 범위 검사를 따로 기록했습니다. 공통 10개 분야의 외부 스캐너는 다시 실행하지 않았습니다 |
| 릴리스 v0.4.0과의 관계 | 2026-12-25에 코드를 다시 점검해 찾은 약점을 고쳤습니다([고친 약점으로 배우기](docs/SECURITY_LESSONS.md)). v0.4.0 파일 목록과 변경 범위 검사를 따로 기록했습니다. 공통 10개 분야의 외부 스캐너는 다시 실행하지 않았습니다 |
| 릴리스 v0.3.3과의 관계 | 보안 문제 2건(SEC-24·25)을 고쳤습니다. v0.3.3 파일 목록과 변경 범위 검사를 따로 기록했습니다. 공통 10개 분야의 외부 스캐너는 다시 실행하지 않았습니다 |
| 릴리스 v0.3.2와의 관계 | 보안 문제 6건(SEC-18~23)을 고쳤습니다. v0.3.2 파일 목록과 변경 범위 검사를 따로 기록했습니다. 공통 10개 분야의 외부 스캐너는 다시 실행하지 않았습니다 |
| 릴리스 v0.3.1과의 관계 | 로그인 우회와 쿠키를 통한 토큰 유출을 고쳤습니다. v0.3.1 파일 목록과 변경 범위 검사를 따로 기록했습니다. 공통 10개 분야의 외부 스캐너는 다시 실행하지 않았습니다 |
| 릴리스 v0.3.0과의 관계 | v0.3.0 파일 목록과 이번 회귀 검사를 별도 기록했습니다. 공통 10개 분야 검사의 기준 커밋은 그대로입니다. |
| 과거 v0.2.1 검증 | 교육 그림·문구와 보안 검증 화면의 릴리스 무결성 표시가 바뀌었습니다. 서버 코드 중 바뀐 것은 이 표시용 `apps/server/lib/assurance.ts`뿐이고, root helper·설치 스크립트·Action·의존성은 같습니다. 위 10개 분야 결과는 다시 실행하지 않았고 `b7f5d88` 기준입니다. v0.2.1에서 실행한 변경 범위 검사와 v0.2.1 파일의 SHA-256 목록(`RELEASE-SHA256SUMS`)은 따로 기록했습니다 |
| 판정 | **조건부**: 로컬(127.0.0.1) 단일 사용자 도구로 사용 가능. 실제 sudo 경로가 BLOCKED라 정식 배포 판정은 하지 않음 |
| 미해결 중대 위험 | v0.5.0에서 확인된 것 0건. **정정**: 2026-12-10 기록의 "0건"은 틀렸습니다. 당시 검사가 로그인 우회를 찾지 못했습니다 |

| ID | 분야 | 도구 | 결과 |
|---|---|---|---|
| 01 | SAST | Semgrep 1.188.0, ShellCheck 0.12.0, Bandit 1.9.4 | PASS |
| 02 | SCA | npm audit (npm 11.21.3), Trivy 0.77.0 | PASS |
| 03 | Secret | Gitleaks 8.30.1, Trivy secret | PASS |
| 04 | DAST | OWASP ZAP 2.17.1 | ACCEPTED RISK (CSP `style-src 'unsafe-inline'`) |
| 05 | Malware | ClamAV 1.5.5 | PASS |
| 06 | Network | TShark 4.6.10 | PASS |
| 07 | Behavior | strace 5.16 | PASS |
| 08 | Integrity | sha256sum, npm audit signatures | PASS |
| 09 | Input validation | security-check, Vitest | PASS |
| 10 | Access control | security-check, helper 실제 root 검사 | ACCEPTED RISK (NOPASSWD helper 등). v0.3.1에서 로그인 우회 수정 |

DAC 특화 검사 17개: PASS 12 · MITIGATED 1 · ACCEPTED RISK 2 · BLOCKED 2. 발견 사항 18건 중 15건(Medium 4 · Low 9 · Info 2)을 고치고 같은 방법으로 다시 확인했고, 3건은 오탐입니다.

### v0.6.0 보안 업데이트

지원하지 않는 원격 context를 선택했을 때 이전 로컬 Engine에서 작업하지 않습니다. 외부 파일 덮어쓰기도 마지막으로 확인한 해시가 필요합니다. 새 비교 요청은 인증된 사용자가 고정한 실습 주소에만 전송하고 응답 본문은 알려진 표본만 보여 줍니다. 정적 파일 서버가 쓰는 glob을 갱신했습니다.

### v0.5.0 보안 업데이트

WebSocket 라이브러리 `ws`에 메모리를 많이 쓰게 하거나 서버를 멈추게 하는 약점이 공개되어 고친 판으로 올렸습니다(`npm audit`, 2026-12-31). DAC의 WebSocket은 로그인한 뒤에만 열리고 `127.0.0.1`에만 있어, 로그인하지 않은 사람은 쓸 수 없습니다.

### v0.4.1 보안 업데이트

주소 속 비밀번호에 `@`가 그대로 들어 있으면 `@` 뒤쪽이 작업 기록에 남던 문제를 고쳤습니다(v0.4.0 이하). 이미 저장된 기록은 바뀌지 않습니다. 그런 주소를 쓴 적이 있다면 그 비밀번호를 바꾸세요. 나머지 변경은 [CHANGELOG](CHANGELOG.md)에 있습니다.

### v0.4.0 보안 업데이트

v0.3.3의 코드를 다시 읽어 찾은 약점을 고쳤습니다. 대부분은 이미지의 라벨, 받은 프로젝트의 파일, 컨테이너가 마운트한 폴더, 컨테이너의 출력처럼 **남이 쓴 것을 그대로 믿은** 문제입니다. 무엇이 문제였고, 어떻게 재현하고 고쳤는지는 [고친 약점으로 배우기](docs/SECURITY_LESSONS.md)에 하나씩 적었습니다.

- **v0.4.0으로 업데이트하세요.** 특히 직접 만들지 않은 이미지나 프로젝트를 실행한다면 필요합니다.
- 비밀번호 없는 helper를 설치했다면 새 폴더에서 `sudo ./privileged/setup-helper.sh`를 다시 실행하세요.

### v0.3.3 보안 업데이트

| 문제 | 해당 버전 | 심각도 | 조건과 영향 |
|---|---|---|---|
| 출력이 아주 많으면 DAC가 메모리를 계속 쓰거나 멈춤 | v0.2.0~v0.3.2 | 중간 | DAC에서 출력이 끝없이 나오는 컨테이너나 명령을 실행하거나 볼 때. 컨테이너와 Docker Engine은 영향받지 않음 |
| 나뉘어 도착한 비밀 값의 뒷부분이 작업 기록에 남음 | v0.2.0~v0.3.2 | 낮음 | 명령이 비밀 값을 출력하고 그 출력이 값 중간에서 나뉠 때 |

- **v0.3.3 이상으로 업데이트하세요.** v0.3.2에서 토큰을 이미 바꿨다면 다시 바꿀 필요는 없습니다.
- 긴 로그는 처음과 끝을 남기고 가운데를 뺍니다. 뺀 글자 수를 그 자리와 화면에 표시합니다.

### v0.3.2 보안 업데이트

| 문제 | 해당 버전 | 심각도 | 조건과 영향 |
|---|---|---|---|
| 접속 토큰이 프로세스 목록에 보임 | v0.2.0~v0.3.1 | 높음 | 데스크톱에서 `run.sh`로 켜면 같은 컴퓨터의 다른 사용자가 토큰을 읽고 Docker 권한, 즉 호스트 root와 같은 권한을 얻을 수 있음 |
| 이미지 라벨의 원격 Compose 파일 실행 | v0.2.0~v0.3.1 | 중간 | 그 이미지를 실행하고, 만들지 않은 프로젝트에서 up을 눌러야 함 |
| 라벨이 정규식으로 쓰임 | v0.2.0~v0.3.1 | 중간 | 그 라벨이 있는 컨테이너가 있으면 구성도가 깨지거나 서버가 멈춤 |

- **v0.3.2 이상으로 업데이트하고 접속 토큰을 바꾸세요.** 이번에는 토큰이 자동으로 바뀌지 않습니다. DAC를 끄고 [토큰 재설정](docs/STUDENT_INSTALL_KO.md#관리자-토큰-재설정)을 한 번 하면 이전 토큰과 모든 브라우저의 접속이 끊깁니다.
- 여러 사람이 쓰는 컴퓨터에서 실행했다면 모르는 컨테이너·이미지와 작업 기록을 확인하세요.
- 작업 기록에 비밀 값을 넣은 적이 있다면 그 비밀번호를 바꾸는 편이 안전합니다. 이미 저장된 기록은 업데이트해도 그대로입니다.
- 낮음 3건을 포함한 전체 목록은 [CHANGELOG](CHANGELOG.md)에 있습니다.

### v0.3.1 보안 업데이트

| 문제 | 해당 버전 | 심각도 | 조건과 영향 |
|---|---|---|---|
| 로그인 우회 | v0.2.0, v0.2.1, v0.3.0 | **치명적** | DAC 포트에 접속할 수 있는 프로그램이나 같은 컴퓨터의 다른 사용자가 토큰 없이 API와 웹 터미널을 사용. Docker 권한, 즉 호스트 root와 같은 권한을 얻을 수 있음 |
| 쿠키로 접속 토큰 유출 | v0.2.0, v0.2.1, v0.3.0 | 높음 | 같은 브라우저로 127.0.0.1의 다른 포트(실습 컨테이너의 웹 화면)를 열면 그 프로그램이 토큰을 받음 |

- **v0.3.1 이상으로 업데이트하세요.** v0.3.0 이하에서 쓰던 토큰은 첫 실행 때 자동으로 바뀌므로 새 접속 주소를 한 번 열어야 합니다.
- 바로 업데이트할 수 없다면 DAC를 종료해 두세요. 설정만으로 막는 방법은 없습니다.
- 이전 버전을 여러 사람이 쓰는 컴퓨터에서 실행했거나 `DAC_HOST`로 외부에 열었다면, 모르는 컨테이너·이미지와 작업 기록을 확인하세요. 우회한 요청은 별도로 기록되지 않습니다.

**사용자 판단이 필요한 위험 (ACCEPTED RISK)**: 아래는 개발 과정에서 근거와 함께 받아들인 위험입니다. 최종 수용 여부는 사용 환경을 아는 운영자가 판단해야 합니다.

- **NOPASSWD helper**: 선택 설치입니다. 켜면 그 사용자의 모든 프로세스가 비밀번호 없이 helper의 root 고정 작업을 부를 수 있어 사실상 root와 같습니다. 여러 사람이 쓰는 호스트에서는 설치하지 마세요.
- **파일 저장의 검사-쓰기 경쟁 조건**: 악용하려면 프로젝트 폴더에 이미 쓸 수 있어야 하고, 영향은 DAC 실행 사용자 권한 안의 파일로 한정됩니다. 신뢰하지 않는 컨테이너에 프로젝트 폴더를 쓰기 가능하게 마운트하지 마세요.
- **빌드 API의 프로젝트 밖 컨텍스트**: v0.3.1에서 막았습니다.
- 로그인 링크의 토큰(1년짜리 쿠키는 v0.3.1에서 없앰), `DAC_HOST`로 127.0.0.1 밖 노출(평문 HTTP), CSP 인라인 스타일, java-tomcat 템플릿의 root 실행.

**검증하지 못한 항목**: 실제 dockerd 중지·복구, 실제 `daemon.json` 적용·복원, Docker Hub 계정 로그인·push, 템플릿 베이스 이미지의 취약점, 작업 실행·sudo·WebSocket 경로의 퍼징, Chromium 이외 브라우저. 전체 목록은 [Security & Trust](docs/SECURITY_AND_TRUST.md)와 [알려진 제한](docs/KNOWN_ISSUES.md)에 있습니다.

## 개발 진행도

| STEP | 단계 | 상태 |
|---|---|---|
| 01 | Core Product Development | Completed |
| 02 | Development Environment | Completed |
| 03 | Enterprise UI/UX Redesign | Completed |
| 04 | Deep Functional Audit & Remediation | Completed — limitations documented |
| 05 | Security Assurance & Trust Center | Completed — limitations documented |
| 01–06 | Stable Baseline Release ([v0.2.0](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.2.0)) | Completed (v0.2.0) |
| 07-A | Technical Accuracy & Visualization Assurance ([v0.2.1](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.2.1)) | Completed (v0.2.1) — 미검증 항목은 [테스트 보고서](docs/TEST_REPORT.md) §11·§12 |
| 07-A+ | 정규 과정 실시간 비교·재동기화·3분 진단 | v0.6.0 · [수업 안내](docs/COURSE.md) |
| 07-A+ | Security & Stability Update ([v0.3.1](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.3.1)) | Released — **실제 Engine 검증 전** |
| 07-A+ | Security Update ([v0.3.2](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.3.2)) | Released |
| 07-A+ | Security & Stability Update ([v0.3.3](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.3.3)) | Released — 클라우드의 실제 Engine에서 자동 검사 |
| 07-A+ | 보안 점검, 네 가지 디자인, 새 마스코트 ([v0.4.0](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.4.0), [약점 기록](docs/SECURITY_LESSONS.md)) | Released — 클라우드의 실제 Engine과 Ubuntu 22.04 VM에서 검사 |
| 07-A+ | 수업 리허설에서 찾은 문제 수정 ([v0.4.1](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.4.1), [리허설](docs/CLASS_REHEARSAL.md)) | Released — Ubuntu 22.04의 실제 Engine과 실제 sudo로 검사 |
| 07-A+ | 정규 과정 17개 단원 ([v0.5.0](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.5.0), [만든 과정](docs/COURSE.md)) | Released — 단원의 명령 281개를 Ubuntu 22.04의 실제 Engine에서 실측 |
| — | v0.3.1~v0.5.0 Ubuntu 22.04 VM 통합 검증 ([계획](docs/verification/V031_INTEGRATION_PLAN.md)) | 새 설치, 업데이트, 자동 검사 끝(v0.4.0). 서비스 제어, `daemon.json`, 모든 템플릿 끝(v0.4.1). 데스크톱 통합은 후속 확인 |
| 07-A+ | 실전 수업과 외부 변경 관찰 ([v0.6.0](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.6.0)) | [실시간 수업 비교](docs/COURSE.md#실시간-시연) · [검증 범위와 한계](docs/TEST_REPORT.md) |
| 07-B | Real Classroom Validation | Planned |
| 08 | Targeted Educational Enhancement | Planned |
| 09 | Final Educational & Functional Regression | Planned |
| 10 | Educational Product Release | Planned |

v0.5.0은 정규 과정을 넣은 버전, v0.4.1은 수업을 미리 해 보고 찾은 문제를 고친 버전, v0.4.0은 남이 쓴 파일·라벨·출력을 믿던 곳을 고치고 네 가지 디자인을 넣은 버전, v0.3.3은 출력이 아주 많을 때의 메모리 문제를 고친 보안·안정화 버전, v0.3.2는 접속 토큰 노출을 고친 보안 버전, v0.3.1은 로그인 우회를 고친 보안·안정화 버전이고, v0.3.0은 공통 디자인 시스템과 Dock을 적용한 버전입니다. 실제 수업의 개선 요구는 [수업 피드백](docs/CLASSROOM_FEEDBACK.md)에 모읍니다.

## 빠른 시작

**필요한 것:** Ubuntu 22.04 또는 24.04 amd64, 일반 사용자 계정, `git`·`curl`·CA 인증서, 설치 때의 인터넷 연결. v0.3.0까지의 실제 Engine 검증은 Ubuntu 22.04.5 · Docker Engine 29.10.1 · Chromium에서 했습니다. v0.3.3은 Ubuntu 24.04, v0.4.0은 Ubuntu 24.04와 22.04.5에서 Docker Engine 29.10 · Chromium으로 확인했습니다. v0.4.1은 Ubuntu 22.04.5에서 Docker Engine 29.1.3(Ubuntu의 `docker.io`)과 29.10.2(Docker 공식 저장소)로, v0.5.0은 Ubuntu 22.04.5에서 Docker Engine 29.1.3으로 확인했습니다.

```bash
sudo apt update
sudo apt install -y git curl ca-certificates libatomic1
git clone --branch v0.6.0 https://github.com/hacknyang-back/Docker-Administration-Center-DAC.git
cd Docker-Administration-Center-DAC
git -c alias.gate='!sh memory/gate.sh' gate start
./install.sh
./run.sh
```

- `--branch v0.6.0`은 현재 릴리스를 받습니다. 빼면 최신 `master`를 받습니다. **v0.3.0 이하는 로그인 우회가 있으므로 설치하지 마세요.**
- [Release](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.6.0)의 소스 번들로도 설치할 수 있습니다. 번들과 SHA256SUMS를 함께 받은 폴더에서 `sha256sum -c SHA256SUMS`로 파일이 손상·변경되지 않았는지 확인하세요. SHA-256은 무결성 확인용이며 배포자를 증명하는 서명이 아닙니다. 이 릴리스는 서명되지 않았습니다.
- `install.sh`는 Node.js 22.18 이상과 npm을 사용합니다. Node가 없거나 오래됐다면 사용자 홈에 nvm(설치 스크립트 SHA-256 확인)과 Node.js LTS를 설치하고, 의존성 설치와 웹 빌드를 진행합니다.
- **Docker가 없어도** 웹과 학습 콘텐츠는 열립니다. Docker는 DAC의 **설치 센터**에서 공식 APT 저장소 방식으로 설치할 수 있습니다. 관리 기능에는 Docker Engine·CLI와 소켓 접근 권한이, Compose와 빌드 기능에는 해당 CLI 플러그인이 필요합니다.
- 실행은 터미널의 전경 프로세스입니다. 종료는 실행 중인 터미널에서 `Ctrl+C`.

| 하고 싶은 일 | 명령 (저장소 폴더에서) |
| --- | --- |
| 실행 (브라우저 자동 열기) | `./run.sh` |
| 브라우저를 열지 않고 실행 | `./run.sh --no-browser` |
| 다른 포트로 실행 | `./run.sh --port 8012` |
| Docker 없이 데모로 둘러보기 | `npm run mock` → 출력된 `http://127.0.0.1:7481/?token=…` 주소 (가짜 Engine 데이터) |

| 경로 | 내용 |
| --- | --- |
| `~/dac-workspace` | 프로젝트·템플릿 작업 폴더 |
| `~/.local/share/dac/token` | 접속 토큰 (권한 600) |
| `~/.local/share/dac/dac.db` | 작업 기록·설정 (SQLite) |

## 기존 설치 업데이트

DAC 작업이 끝난 뒤 DAC를 종료하고 데이터와 프로젝트 폴더를 백업합니다. 새 태그는 별도 디렉터리에 설치하고 같은 사용자·데이터 경로·포트로 실행하세요. [업데이트와 복구 절차](docs/STUDENT_INSTALL_KO.md#기존-설치-업데이트와-복구)

## 접속과 인증

DAC에는 **관리자 아이디·비밀번호 로그인 화면이 없습니다.** 대신 처음 실행할 때 무작위 **접속 토큰**(32바이트, 16진수 64자)을 만들어 `~/.local/share/dac/token`에 저장하고, 이후 실행에서도 같은 토큰을 사용합니다.

1. `./run.sh`를 실행하면 터미널에 아래와 같은 줄이 출력됩니다.
   ```text
   관리자 접속 주소 (토큰 포함): http://127.0.0.1:8002/?token=<64자 토큰>
   ```
2. 이 주소 **전체**를 브라우저에서 엽니다. 데스크톱 세션에서는 `./run.sh`가 자동으로 엽니다.
3. 토큰이 맞으면 DAC가 이 브라우저용 세션 키를 만들고 토큰이 없는 주소로 이동합니다. 쿠키는 쓰지 않으므로 실습 컨테이너의 웹 화면(다른 포트)으로 접속 정보가 전송되지 않습니다. 이후 같은 브라우저에서는 `http://127.0.0.1:8002`만 열어도 됩니다.

- 토큰이 없거나 틀리면 화면은 열려도 `/api`·`/ws` 요청이 `401`로 거부됩니다. 터미널에 출력된 주소로 다시 여세요.
- **sudo 비밀번호는 DAC 로그인과 별개입니다.** Docker 설치, `daemon.json` 적용처럼 root가 필요한 작업에서만 확인 창에 입력하며, 그 작업 한 번에만 쓰고 저장·기록하지 않습니다.
- **로그아웃**은 설정 화면에서 합니다. 30일 동안 쓰지 않아도 접속이 끝나며, 접속 주소를 다시 열면 됩니다.
- DAC 포트(기본 8002)를 실습 컨테이너의 포트로 쓰지 마세요. 브라우저가 DAC와 같은 사이트로 봅니다.
- **토큰을 잊었다면** 실행 중인 터미널의 주소를 다시 보거나 DAC를 재시작해 출력합니다.
- **토큰을 바꾸려면** DAC를 종료한 뒤 토큰 파일을 옮기고 다시 실행합니다. 새 토큰이 만들어지고 이전 토큰과 모든 브라우저의 접속이 끊깁니다. 자세한 명령은 [토큰 재설정 절차](docs/STUDENT_INSTALL_KO.md#관리자-토큰-재설정)에 있습니다.
- 토큰이 포함된 주소와 토큰 파일은 Docker(= root)를 제어할 수 있는 열쇠입니다. 메신저·저장소·화면 공유에 노출하지 마세요.

### 내 PC 브라우저에서 접속하기

DAC는 `127.0.0.1`에만 열려 있으므로 VM 밖에서는 **SSH 포트 전달**로 접속합니다. 내 PC의 터미널에서 실행한 뒤, VM 터미널에 출력된 `http://127.0.0.1:8002/?token=…` 주소를 내 PC 브라우저에서 엽니다.

```bash
ssh -N -L 8002:127.0.0.1:8002 VM_USER@VM_IP
```

VM IP 확인부터 브라우저 접속까지의 과정은 [학생용 설치 가이드](docs/STUDENT_INSTALL_KO.md)에 있습니다.

## 사용 범위와 주의

- 한 사람의 전용 Ubuntu VM에서 쓰는 로컬 도구입니다. `127.0.0.1`에만 바인딩하고, 웹·API로는 바인딩 주소를 바꿀 수 없습니다.
- `prune`, 강제 삭제, 실습 초기화, `down --volumes`, 볼륨 복원은 기존 데이터에 영향을 줄 수 있습니다. 대상과 Engine을 확인한 뒤 실행하세요. DAC가 만든 실습 자원에는 `com.hacknyang.dac.managed=true` 라벨이 붙습니다.
- 학습 설명의 공식 문서 링크는 검증된 `content/references.yaml`에서만 가져옵니다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [학생용 설치 가이드](docs/STUDENT_INSTALL_KO.md) | 설치, SSH 포트 전달, 토큰 인증과 재설정 |
| [로드맵](docs/ROADMAP.md) · [개발 기록](docs/DEVELOPMENT_LOG.md) | 어디까지 왔고 다음은 무엇인지, 무엇을 왜 정했는지 |
| [고친 약점으로 배우기](docs/SECURITY_LESSONS.md) | 2026-12-25 점검에서 찾은 약점을 어떻게 찾고 고쳤는지 |
| [정규 과정을 어떻게 만들고 확인했나](docs/COURSE.md) | 17개 단원의 조사, 실측, 화면 확인, 틀렸다가 고친 것 |
| [아키텍처](docs/ARCHITECTURE.md) | 서버·웹·Action Registry·helper 구조 |
| [테스트 보고서](docs/TEST_REPORT.md) · [알려진 제한](docs/KNOWN_ISSUES.md) | 실측·가짜 Engine·미검증 구분, 남은 과제 |
| [직접 확인할 항목](docs/TO_VERIFY.md) | v0.6.0 실측 이후에도 남은 확인 항목 |
| [v0.3.1 통합 검증 계획](docs/verification/V031_INTEGRATION_PLAN.md) · [인수인계](NEXT.md) · [위험 8건](docs/verification/RISK_REVIEW_V031.md) | 실제 Engine에서 남은 검증과 순서 |
| [네 가지 디자인](docs/verification/HSF_DESIGN.md) · [v0.3.0 디자인과 검증](docs/verification/DOCK_DESIGN.md) | HSF 1.3.0 적용, 마스코트의 출처, 검증 범위 |
| [UI/UX 개편](docs/ui/README.md) | 전후 캡처, 전 화면 감사, 상호작용 검사 |
| [기능 감사](docs/verification/FUNCTIONAL_AUDIT.md) · [수정](docs/verification/REMEDIATION_REPORT.md) · [회귀](docs/verification/REGRESSION_REPORT.md) | 실제 Engine 기능 102개 감사, 결함 36건 수정 기록 |
| [Security & Trust](docs/SECURITY_AND_TRUST.md) · [보안 검증 상세 보고서](docs/SECURITY_ASSURANCE_REPORT.md) | 10개 분야 보안 검사, 수정·재검사, 받아들인 위험과 미검증 항목 |
| [교육 콘텐츠 검증](docs/CONTENT_VERIFICATION.md) · [레퍼런스 매핑](docs/REFERENCE_MAPPING.md) | 학습 콘텐츠·그림·애니메이션과 공식 문서 대응 |
| [수업 피드백](docs/CLASSROOM_FEEDBACK.md) | 실제 강의에서 모으는 개선 요구와 향후 검토 대상 |
| [프로젝트 상태](PROJECT_STATUS.md) · [변경 이력](CHANGELOG.md) | 구현 현황과 버전 기록 |

## 라이선스

코드와 글은 [Apache License 2.0](LICENSE)입니다. HackNyang 이름과 고양이 그림은 그 라이선스에 들어 있지 않습니다. 함께 든 부품과 설치할 때 받는 부품의 라이선스는 [NOTICE](NOTICE)에 있습니다.

<div align="center">
  <sub>Product design by HackNyang · Docker 및 Docker 로고는 Docker, Inc.의 상표입니다. HackNyang DAC Dock은 Docker, Inc.와 제휴하지 않은 독립 프로젝트이며 독(Dock)은 HackNyang DAC의 마스코트입니다.</sub>
</div>
