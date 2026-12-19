# Docker Administration Center (DAC) — 전체 제품 설계 및 개발 요구사항

> 문서 버전: **v2.0** (기존 REQUIREMENTS.md v1을 Docker 공식 문서 조사 결과로 보완·통합한 최종본)
> 공식 문서 조사 기준일: **2026-12-05**
> Product Design: **HackNyang**
> 대표 색상: **Dock Cyan `#0CBBCE`** (v0.3.0에서 HackNyang 공통 디자인을 적용하며 Docker Blue `#2496ED`를 대체. 이 문서 본문의 `#2496ED`는 최초 요구사항 기록)
> 대상 독자: 이 문서를 읽고 바로 개발을 시작하는 Claude Code CLI 및 개발자

---

## 0. 이 문서를 읽는 방법

### 0.1 문서의 성격

이 문서는 DAC의 제품 철학, 기능 범위, 기술 구조, 교육 콘텐츠, 검증 기준을 하나로 통합한 **최종 개발 요구사항**이다.

v1의 제품 철학과 기능 범위는 모두 유지한다. v2에서는 Docker 공식 문서를 직접 조사하여 다음을 보완했다.

- Docker Engine 및 Compose의 전체 기술 구조와 최신 상태(Engine 29.x, Compose v5.x, containerd image store 기본화 등)
- 공식 Ubuntu 설치 절차의 정확한 명령어(deb822 형식의 `docker.sources` 포함)
- 누락되었던 주요 Docker 기능(Compose Watch, include, 다중 Compose 파일 병합, Build Checks, Bake, Attestation, Context, 로깅 드라이버, 방화벽 연동, 자원 정리 등)
- 실행 구조, 권한 모델, Docker 연동 계층, 데이터 모델, 디렉터리 구조 등 **개발 구조 및 유지보수성**
- Easy Center 및 Learning Center의 교육 데이터 구조와 단계별 검증 방식
- HackNyang 브랜드의 디자인 토큰과 접근성 기준

### 0.2 표기 규칙

| 표기 | 의미 |
|---|---|
| **[필수]** | v1.0 출시 전에 반드시 구현하고 검증한다 |
| **[권장]** | v1.0에 포함하는 것을 목표로 하되 일정상 다음 버전으로 미룰 수 있다 |
| **[선택]** | 환경이 지원할 때만 활성화하거나 소개 수준으로 제공한다 |
| **[버전 의존]** | 설치된 Docker/Compose/Buildx 버전에 따라 지원 여부가 달라진다. 실제 환경을 감지하여 표시한다 |
| **[공식]** | Docker 공식 문서에서 확인한 내용 |
| **[실측]** | 실제 VM 환경에서 실행하여 확인해야 하는 내용 |

### 0.3 공식 문서 조사 스냅샷 (2026-12-05 기준)

아래 값은 v2 작성 시점에 공식 문서에서 확인한 값이다. **코드에 하드코딩하지 않는다.** DAC는 실행 시점에 실제 환경에서 값을 읽고, 이 표는 문서와 콘텐츠 검증의 기준점으로만 사용한다.

| 항목 | 확인 내용 | 출처 |
|---|---|---|
| Docker Engine 최신 릴리스 | 29.10.1 (2026-11-24, 보안 릴리스) | https://docs.docker.com/engine/release-notes/ |
| Engine API 최신 버전 | 1.57 (Engine 29.10부터) | https://docs.docker.com/reference/api/engine/ |
| Engine API 최소 지원 버전 | 1.40 (Engine 29.3.0에서 1.44 → 1.40으로 하향) | https://docs.docker.com/engine/release-notes/ |
| Docker Compose 최신 릴리스 | v5.8.0 (2026-11-17) | https://github.com/docker/compose/releases (Compose 릴리스 노트 링크가 이 주소로 연결됨) |
| Ubuntu 지원 버전 | 26.10, 26.04 LTS, 24.04 LTS, **22.04 LTS(Jammy)** | https://docs.docker.com/engine/install/ubuntu/ |
| APT 저장소 설정 형식 | deb822 형식 `/etc/apt/sources.list.d/docker.sources` | https://docs.docker.com/engine/install/ubuntu/ |
| 설치 패키지 | `docker-ce` `docker-ce-cli` `containerd.io` `docker-buildx-plugin` `docker-compose-plugin` | https://docs.docker.com/engine/install/ubuntu/ |
| 이미지 저장소 기본값 | Engine 29.0 이상 **신규 설치 시 containerd image store가 기본** (snapshotter `overlayfs`) | https://docs.docker.com/engine/storage/containerd/ |
| Docker Desktop for Linux | KVM 필요, **중첩 가상화(nested virtualization) 환경은 지원하지 않음** | https://docs.docker.com/desktop/setup/install/linux/ |
| Docker Hub Pull 제한 | 비인증 100회/6시간(IPv4 주소 또는 IPv6 /64 단위), Personal 인증 200회/6시간 | https://docs.docker.com/docker-hub/usage/ |
| Build Checks | Dockerfile 1.8부터, Buildx 0.15.0 이상, `docker build --check` | https://docs.docker.com/build/checks/ |
| 방화벽 백엔드 | iptables 기본, nftables 백엔드는 experimental (`firewall-backend` 옵션) | https://docs.docker.com/engine/network/packet-filtering-firewalls/ |
| Compose 파일 형식 | Compose Specification이 최신 권장 형식. `jobs` 최상위 요소는 Experimental | https://docs.docker.com/reference/compose-file/ |

> 개발을 시작할 때 Claude Code는 위 출처를 다시 열어 값이 바뀌었는지 확인하고, 바뀐 경우 `docs/REFERENCE_MAPPING.md`와 `docs/CONTENT_VERIFICATION.md`에 기록한다.

### 0.4 v1 대비 주요 변경 요약

| 영역 | v2 보완 내용 |
|---|---|
| 개발 구조 | 실행 구조, 권한 모델(Privileged Helper), Docker Adapter 계층, Action Registry, 데이터 저장, 디렉터리 구조를 명시 (5장) |
| Installation Center | 공식 명령어 전체, 사전 점검(디스크·네트워크·시간·충돌 패키지), 단계별 재시도, 설치 후 docker 그룹 재로그인 처리, Desktop 미지원 사유 진단 (7장) |
| Engine 구조 | containerd image store 기본화 반영, snapshotter와 storage driver 구분, `/var/lib/containerd` 데이터 위치 반영 |
| Engine 설정·보안 | daemon.json 편집기, 로깅 드라이버, live-restore, 방화벽(DOCKER-USER, ufw 우회), docker 그룹 보안 경고, Rootless 진단을 독립 메뉴로 신설 (17장) |
| Dockerfile Studio | 지시사항 18종(MAINTAINER deprecated 표시), 파서 지시문(syntax/escape/check), RUN --mount, COPY --link/--exclude/--parents, heredoc, Build Checks 21개 규칙 연동 (11장) |
| Build Center | Builder/Driver 구조, 캐시 백엔드와 exporter, attestation(SBOM/provenance), Bake, 빌드 메타데이터 및 빌드 이력, 멀티 플랫폼(QEMU) 진단 (12장) |
| Compose Studio | Compose Spec 전체 최상위 요소, Watch, include, 다중 파일 병합, profiles, 보간·`.env` 우선순위, fragments/extensions, depends_on 조건, `--wait`, config-hash 기반 변경 감지 (16장) |
| 시각화 | "개념 애니메이션"과 "실제 환경 반영" 시각화를 데이터 구조로 분리, 장면(Scene) 정의 방식 명시 (22장) |
| Easy Center | 장(Chapter) 단위 재구성, 단계별 사전 조건·검증 조건·초기화 정의, DAC 실습 자원 라벨링 (19장) |
| Learning Center | 콘텐츠 스키마, 레퍼런스 메타데이터, 모듈 목록 확장 (21장) |
| 브랜드 | 로고 SVG 재작성, 디자인 토큰, `#2496ED` 사용 시 명도 대비 규칙 (23장) |
| 검증 | 자동 테스트/공식 문서 검증/실제 환경 검증 3단계 매트릭스, VMware 스냅샷 활용 (27장) |

---

## 1. 프로젝트 개요

제품명: Docker Administration Center

약칭: DAC

Product Design: HackNyang

개발 목표: Docker 공식 기술 문서를 기반으로 Docker 설치, 관리, 이미지 빌드, 애플리케이션 배포, 운영, 시각화 및 교육을 하나의 GUI에서 경험할 수 있는 교육용 소프트웨어를 개발한다.

DAC는 HackNyang 제품군의 세 번째 개발 제품이다.

기존 제품:

- LAC — Linux Administration Center (브랜드 색상 `#34B982`)
- KSC — Kali Security Center (브랜드 색상 `#815BD5`)

DAC는 Docker 전용 제품으로 독립적으로 작동하며, 기존 제품에서 확보한 개발 및 교육 경험을 적극적으로 반영한다.

단순한 Docker 관리 프로그램을 만드는 것이 아니라 Docker를 처음 배우는 사람부터 실제 Docker 환경을 운영하는 사람까지 활용할 수 있는 전문적인 교육 및 관리 소프트웨어를 개발한다.

### 1.1 개발 및 실행 환경

| 항목 | 값 |
|---|---|
| 가상화 | VMware 기반 Linux VM |
| 운영체제 | Ubuntu 22.04 LTS (Jammy Jellyfish), 64-bit |
| 예상 아키텍처 | amd64 (x86_64). 실제 값은 `dpkg --print-architecture`로 확인 |
| 프로젝트 경로 | `~/docker-admin-center` |
| 초기 상태 | **Docker가 설치되지 않은 상태** |
| 핵심 검증 목표 | DAC Installation Center에서 공식 APT 저장소 방식으로 Docker를 실제 설치하고 검증 |

개발 시작 시 Claude Code는 다음을 먼저 확인하고 `PROJECT_STATUS.md`에 기록한다.

```bash
cat /etc/os-release
uname -a
dpkg --print-architecture
nproc; free -h; df -h / /var
systemctl --version | head -1
command -v docker || echo "docker: not installed"
command -v node npm python3 git curl
pwd   # ~/docker-admin-center 여부
```

### 1.2 Ubuntu 22.04 환경에서 미리 알아야 할 사항

- Ubuntu 22.04의 코드네임은 `jammy`이며 공식 문서의 저장소 설정 명령은 `/etc/os-release`의 `UBUNTU_CODENAME`을 자동으로 사용한다.
- Ubuntu 기본 저장소의 `docker.io`, `docker-compose`, `docker-compose-v2`, `docker-doc`, `podman-docker`, `containerd`, `runc`는 공식 Docker 패키지와 충돌할 수 있으므로 설치 전에 확인한다. [공식]
- Docker Engine 29 신규 설치에서는 containerd image store가 기본이므로 이미지 데이터가 `/var/lib/docker`뿐 아니라 `/var/lib/containerd`에도 저장된다. 디스크 사용량, 제거, 시각화 모두 이를 반영한다. [공식]
- VMware VM 안에서는 Docker Desktop for Linux가 요구하는 KVM을 중첩 가상화로만 쓸 수 있고, Docker는 중첩 가상화 환경의 Desktop을 지원하지 않는다. DAC는 이 환경에서 Docker Engine 직접 설치를 기본 경로로 삼는다. [공식]
- VMware 스냅샷을 활용하면 "Docker 미설치 상태"를 반복 재현할 수 있다. 설치 기능 검증 전에 스냅샷을 만들도록 `docs/USER_ACTIONS.md`에 안내한다.

---

## 2. 제품 철학

DAC의 핵심 가치는 다음과 같다.

- Convenience — 복잡한 Docker 명령어를 편리하게 실행
- Discovery — 몰랐던 Docker 기능과 기술 발견
- Experience — 실제 Docker 기능 체험
- Education — 실행 과정에서 자연스럽게 학습
- Visualization — 내부 구조 및 기술 원리의 직관적 이해
- Expertise — 실제 개발 및 운영에 필요한 전문 기능
- Verification — 명령어와 실제 실행 결과를 통한 검증

프로젝트 주제에서 강조하는 **재미, 편의성, 발견, 체험, 학습성, 시각화**는 위 가치의 사용자 관점 표현이다. 모든 화면은 이 여섯 가지 중 최소 두 가지 이상을 분명히 제공해야 한다.

사용자가 Docker 이론을 충분히 공부해야 프로그램을 사용할 수 있도록 만드는 것이 아니라, DAC를 사용하면서 자연스럽게 Docker를 이해하게 만드는 것이 목적이다.

사용자 경험의 기본 흐름은 다음과 같다.

**흥미 → 실행 → 결과 확인 → 기술 이해 → 응용 → 숙달**

복잡한 Docker CLI, Dockerfile, Compose YAML 등을 GUI를 통해 편리하게 활용하도록 한다.

실제 명령어, 구성 파일, 실행 결과 및 기술 원리를 연결하여 사용자가 궁극적으로 GUI 없이도 Docker를 이해하고 운영할 수 있도록 한다.

Docker 공식 문서가 읽으면서 공부하는 교재라면 DAC는 실제로 실행하고 조작하면서 공부하는 인터랙티브 교재이다.

### 2.1 설계 원칙 (v2 추가)

1. **GUI = CLI = 실제 결과.** GUI의 모든 Docker 작업은 대응하는 CLI 명령(또는 Engine API 호출)을 보여주고, 실행 결과는 실제 Docker 상태에서 다시 읽어 표시한다. 화면이 추측한 상태를 보여주지 않는다.
2. **보여주고, 묻고, 실행한다.** 상태를 바꾸는 작업은 실행 전에 명령어와 영향 범위를 미리 보여준다. 데이터가 삭제되는 작업은 확인을 받는다.
3. **오류는 교재다.** 오류를 숨기지 않고 원인, 관련 자원, 해결 방법, 공식 문서로 연결한다.
4. **개념과 현실을 구분한다.** 개념 애니메이션은 "개념도" 배지를, 실제 환경 데이터로 그린 시각화는 "실제 환경" 배지를 단다.
5. **버전을 감지한다.** 기능 지원 여부는 문서가 아니라 설치된 Engine/Compose/Buildx 버전과 `docker info` 결과로 판단한다.
6. **오프라인에서도 학습할 수 있다.** 교육 콘텐츠, 그림, 폰트, 편집기 등 프런트엔드 자원은 모두 로컬에 번들한다. 외부 네트워크가 필요한 작업(설치, Pull, Hub 검색)만 네트워크 상태를 확인한다.
7. **외부 AI API 비용 없이 독립 실행한다.**

---

## 3. Docker 공식 문서 기반 개발

DAC의 기술적 기준은 전적으로 Docker 공식 홈페이지 및 Docker Docs를 기반으로 한다.

기능 설계, 명령어, 옵션, 설치 방식, Dockerfile 문법, Compose YAML 문법, 기술 원리, 교육 콘텐츠 및 검증 기준을 공식 자료에서 조사한다.

### 3.1 주요 공식 자료 (시작점)

| 분류 | URL |
|---|---|
| Docker Official | https://www.docker.com/ |
| Docker Docs | https://docs.docker.com/ |
| Docker Learn | https://docs.docker.com/learn/ |
| Docker Engine | https://docs.docker.com/engine/ |
| Engine 릴리스 노트 | https://docs.docker.com/engine/release-notes/ |
| Engine 설치 | https://docs.docker.com/engine/install/ |
| Ubuntu 설치 | https://docs.docker.com/engine/install/ubuntu/ |
| Linux 설치 후 작업 | https://docs.docker.com/engine/install/linux-postinstall/ |
| Rootless mode | https://docs.docker.com/engine/security/rootless/ |
| Docker Desktop for Linux | https://docs.docker.com/desktop/setup/install/linux/ |
| Docker CLI Reference | https://docs.docker.com/reference/cli/docker/ |
| dockerd Reference | https://docs.docker.com/reference/cli/dockerd/ |
| Docker Engine API | https://docs.docker.com/reference/api/engine/ |
| Dockerfile Reference | https://docs.docker.com/reference/dockerfile/ |
| Build Checks Reference | https://docs.docker.com/reference/build-checks/ |
| Docker Build | https://docs.docker.com/build/ |
| Build Checks | https://docs.docker.com/build/checks/ |
| Multi-platform builds | https://docs.docker.com/build/building/multi-platform/ |
| Docker Networking | https://docs.docker.com/engine/network/ |
| Packet filtering and firewalls | https://docs.docker.com/engine/network/packet-filtering-firewalls/ |
| Docker Storage | https://docs.docker.com/engine/storage/ |
| Storage drivers | https://docs.docker.com/engine/storage/drivers/ |
| containerd image store | https://docs.docker.com/engine/storage/containerd/ |
| Logging drivers | https://docs.docker.com/engine/logging/configure/ |
| Docker Compose | https://docs.docker.com/compose/ |
| How Compose works | https://docs.docker.com/compose/intro/compose-application-model/ |
| Compose File Reference | https://docs.docker.com/reference/compose-file/ |
| Compose CLI Reference | https://docs.docker.com/reference/cli/docker/compose/ |
| Compose Watch | https://docs.docker.com/compose/how-tos/file-watch/ |
| Compose include | https://docs.docker.com/compose/how-tos/multiple-compose-files/include/ |
| 다중 Compose 파일 | https://docs.docker.com/compose/how-tos/multiple-compose-files/ |
| Compose profiles | https://docs.docker.com/compose/how-tos/profiles/ |
| Compose secrets | https://docs.docker.com/compose/how-tos/use-secrets/ |
| Compose networking | https://docs.docker.com/compose/how-tos/networking/ |
| Compose startup order | https://docs.docker.com/compose/how-tos/startup-order/ |
| Compose 환경 변수 | https://docs.docker.com/compose/how-tos/environment-variables/ |
| Compose GPU | https://docs.docker.com/compose/how-tos/gpu-support/ |
| Compose 운영 환경 | https://docs.docker.com/compose/how-tos/production/ |
| Compose Bridge | https://docs.docker.com/compose/bridge/ |
| Compose와 AI 모델 | https://docs.docker.com/ai/compose/models-and-compose/ |
| Docker Hub | https://docs.docker.com/docker-hub/ |
| Docker Hub 사용량 및 제한 | https://docs.docker.com/docker-hub/usage/ |
| Docker Hub (이미지) | https://hub.docker.com/ |
| Docker Reference | https://docs.docker.com/reference/ |
| Compose 릴리스 | https://github.com/docker/compose/releases |

위 주소를 시작점으로 실제 하위 문서와 세부 기술 항목을 조사한다. 이 표에 없는 하위 문서 URL을 사용할 때는 개발 시점에 실제로 열어 확인한 뒤 `docs/REFERENCE_MAPPING.md`에 등록한다. 추측으로 만든 URL은 사용하지 않는다.

### 3.2 공식 문서 활용 원칙

Docker 공식 문서의 기술 구조를 먼저 파악하고 이를 DAC의 기능 및 교육 콘텐츠에 매핑한다.

이 문서에 명시된 기능은 기본적인 개발 방향이며 전체 개발 범위의 상한선이 아니다.

Docker Engine 및 Compose에서 교육적으로 중요하거나 실제 운영에 필요한 기능이 누락되어 있다면 공식 문서를 기반으로 자율적으로 보강한다.

공식 문서의 내용을 단순 복사하여 나열하기보다 자체적인 설명, 그림, 애니메이션, 실제 실습 및 직관적인 UI로 재구성한다.

각 기능, 명령어, 교육 콘텐츠에는 해당 내용을 직접 뒷받침하는 공식 레퍼런스를 연결한다.

공식 문서에서 확인한 내용([공식])과 실제 Docker 환경에서 검증한 내용([실측])을 구분한다.

설치된 Docker 버전 및 Compose 버전에 따라 지원되는 기능이 달라지는 경우 실제 환경을 기준으로 표시한다.

공식 문서 조사 및 기능 매핑 결과는 `docs/REFERENCE_MAPPING.md`에 정리한다.

### 3.3 레퍼런스 데이터 형식

모든 공식 레퍼런스는 코드나 콘텐츠 본문에 URL을 흩어 놓지 않고 `content/references.yaml` 한 곳에서 관리한다. 기능, 명령어, 교육 콘텐츠는 레퍼런스 ID로 참조한다.

```yaml
- id: engine-install-ubuntu
  title: { ko: "Ubuntu에 Docker Engine 설치", en: "Install Docker Engine on Ubuntu" }
  url: https://docs.docker.com/engine/install/ubuntu/
  section: "Install using the apt repository"   # 가능하면 앵커까지
  checkedAt: 2026-12-05
  appliesTo: { engine: ">=29.0" }               # 선택
  status: stable                                # stable | beta | experimental | deprecated
```

- `scripts/check-references` 스크립트로 모든 URL의 응답 상태를 확인할 수 있게 한다(네트워크가 있을 때만 실행, CI에서는 선택 실행).
- `status`가 `experimental`, `beta`, `deprecated`인 항목은 UI에 배지로 표시한다.

---

## 4. 개발 범위와 Docker 기술 구조

DAC는 Linux 기반 Docker Engine 및 Docker Compose를 중심으로 개발한다.

### 4.1 범위

| 구분 | 항목 |
|---|---|
| **포함 [필수]** | Docker Engine 설치 및 운영, Docker Client(CLI) 및 Daemon(dockerd), Engine API, containerd/runc 관계, Containers, Images, Dockerfile, BuildKit 및 Buildx, Build Cache, Networks, Volumes 및 Storage, Registry, Docker Hub, Docker Compose, Docker CLI, 시스템 자원(디스크 사용량, prune), 보안 및 운영 설정(daemon.json, 로깅, 방화벽, docker 그룹), 모니터링, 트러블슈팅, 교육 및 기술 시각화 |
| **포함 [권장]** | Docker Context, Rootless mode 진단 및 학습, Bake, Attestation(SBOM/provenance), 멀티 플랫폼 빌드, Compose Watch, Local Registry |
| **소개 및 환경 진단만 [선택]** | Docker Desktop(VMware 중첩 가상화 미지원 사유 포함), Docker Scout, Docker Build Cloud, Compose의 `models`·`provider` 서비스, Compose `jobs`(Experimental), Compose Bridge, Wasm, GPU |
| **제외** | Docker Swarm 및 Swarm 전용 기능(overlay 네트워크의 Swarm 모드, `docker service`, `docker stack`, Swarm secrets/configs), Kubernetes(향후 HackNyang KAC 영역) |

RAID, SSH 서버, SFTP, BIND DNS, NTP, DHCP 등 Linux 운영체제 자체의 인프라 서비스 관리 기능은 LAC의 영역이다. 방화벽 자체의 관리는 향후 FAC의 영역이며 DAC는 Docker와 방화벽의 관계만 다룬다.

단, 이러한 서비스를 Docker 컨테이너로 배포하고 운영하는 실습은 DAC에서 활용할 수 있다.

### 4.2 Docker Engine 및 Compose 전체 기술 구조 (DAC 매핑 기준)

DAC의 Architecture 화면, Learning Center, 시각화는 다음 구조를 기준으로 한다.

```
┌──────────────────────── 사용자 ────────────────────────┐
│  docker CLI        docker compose (CLI 플러그인)        │
│  docker buildx (CLI 플러그인)    DAC (Engine API 클라이언트) │
└──────────────┬─────────────────────────────────────────┘
               │ REST API (/v1.xx/...) over Unix socket
               │ /var/run/docker.sock  (또는 Context가 가리키는 엔드포인트)
┌──────────────▼──────────── dockerd (Docker Daemon) ───────────────┐
│ API 서버 · 이미지 관리 · 네트워크(libnetwork, bridge/iptables)      │
│ 볼륨 관리 · 로깅 드라이버 · 이벤트 · BuildKit(내장 빌더 "default")  │
└──────────────┬──────────────────────────────────────────────────┘
               │ gRPC
┌──────────────▼──── containerd ────┐       ┌── Registry ──────────┐
│ 이미지 콘텐츠 저장소 · snapshotter │◀─────▶│ Docker Hub / 사설    │
│ (containerd image store, overlayfs)│ Pull/ │ Registry(OCI)        │
│ 컨테이너 생명주기 · shim           │ Push  └──────────────────────┘
└──────────────┬────────────────────┘
               │ OCI runtime spec
┌──────────────▼──── runc ──────────┐
│ Linux namespaces · cgroups ·       │
│ seccomp · AppArmor · capabilities  │
└────────────────────────────────────┘
```

구성 요소와 DAC 기능의 매핑:

| 구성 요소 | 설명 | DAC에서 실제로 확인하는 방법 |
|---|---|---|
| Docker CLI | 사용자의 명령을 Engine API 요청으로 변환 | `docker version`의 Client 항목 |
| CLI 플러그인 | `buildx`, `compose` 등 `docker <plugin>` 형태의 확장 | `docker info`의 Plugins, `docker buildx version`, `docker compose version` |
| Docker Context | CLI가 연결할 Daemon 엔드포인트 묶음 | `docker context ls`, `docker context inspect` |
| Unix Socket | 기본 API 엔드포인트, 소유 그룹 `docker` | `/var/run/docker.sock` 존재 및 권한 |
| dockerd | Engine API를 제공하는 Daemon | `systemctl status docker`, `GET /version`, `GET /info` |
| Engine API | 버전 관리되는 REST API | `GET /version`의 `ApiVersion`, `MinAPIVersion` |
| BuildKit | 기본 빌드 백엔드 | `docker buildx ls`, `docker buildx inspect` |
| containerd | 이미지 콘텐츠와 컨테이너 실행 관리 | `systemctl status containerd`, `docker info`의 containerd 버전 |
| containerd image store | Engine 29 신규 설치 기본 이미지 저장 방식 | `docker info -f '{{ .DriverStatus }}'`에 `io.containerd.snapshotter.v1` 포함 여부 |
| runc | OCI 런타임, 실제 프로세스 격리 생성 | `docker info`의 Runtimes, Default Runtime |
| Namespaces / Cgroups | 격리 및 자원 제한 | `docker inspect`의 Pid, `/proc/<pid>/ns`, Cgroup Driver/Version |
| Registry | 이미지 저장 및 배포 | Pull/Push 로그, Digest |
| Compose | 선언형 다중 컨테이너 애플리케이션 관리 도구 | `docker compose ls`, 리소스의 `com.docker.compose.*` 라벨 |

### 4.3 독립 실행 원칙

DAC는 Docker가 설치되지 않은 Linux 환경에서도 실행할 수 있는 독립적인 웹 애플리케이션으로 개발한다. 따라서 **DAC 자체는 Docker 컨테이너로 실행하지 않는다**(설치 전에는 Docker가 없기 때문이다). DAC를 컨테이너 이미지로 배포하는 방법은 향후 추가 기능으로 남긴다.

Docker 설치 전부터 DAC를 실행하고 Installation Center를 사용할 수 있어야 한다.

가볍고 유지보수하기 쉬운 구조를 우선하며 기존 LAC와 KSC에서 확보한 좋은 구조와 개발 경험을 활용한다.

실제 Docker CLI 및 Engine API를 적절히 활용한다. Docker Engine 자체를 새롭게 구현할 필요는 없다.

---

## 5. 시스템 아키텍처 및 개발 구조 (v2 신설)

세부 기술 선택은 자율적으로 판단하되 다음 구조적 요구사항은 지킨다. LAC/KSC에서 검증된 스택과 구조가 있으면 그것을 우선 확인하여 일관성을 유지하고, 없으면 5.2의 권장 스택을 따른다.

### 5.1 실행 구조

```
브라우저 (http://127.0.0.1:<port>)
   │  HTTP + WebSocket (로그, 이벤트, 터미널, 진행률 스트림)
DAC Server (일반 사용자 권한으로 실행)
   ├─ System Adapter     : OS, 커널, CPU/RAM/Disk, 네트워크, systemd 상태 (/proc, /sys, 명령 실행)
   ├─ Docker Adapter     : Engine API(Unix socket) 우선, CLI는 API가 없는 기능에 사용
   ├─ Compose Adapter    : docker compose CLI (--format json 출력 활용)
   ├─ Build Adapter      : docker buildx CLI (진행 로그 스트림, 메타데이터 파일)
   ├─ Job Runner         : 장시간 작업 큐, 진행률, 취소, 로그 저장
   ├─ Privileged Helper  : 허용된 관리자 작업만 실행 (설치, 서비스 제어, daemon.json 적용)
   ├─ Action Registry    : 모든 작업의 CLI/API/권한/위험도/레퍼런스 정의
   └─ Content Service    : 교육 콘텐츠, 레퍼런스, 실습 진행 상태
```

- 기본 바인딩은 `127.0.0.1`만 허용한다. 다른 주소로 바인딩하려면 설정에서 명시적으로 변경하고, 경고(Docker socket 접근은 root 권한과 같다)를 표시한다.
- 로컬 전용이라도 다른 웹사이트가 브라우저를 통해 DAC API를 호출하지 못하도록 `Host`/`Origin` 헤더 검증과 세션 토큰(실행 시 생성, 첫 접속 URL 또는 로컬 쿠키로 전달)을 적용한다. DNS rebinding과 CSRF를 막기 위함이다.
- Docker가 없거나 Daemon이 꺼져 있어도 서버는 정상 기동해야 하며, Docker 관련 API는 "미설치/중지/권한 없음" 상태를 구조화된 오류로 반환한다.

### 5.2 권장 기술 스택

| 영역 | 권장 | 이유 |
|---|---|---|
| 언어 | TypeScript (프런트엔드·백엔드 공통) | 단일 언어로 타입 공유(Action 정의, API 스키마) |
| 런타임 | Node.js 현재 LTS | Ubuntu 22.04 기본 저장소의 Node는 오래되었으므로 공식 Node 배포본 또는 nvm으로 설치하는 절차를 `scripts/bootstrap.sh`와 README에 둔다 |
| 백엔드 | Fastify 또는 동급 경량 프레임워크 + WebSocket | 가볍고 스트리밍 처리에 적합 |
| Engine API 호출 | Node `http`/`undici`의 Unix socket 요청 | 별도 SDK 의존을 줄이고 API를 교육용으로 그대로 노출 가능 |
| 프런트엔드 | React + Vite | 컴포넌트 재사용, 빠른 빌드 |
| 코드 편집기 | CodeMirror 6 (또는 Monaco) | Dockerfile/YAML 문법 강조, 자동완성, 진단 표시 |
| YAML 처리 | `yaml`(eemeli) Document API | 주석과 서식을 유지한 채 GUI ↔ YAML 동기화 |
| Compose 스키마 | compose-spec 공식 JSON Schema를 저장소에 고정 버전으로 포함 | 오프라인 자동완성과 1차 검증 |
| 다이어그램 | React Flow + ELK 자동 배치 (또는 동급) | Compose/Network 구성도 자동 생성 |
| 애니메이션 | SVG + Framer Motion (또는 동급) | 장면 단위 교육 애니메이션 |
| 차트 | 경량 시계열 차트 라이브러리 (uPlot, ECharts 등) | 실시간 stats |
| 터미널 | xterm.js | 컨테이너 exec, 로그 표시 |
| 저장소 | SQLite (작업 이력, 실습 진행, 설정) | 단일 파일, 백업 용이 |
| 테스트 | Vitest(단위), API 통합 테스트, Playwright(E2E/시각 검증) | 3단계 검증 |
| i18n | 키 기반 메시지 파일(ko, en) | 한국어 기본, 영어 지원 |

외부 CDN을 사용하지 않는다. 폰트, 아이콘, 편집기 언어 파일, 스키마는 모두 번들한다.

### 5.3 권한 모델

Docker 관련 권한은 세 단계로 나눈다.

| 단계 | 예시 작업 | 실행 방식 |
|---|---|---|
| 일반 | 시스템 정보, 교육 콘텐츠, 파일 편집 | DAC 서버(일반 사용자) |
| Docker socket | 컨테이너/이미지/네트워크/볼륨/빌드/Compose | 사용자가 `docker` 그룹에 속하면 DAC 서버가 직접 호출 |
| 관리자(root) | Docker 설치·제거·업데이트, 서비스 시작/중지, `daemon.json` 적용, `docker` 그룹 추가, Rootless 사전 설정 | **Privileged Helper**를 통해서만 실행 |

Privileged Helper 요구사항:

- 임의 명령을 실행하지 않는다. `privileged/actions/` 아래에 정의된 **고정 작업 ID**(예: `install.apt.add-repo`, `service.restart`)만 실행하며, 인자는 화이트리스트로 검증한다(예: 버전 문자열은 `apt list` 결과에 있는 값만 허용).
- 기본 방식: 브라우저 UI에서 관리자 비밀번호를 받아 `sudo -S`로 한 작업 묶음을 실행하고, 비밀번호는 메모리에서 즉시 폐기하며 저장·로그 기록하지 않는다. 대안으로 사용자가 동의하면 `scripts/setup-helper.sh`로 helper 스크립트를 root 소유 경로에 설치하고 해당 스크립트에만 제한된 sudoers 규칙을 추가하는 방식을 제공한다. 어떤 방식을 쓰는지 설정 화면과 `docs/ARCHITECTURE.md`에 명시한다.
- 모든 관리자 작업은 실행 전 실제 명령 목록을 보여주고, 실행 후 표준 출력/오류와 종료 코드를 작업 이력에 남긴다.
- 사용자가 GUI 대신 직접 터미널에서 실행하고 싶을 때를 위해 동일한 명령을 복사할 수 있게 한다. DAC는 이후 상태를 다시 점검하여 결과를 인식한다.

`docker` 그룹 처리:

- 설치 직후 사용자를 `docker` 그룹에 추가해도 이미 실행 중인 DAC 프로세스와 로그인 세션에는 적용되지 않는다. [공식: 재로그인 필요]
- DAC는 socket 접근 시 `EACCES`를 감지하면 "권한 없음" 상태를 표시하고, (1) 로그아웃 후 재로그인, (2) `newgrp docker` 또는 `sg docker -c "<DAC 실행 명령>"`으로 DAC 재시작 중 하나를 안내한다. 이 상황은 Easy Center 01단계와 Troubleshooting의 실습 소재로 활용한다.
- `docker` 그룹이 root와 동등한 권한을 준다는 공식 경고를 그룹 추가 화면에 반드시 표시한다. [공식]

### 5.4 Docker 연동 계층

- **API 우선:** 조회와 대부분의 컨테이너/이미지/네트워크/볼륨 작업은 Engine API를 사용한다. 연결 시 버전 없는 `GET /version`으로 서버의 `ApiVersion`과 `MinAPIVersion`을 읽고, DAC가 지원하는 최대 버전과 협상하여 `/v{버전}/...` 경로를 사용한다. 최신 버전 숫자를 하드코딩하지 않는다. [공식]
- **CLI 사용 영역:** Compose(`docker compose ... --format json`), Buildx(`docker buildx build`, `bake`, `imagetools`, `du`, `prune`), Context, 로그인 자격 증명 저장(credential helper 연동), `docker build --check`. CLI 호출은 셸 문자열이 아니라 인자 배열로 실행하여 주입을 막는다.
- **스트림:** 이벤트(`GET /events`), 로그(`GET /containers/{id}/logs?follow=1`), stats(`GET /containers/{id}/stats`), Pull 진행률(`POST /images/create` JSON 스트림), exec attach(WebSocket ↔ hijacked 연결)를 백엔드에서 WebSocket으로 중계한다.
- **Docker Context 인식:** 현재 Context가 `default`가 아닌 경우(예: `rootless`, `desktop-linux`) 상단 바에 표시하고 연결 대상 socket 경로를 따른다.
- **API와 CLI의 대응 표시:** API로 수행한 작업은 실제 호출(메서드, 경로, 주요 파라미터)과 대응하는 CLI 예시를 구분하여 보여준다(18.1 참조).

### 5.5 Action Registry

DAC의 모든 Docker 작업은 하나의 레지스트리에 선언한다. 이것이 CLI 미리보기, 작업 이력, 권한 확인, 위험도 경고, 공식 레퍼런스 연결, 테스트의 단일 기준이 된다.

```ts
// 예시 (형식은 자율 결정)
{
  id: "container.remove",
  title: { ko: "컨테이너 삭제", en: "Remove container" },
  cli: "docker container rm {{#force}}--force {{/force}}{{#volumes}}--volumes {{/volumes}}{{name}}",
  api: { method: "DELETE", path: "/containers/{id}", query: ["force", "v"] },
  privilege: "docker-socket",          // none | docker-socket | root
  risk: "destructive",                 // read | change | destructive
  impact: ["container", "anonymous-volumes?"],
  refs: ["cli-container-rm", "api-container-delete"],
  learn: ["concept-container-lifecycle"],
  minVersions: { api: "1.40" }
}
```

- 위험도 `destructive` 작업은 대상, 함께 삭제되는 데이터, 되돌릴 수 없음을 확인 대화상자에 표시한다.
- 레지스트리에서 `docs/REFERENCE_MAPPING.md`의 기능-레퍼런스 표 일부를 자동 생성할 수 있게 한다.

### 5.6 실습 자원 라벨링

DAC가 Easy Center, Learning Center, Project Templates로 만든 모든 Docker 자원에는 라벨을 붙인다.

```
com.hacknyang.dac.managed=true
com.hacknyang.dac.lab=<실습 ID>
com.hacknyang.dac.step=<단계 ID>
```

- 실습 초기화와 자원 정리는 기본적으로 이 라벨이 붙은 자원만 대상으로 한다. 사용자가 직접 만든 자원은 명시적으로 선택해야만 삭제한다.
- 라벨 필터는 Docker의 `--filter label=...` 기능을 그대로 사용하며, 이 자체를 학습 소재로 보여준다.

### 5.7 데이터 저장 위치

| 데이터 | 위치 (기본값, 설정에서 변경 가능) |
|---|---|
| 소스 코드 | `~/docker-admin-center` |
| DAC 앱 데이터(SQLite, 설정, 작업 로그) | `~/.local/share/dac/` (XDG 규칙 준수) |
| 사용자 실습 프로젝트(Dockerfile, compose.yaml, 템플릿 복사본) | `~/dac-workspace/` |
| 관리자 helper(선택 설치 시) | `/usr/local/lib/dac/` (root 소유) |

Docker 자체 데이터(`/var/lib/docker`, `/var/lib/containerd`)와 DAC 데이터는 분리하여 설명한다. 제품 제거 시 DAC 데이터만 지우는 기능과 Docker 데이터는 건드리지 않는다는 안내를 제공한다.

### 5.8 프로젝트 디렉터리 구조 (권장)

```
~/docker-admin-center/
├── README.md  CLAUDE.md  PROJECT_STATUS.md  CHANGELOG.md
├── docs/
│   ├── REQUIREMENTS.md            # 이 문서
│   ├── ARCHITECTURE.md
│   ├── REFERENCE_MAPPING.md
│   ├── CONTENT_VERIFICATION.md
│   ├── USER_ACTIONS.md
│   └── TEST_REPORT.md
├── apps/
│   ├── server/                    # API, adapters, job runner, helper 호출
│   └── web/                       # React UI
├── packages/
│   ├── actions/                   # Action Registry (CLI/API/권한/위험도/레퍼런스)
│   ├── shared/                    # 공용 타입, API 스키마
│   └── visual/                    # 다이어그램·애니메이션 컴포넌트와 장면 정의
├── content/
│   ├── references.yaml
│   ├── learn/                     # Learning Center 모듈 (ko/en)
│   ├── easy/                      # Easy Center 단계 정의
│   ├── troubleshooting/           # 증상-원인-해결 데이터
│   └── glossary.yaml
├── templates/                     # Project Templates
├── privileged/
│   ├── actions/                   # 관리자 작업 스크립트 (고정 ID)
│   └── setup-helper.sh
├── assets/brand/                  # DAC 로고 SVG, 파비콘, 일러스트
├── scripts/                       # bootstrap, dev, check-references, release
└── tests/
    ├── unit/  integration/  e2e/
    └── fixtures/                  # Engine API 응답 샘플
```

### 5.9 유지보수 원칙

- 기능 화면, 교육 콘텐츠, 레퍼런스, 실습 정의를 **코드와 데이터로 분리**한다. 콘텐츠 추가·수정은 `content/`만 고치면 되게 한다.
- Docker/Compose 버전에 따른 분기는 "기능 감지(capability) 모듈" 한 곳에서 판단하고 화면은 그 결과만 사용한다.
- Engine API 응답 샘플을 `tests/fixtures`에 저장하여 Docker가 없는 환경에서도 UI와 파서 테스트가 돌도록 한다.
- 대용량 단일 파일을 피하고, 메뉴별 기능 모듈 구조를 유지한다.
- 의존성은 꼭 필요한 것만 추가하고 lockfile을 커밋한다.

---

## 6. 전체 메뉴 및 기능 구성

다음 구조를 기본으로 한다. 메뉴 이름 및 세부 분류는 실제 사용자 경험을 고려하여 합리적으로 개선할 수 있다.

| 그룹 | 메뉴 | 주요 기능 |
|---|---|---|
| 시작 | Dashboard | 시스템 및 Docker 전체 현황 |
| 시작 | Installation Center | Docker 설치, 업데이트, 제거, 엔진 서비스 관리 |
| 시작 | Easy Center | 설치부터 배포까지 단계별 실습 |
| 이해 | Architecture | Docker 내부 구조 및 실제 구성 시각화 |
| 운영 | Containers | 컨테이너 생성 및 운영 |
| 운영 | Images | 이미지 및 레이어 관리 |
| 운영 | Networks | Docker 네트워크 및 통신 |
| 운영 | Volumes | 데이터 저장 및 영속성 |
| 운영 | Registry | Docker Hub 및 Private Registry |
| 개발 | Dockerfile Studio | Dockerfile 작성 및 편집 |
| 개발 | Build Center | 이미지 빌드, 캐시, 최적화 |
| 개발 | Compose Studio | Compose YAML 작성 및 실제 배포 |
| 개발 | Project Templates | 실전 Docker 프로젝트 |
| 관측 | Terminal & Logs | CLI, 컨테이너 터미널 및 로그 |
| 관측 | Monitoring | 실시간 리소스 및 이벤트 |
| 관측 | Troubleshooting | 장애 원인 분석 및 해결 |
| 관리 | **Engine & Security (신설)** | daemon.json, 로깅, 방화벽, Context, 보안, 자원 정리 |
| 학습 | Learning Center | Docker 개념 및 기술 학습 |
| 기타 | History | 실행 명령어 및 작업 기록 |
| 기타 | Settings | 제품 설정 (언어, 테마, 포트, 작업 공간, 권한 방식) |
| 기타 | About | 제품 정보 및 HackNyang 브랜드 |

추가 공통 UI:

- **상단 상태 바:** Docker 설치 여부, Daemon 상태, Engine/Compose 버전, 현재 Context, socket 권한 상태를 항상 표시한다. 클릭하면 Installation Center 또는 Troubleshooting의 해당 항목으로 이동한다.
- **전역 검색(Command Palette):** 메뉴, 자원(컨테이너/이미지 등), 명령어, 학습 콘텐츠를 한 곳에서 검색한다(`Ctrl+K`).
- **"이 화면에서 배우기" 패널:** 모든 기능 화면에서 관련 Learning Center 콘텐츠와 공식 레퍼런스를 열 수 있다.
- **Docker 미설치 시 동작:** Docker가 필요한 메뉴는 비활성 대신 "설치가 필요합니다" 안내와 Installation Center 바로가기를 보여주며, 학습 콘텐츠와 개념 애니메이션은 그대로 사용할 수 있다.

기존 KSC에서 경험한 학습/Pro 모드 구분은 적용하지 않는다.

모든 사용자가 동일한 전문 기능과 교육 콘텐츠를 이용할 수 있도록 한다.

---

## 7. Docker Installation Center

DAC의 중요한 시작점이다.

Docker가 설치되어 있지 않은 Linux VM에서도 DAC를 먼저 실행하고 실제 Docker 설치를 진행할 수 있도록 개발한다.

Docker 공식 Ubuntu 설치 문서는 Docker Engine 설치 방법으로 **APT 저장소 설치(권장)**, **수동 패키지 설치**, **편의 스크립트(개발·테스트용)** 를 제공하며, Docker Desktop은 별도 문서에서 다룬다. DAC는 이 네 가지를 모두 구성하되 **이 프로젝트의 실제 설치·검증 대상은 7.2 APT 저장소 방식**이다. [공식: https://docs.docker.com/engine/install/ubuntu/]

### 7.1 설치 전 환경 점검 [필수]

설치 버튼을 누르기 전에 자동으로 점검하고, 각 항목의 결과와 실제 확인 명령을 보여준다.

| 점검 항목 | 확인 방법 | 실패 시 안내 |
|---|---|---|
| 운영체제·버전 | `/etc/os-release`의 `ID`, `VERSION_ID`, `UBUNTU_CODENAME` | 공식 지원 버전(26.10, 26.04, 24.04, 22.04) 외에는 경고. Ubuntu 파생 배포판은 공식 지원 대상이 아님을 표시 [공식] |
| 아키텍처 | `dpkg --print-architecture` | amd64, armhf, arm64, s390x, ppc64le 지원 [공식] |
| 커널 | `uname -r` | 정보 표시 |
| systemd | `systemctl --version` | 서비스 관리 기능 비활성 |
| 충돌 패키지 | `dpkg --get-selections docker.io docker-compose docker-compose-v2 docker-doc docker-buildx podman-docker containerd runc` | 제거 단계 추가 |
| 기존 공식 Docker | `dpkg -l docker-ce` 등, `docker version` | 이미 설치되어 있으면 7.6 관리 화면으로 전환 |
| 기존 데이터 | `/var/lib/docker`, `/var/lib/containerd` 존재 여부와 크기 | 이전 데이터가 남아 있음을 안내 (패키지 제거 시 자동 삭제되지 않음 [공식]) |
| 디스크 여유 공간 | `df -h /var` | 여유 공간이 부족하면(권장 기준 10GB 미만) 경고. 실습 이미지 다운로드를 고려한 기준임을 표시 |
| 네트워크 | `download.docker.com` 및 Docker Hub 접근 가능 여부, 프록시 환경 변수 | 프록시 설정 방법 안내 |
| 시간 동기화 | `timedatectl` | 시간 오차로 인한 TLS/APT 오류 가능성 안내 |
| APT 잠금 | `/var/lib/dpkg/lock-frontend` 사용 중 여부 (unattended-upgrades 등) | 대기 또는 재시도 안내 |
| 방화벽 | ufw/firewalld 활성 여부, iptables 변형(`iptables --version`의 nf_tables/legacy) | Docker가 게시한 포트는 ufw 규칙을 우회한다는 공식 경고 표시 [공식] |
| 관리자 권한 | sudo 사용 가능 여부 | Privileged Helper 설정 안내 |

### 7.2 공식 APT Repository 설치 [필수, 실제 구현·검증 대상]

설치 버튼을 누르면 아래 단계가 순서대로 실행되고, 각 단계는 상태(대기/진행/성공/실패/건너뜀), 실제 명령, 실시간 로그, 소요 시간, 해당 단계의 짧은 학습 설명을 가진다. 실패한 단계부터 재시도할 수 있다.

| 단계 | 내용 | 실제 명령 (공식 문서 기준) |
|---|---|---|
| 1 | 충돌 패키지 제거 (해당 시) | `sudo apt remove $(dpkg --get-selections docker.io docker-compose docker-compose-v2 docker-doc docker-buildx podman-docker containerd runc \| cut -f1)` |
| 2 | 패키지 목록 갱신 및 사전 패키지 | `sudo apt update` → `sudo apt install ca-certificates curl` |
| 3 | 키 디렉터리 생성 | `sudo install -m 0755 -d /etc/apt/keyrings` |
| 4 | Docker 공식 GPG 키 등록 | `sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc` → `sudo chmod a+r /etc/apt/keyrings/docker.asc` |
| 5 | 공식 저장소 등록 (deb822) | 아래 `docker.sources` 작성 |
| 6 | 저장소 반영 | `sudo apt update` |
| 7 | 사용 가능한 버전 확인 | `apt list --all-versions docker-ce` (목록을 UI에 표시, 기본값은 최신) |
| 8 | 패키지 설치 | `sudo apt install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin` (특정 버전 선택 시 `docker-ce=$VERSION_STRING docker-ce-cli=$VERSION_STRING ...`) |
| 9 | 서비스 상태 확인 | `sudo systemctl status docker` (중지 상태면 `sudo systemctl start docker`) |
| 10 | 설치 검증 | `sudo docker run hello-world` |
| 11 | 설치 후 작업 (선택, 기본 체크) | 7.5 참조: docker 그룹, 부팅 시 자동 시작, 로그 순환 |
| 12 | DAC 연결 검증 | DAC가 socket에 접근하여 `GET /version`, `GET /info` 성공 여부 확인 |

5단계에서 작성하는 파일 (공식 문서 명령 그대로 사용):

```bash
sudo tee /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
```

Ubuntu 22.04에서는 `Suites: jammy`가 된다. DAC는 작성된 실제 파일 내용을 화면에 보여주고 각 필드의 의미(저장소 종류, URL, 코드네임, 채널, 아키텍처, 서명 키)를 설명한다.

추가 요구사항:

- 설치 명령은 비대화식으로 실행한다(`-y`, `DEBIAN_FRONTEND=noninteractive`). 공식 명령과 다른 점은 화면에 "DAC 자동 실행을 위해 추가한 옵션"으로 명시한다.
- 설치 로그 전체를 작업 이력에 저장하고 다운로드할 수 있게 한다.
- 각 패키지의 역할(Engine, CLI, containerd, Buildx 플러그인, Compose 플러그인)을 설치 중 애니메이션으로 보여준다. 설치가 끝나면 4.2 구조도에서 설치된 구성 요소가 하나씩 "켜지는" 장면으로 연결한다.
- hello-world 실행 결과의 출력 문장(클라이언트 → Daemon → Pull → 컨테이너 생성 → 출력 스트림)을 Architecture 애니메이션과 연결한다.
- 공식 문서의 최신 설치 명령어와 현재 Linux 환경에 맞는 저장소 설정을 사용한다. 설치 명령은 Action Registry와 `privileged/actions/`에 한 번만 정의하고 화면과 실행이 같은 정의를 쓴다.

### 7.3 Manual Package Installation [권장]

공식 DEB 패키지를 이용하는 수동 설치 방식을 제공한다.

- 운영체제 및 CPU 아키텍처 확인
- 공식 패키지 위치: `https://download.docker.com/linux/ubuntu/dists/` → 배포판 → `pool/stable/` → 아키텍처 [공식]
- 필요한 패키지 5종: `containerd.io`, `docker-ce`, `docker-ce-cli`, `docker-buildx-plugin`, `docker-compose-plugin`
- 버전 선택(서로 맞는 버전 조합 안내)
- 패키지 다운로드 또는 로컬 `.deb` 파일 선택
- 설치: `sudo dpkg -i ./containerd.io_<version>_<arch>.deb ./docker-ce_<version>_<arch>.deb ./docker-ce-cli_<version>_<arch>.deb ./docker-buildx-plugin_<version>_<arch>.deb ./docker-compose-plugin_<version>_<arch>.deb`
- 설치 결과 검증(`sudo docker run hello-world`)

저장소 방식과의 차이(자동 업데이트 없음, 업그레이드 시 새 파일을 받아 다시 설치해야 함, 오프라인 설치에 유리함)를 비교 표와 그림으로 설명한다.

### 7.4 Convenience Script [권장, 교육용]

- 공식 문서에서 이 방식은 **개발·테스트 용도이며 운영 환경에는 권장하지 않는다**고 명시한다. [공식]
- 특징: root 권한 필요, 확인 없이 의존 패키지 설치, 기본적으로 최신 안정 버전 설치, 기존 설치의 업그레이드는 신뢰할 수 없음. 설치 후 업그레이드는 패키지 관리자로 한다. [공식]
- DAC 흐름: `curl -fsSL https://get.docker.com -o get-docker.sh` → **`sudo sh get-docker.sh --dry-run`으로 실제 실행될 단계를 먼저 보여줌** → 사용자 확인 후 `sudo sh get-docker.sh`
- 스크립트 내용을 실행 전에 편집기에서 읽을 수 있게 한다(인터넷 스크립트를 그대로 실행하기 전에 확인하는 습관 교육).
- 공식 저장소 방식과의 차이점을 비교 표로 제공한다. 테스트 채널(`https://test.docker.com`)은 소개만 한다.

### 7.5 설치 후 작업 (Linux post-installation) [필수]

| 작업 | 공식 명령 | DAC 처리 |
|---|---|---|
| docker 그룹 생성·사용자 추가 | `sudo groupadd docker`, `sudo usermod -aG docker $USER` | 실행 후 재로그인 또는 `newgrp docker` 필요 안내, DAC 재연결 확인 (5.3) |
| sudo로 만든 `~/.docker` 권한 정리 | `sudo chown "$USER":"$USER" /home/"$USER"/.docker -R`, `sudo chmod g+rwx "$HOME/.docker" -R` | 권한 오류 감지 시 제안 |
| 부팅 시 자동 시작 | `sudo systemctl enable docker.service`, `sudo systemctl enable containerd.service` | Ubuntu는 기본 활성 상태임을 표시 [공식] |
| 로그 순환 | `daemon.json`에 `log-driver`/`log-opts` 설정 (17.2) | 기본 `json-file`은 순환하지 않아 디스크를 채울 수 있음을 안내, `local` 드라이버 또는 `max-size`/`max-file` 설정 제안 [공식] |

docker 그룹 추가 화면에는 "docker 그룹은 사용자에게 root 수준 권한을 부여한다"는 공식 경고와 Rootless mode 대안을 함께 표시한다. [공식: https://docs.docker.com/engine/install/linux-postinstall/]

### 7.6 Docker Desktop [선택: 소개 및 환경 진단]

- Docker Desktop의 구성(VM 안의 Engine, GUI, 확장 기능, Desktop 전용 기능)과 Docker Engine 직접 설치의 차이를 시각적으로 비교한다.
- 요구사항 진단: 64-bit 커널과 CPU 가상화, KVM 모듈(`kvm`, `kvm_intel`/`kvm_amd`)과 `/dev/kvm`, `kvm` 그룹, QEMU 5.2 이상(최신 Desktop은 Docker VMM 사용 가능), systemd, GNOME/KDE/MATE 데스크톱, RAM 4GB 이상, `pass` 초기화. [공식]
- VMware 환경 판정: `systemd-detect-virt` 결과가 `vmware`이면 "Docker는 중첩 가상화 환경에서 Docker Desktop for Linux를 지원하지 않는다"는 공식 내용을 표시하고, 필요한 환경(물리 Linux 머신 또는 지원되는 호스트)을 설명한다. [공식]
- Desktop과 Engine을 함께 설치하면 Desktop은 별도 VM에 데이터를 저장하고 `desktop-linux` Context를 만든다. 동시 실행 시 포트 충돌 가능성이 있다. 이 내용을 Context 학습과 연결한다. [공식]
- 지원되는 환경에서는 공식 설치 문서로 연결하는 수준으로 제공한다. DAC가 Desktop 설치를 자동 실행하지는 않는다.

### 7.7 설치 이후 엔진 관리 [필수]

설치 이후에도 Installation Center를 활용한다.

- Docker 설치 상태와 설치 방식 추정(APT 저장소/수동/스크립트/Ubuntu `docker.io`)
- Docker Engine 및 CLI 버전, API 버전(현재/최소)
- Docker Compose 버전, Buildx 버전
- containerd 상태 및 버전, runc 버전
- 이미지 저장 방식(containerd image store 사용 여부, snapshotter)
- Docker 서비스 시작, 중지, 재시작 (`docker.service`와 `docker.socket`의 관계 설명)
- 부팅 시 자동 실행 설정
- Docker 버전 업데이트: `apt list --all-versions docker-ce`로 사용 가능한 버전과 현재 버전 비교, 릴리스 노트 링크, 업그레이드 실행
- 특정 버전 설치(다운그레이드 포함, 경고 표시)
- Docker 사용자 권한 설정(docker 그룹)
- Rootless mode 학습 및 지원 환경 확인 (7.8)
- `daemon.json` 설정은 Engine & Security 메뉴로 연결 (17장)
- Docker 데이터 저장 위치(`/var/lib/docker`, `/var/lib/containerd`, `data-root` 설정)
- Docker Context 및 연결 상태
- 실제 설치 결과 재검증(hello-world, API 연결)

**Docker 제거 [필수]** — 두 단계를 명확히 분리한다.

| 단계 | 공식 명령 | 영향 |
|---|---|---|
| 패키지 제거 | `sudo apt purge docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin docker-ce-rootless-extras` | 프로그램만 제거. 이미지·컨테이너·볼륨·네트워크 데이터는 남음 |
| 데이터 삭제 (되돌릴 수 없음) | `sudo rm -rf /var/lib/docker` `sudo rm -rf /var/lib/containerd` | 모든 이미지, 컨테이너, 볼륨 데이터 영구 삭제 |
| 저장소 설정 제거 | `sudo rm /etc/apt/sources.list.d/docker.sources` `sudo rm /etc/apt/keyrings/docker.asc` | APT 저장소 해제 |

- 데이터 삭제 전에는 실제 삭제될 크기, 볼륨 목록, 백업(14장 Volume Backup) 바로가기를 보여주고, 사용자가 확인 문구를 입력해야 실행한다.
- 직접 수정한 설정 파일(예: `/etc/docker/daemon.json`)은 자동 삭제되지 않음을 안내한다. [공식]
- 제거 후 "Docker 미설치 상태"로 돌아갔는지 재점검한다. 이 기능은 VMware 스냅샷 없이도 설치 실습을 반복하는 용도로 쓸 수 있다.

설치 과정 자체가 Linux 패키지 관리(APT, GPG 서명, 저장소, systemd)와 Docker 아키텍처를 학습하는 과정이 되도록 구성한다.

### 7.8 Rootless Mode [권장: 진단, 학습, 선택적 설정]

- 진단: `uidmap` 패키지(`newuidmap`, `newgidmap`), `/etc/subuid`·`/etc/subgid`에 사용자당 65,536개 이상의 하위 ID, `docker-ce-rootless-extras` 설치 여부, `dockerd-rootless-setuptool.sh` 존재 여부. [공식]
- 설정 흐름(사용자가 선택한 경우): 시스템 Daemon 비활성화 여부 선택(`sudo systemctl disable --now docker.service docker.socket`) → 일반 사용자로 `dockerd-rootless-setuptool.sh install` → 부팅 시 시작을 위한 `sudo loginctl enable-linger <user>` → `docker info`로 `rootless` Context 확인. socket 경로 예: `unix:///run/user/<UID>/docker.sock`. [공식]
- 시스템 모드와 Rootless 모드를 동시에 쓸 때 DAC가 어느 Daemon에 연결되어 있는지 Context로 명확히 보여준다.
- 이 프로젝트의 기본 검증 경로는 시스템 모드이며, Rootless는 학습과 진단 중심으로 제공한다.

---

## 8. Dashboard 및 Architecture

### 8.1 시스템 대시보드 [필수]

실제 Linux 및 Docker 환경의 정보를 표시한다.

- 운영체제, Kernel, 가상화 환경(`systemd-detect-virt`)
- CPU, RAM, Swap, Disk(`/`, `/var`), Network 인터페이스, IP 주소
- 시스템 가동 시간
- Docker Engine 상태, Docker/Compose/Buildx 버전, 현재 Context
- 실행 중/중지된/일시정지된 컨테이너 수
- 전체 이미지, dangling 이미지
- 네트워크, 볼륨
- Compose 프로젝트(`docker compose ls`)
- Docker 디스크 사용량(`docker system df` 또는 `GET /system/df`: 이미지, 컨테이너, 로컬 볼륨, 빌드 캐시별)과 회수 가능 용량
- 최근 작업(History)
- 실시간 Docker 이벤트(`GET /events`)
- Easy Center 진행률과 "다음 추천 실습"

실제 시스템 및 Docker 데이터를 사용하여 직관적으로 시각화한다.

Docker가 설치되지 않은 경우에도 DAC의 시스템 대시보드와 설치 기능은 정상적으로 사용할 수 있어야 한다. 이때 Docker 영역에는 설치 안내 카드와 Installation Center 바로가기를 표시한다.

### 8.2 Docker Architecture [필수]

Docker 공식 문서를 기반으로 내부 구조를 설명한다(4.2 구조 기준).

- Docker Client, Docker CLI, CLI 플러그인(buildx, compose)
- Docker Context
- Docker Daemon(dockerd)
- Docker Engine API와 API 버전 협상
- Unix Socket과 권한(docker 그룹)
- Docker Registry
- containerd, containerd-shim
- runc (OCI Runtime)
- Image, Container
- Network(libnetwork, bridge, veth, iptables/NAT)
- Volume
- BuildKit 및 Builder
- Namespace(pid, net, mnt, uts, ipc, user, cgroup)
- Cgroups(cgroup v2, Cgroup Driver)
- seccomp, AppArmor, capabilities
- Storage Driver와 snapshotter
- containerd Image Store

화면 구성:

1. **개념도 탭 [개념도 배지]:** 공식 구조에 따른 인터랙티브 구조도. 구성 요소를 클릭하면 설명, 관련 명령, 공식 레퍼런스가 열린다.
2. **실제 구성 탭 [실제 환경 배지]:** `GET /version`, `GET /info`, `docker buildx ls`, `docker context ls`에서 읽은 실제 값(버전, socket 경로, storage/snapshotter, cgroup 버전, 런타임, 로깅 드라이버, 보안 옵션, 레지스트리 미러, 데이터 경로)을 같은 구조도 위에 표시한다.
3. **흐름 재생 탭:** 사용자가 Pull, Build, Run, Exec, Stop, Compose up을 실행하면 해당 요청이 CLI → API → dockerd → containerd → runc → 커널 기능으로 이동하는 경로를 애니메이션으로 강조한다. 실제 작업을 실행한 경우 그 작업의 Docker 이벤트(`GET /events`)를 타임라인으로 함께 보여준다.

단순한 텍스트 설명보다 그림, 흐름도 및 인터랙티브 애니메이션을 활용한다.

---

## 9. Container Administration [필수]

컨테이너의 전체 생애주기를 GUI에서 관리할 수 있도록 개발한다.

### 9.1 주요 기능

| 영역 | 기능 |
|---|---|
| 생성·실행 | Create, Run(빠른 실행/상세 옵션), `--rm`, detach, 이름, 라벨 |
| 상태 제어 | Start, Stop(정지 신호·타임아웃), Restart, Pause, Unpause, Kill(신호 선택), Wait |
| 관리 | Rename, Update(자원 제한·재시작 정책 변경), Remove(`--force`, `--volumes`) |
| 내부 작업 | Exec(대화형 터미널/단일 명령), Attach(표준 입출력 연결, 분리 키 안내), Top, Copy(`docker cp` 양방향), Diff(파일시스템 변경 확인) |
| 조회 | Inspect(JSON 트리 + 주요 항목 요약), Logs(follow, since, until, tail, timestamps), Stats, Port, 이벤트 |
| 이미지화 | Commit(교육용, Dockerfile 사용 권장 안내), Export(파일시스템 tar) |
| 상태 정보 | 상태(created, running, paused, restarting, exited, dead), Exit Code, OOMKilled, Health Status, Restart Count |
| 일괄 작업 | 선택 컨테이너 일괄 시작/중지/삭제, 중지된 컨테이너 정리(`docker container prune`, 라벨 필터) |

### 9.2 생성 옵션 (Docker CLI Reference `docker container run` 기준)

| 분류 | 옵션 |
|---|---|
| 기본 | 이미지, 이름, 명령(Command), Entrypoint, 작업 디렉터리, 사용자, 호스트명, 라벨 |
| 환경 | 환경 변수, env 파일 |
| 네트워크 | 네트워크 선택, 포트 게시(호스트 IP 지정, TCP/UDP, 임의 포트 `-P`), 네트워크 별칭, DNS 설정, `--add-host` |
| 저장소 | Named volume, Bind mount(읽기 전용), tmpfs, `--mount` 문법과 `-v` 문법 비교 |
| 재시작 | Restart Policy: `no`, `on-failure[:max]`, `always`, `unless-stopped` |
| 자원 | CPU(`--cpus`, `--cpu-shares`, `--cpuset-cpus`), 메모리(`--memory`, `--memory-swap`, `--memory-reservation`), `--pids-limit`, ulimits |
| 상태 확인 | Healthcheck 명령, 간격, 타임아웃, 재시도, 시작 유예 시간, 비활성화 |
| 프로세스 | `--init`(PID 1 신호 처리 학습과 연결), 정지 신호, 정지 타임아웃, 대화형(`-it`) |
| 보안 [권장] | `--read-only`, `--cap-drop`/`--cap-add`, `--security-opt no-new-privileges`, `--privileged` 경고, 사용자 지정 |
| 로깅 | 로그 드라이버 및 옵션 |
| 플랫폼 | `--platform` (멀티 플랫폼 이미지 실행) |

- 기본 옵션으로 빠르게 생성할 수도 있고 상세 옵션을 활용할 수도 있도록 구성한다.
- 사용자가 GUI에서 설정을 선택하면 대응하는 실제 `docker run` 명령이 실시간으로 갱신된다. 반대로 `docker run` 명령을 붙여 넣으면 지원 범위 안에서 폼으로 해석한다 [권장].
- 생성된 설정을 Compose 서비스 정의로 변환하여 Compose Studio로 보낼 수 있다 [권장]. ("명령 한 줄 → compose.yaml" 학습 연결)
- 컨테이너 내부 터미널, 파일 복사, 로그 확인 및 실제 동작 검증(포트 접속 테스트 버튼)을 편리하게 제공한다.
- 컨테이너 상세 화면에 상태, 이미지, 포트, 네트워크 및 볼륨 관계를 관계도로 시각화한다.
- 컨테이너 상태 전이도(created → running ↔ paused → exited → removed)를 실제 현재 상태와 함께 표시하고, 각 버튼이 어느 전이를 일으키는지 보여준다.

---

## 10. Image Administration [필수]

Docker 이미지의 구조와 전체 생애주기를 관리한다.

### 10.1 주요 기능

- Image Search(Docker Hub 검색, 15장과 연동)
- Pull(태그/다이제스트/플랫폼 지정, 레이어별 진행률)
- Push, Tag
- Inspect, History(`--no-trunc`, 각 레이어를 만든 Dockerfile 지시사항 표시)
- Remove(`--force` 경고, 태그만 제거 vs 이미지 삭제 구분)
- Save, Load (tar 파일), Import(교육용 소개)
- 이미지 상세 정보: Repository 및 Tag, Image ID, Digest(RepoDigests), 크기, 생성 시점, 플랫폼 및 아키텍처, 라벨, 기본 명령/Entrypoint/환경 변수/노출 포트/사용자
- 멀티 플랫폼 이미지의 이미지 인덱스(manifest list)와 플랫폼별 매니페스트 보기 (`docker buildx imagetools inspect`) [권장]
- Attestation(SBOM, provenance) 존재 여부 표시 [권장, 버전 의존]
- 이미지 레이어 목록과 레이어 크기
- 사용 중인 컨테이너와의 관계
- 이미지 디스크 사용량, 공유 크기와 고유 크기
- dangling/사용하지 않는 이미지 확인과 정리(`docker image prune`, `-a` 영향 범위 미리보기)

### 10.2 시각적으로 설명할 기술 개념

- Base Image
- Image Layer와 레이어 공유
- Immutable Image
- Tag와 Digest의 차이 (태그는 움직이는 이름, 다이제스트는 내용 주소)
- Image와 Container의 차이
- Copy-on-Write
- Writable Layer
- Image History
- 멀티 플랫폼 이미지와 이미지 인덱스
- **containerd image store와 classic storage driver의 차이** (Engine 29 신규 설치 기본값, 멀티 플랫폼 이미지와 attestation을 로컬에 저장할 수 있는 이유) [공식]

실제 이미지의 레이어 및 메타데이터를 확인하고 교육용 개념도와 연결한다. containerd image store에서는 레이어 저장 경로와 명령 출력이 classic 방식(`/var/lib/docker/overlay2`)과 다르므로 시각화는 실제 저장 방식에 맞춘 문구를 사용한다.

사용자가 이미지를 다운로드하고 컨테이너를 실행한 후 어떤 관계가 형성되는지 직관적으로 보여준다.

---

## 11. Dockerfile Studio [필수]

DAC의 핵심 개발 기능 중 하나이다.

Dockerfile을 직접 작성하고 수정하고 실제 이미지를 빌드할 수 있는 개발 작업 공간을 구현한다.

### 11.1 Dockerfile Editor

- Dockerfile 직접 작성 및 수정
- 문법 강조, 줄 번호, 접기
- 지시사항·플래그 자동완성과 호버 설명
- Dockerfile 지시사항 설명 패널
- 코드 복사
- 파일 저장 및 불러오기, 작업 공간(`~/dac-workspace`) 파일 트리
- 프로젝트 파일 관리(애플리케이션 소스, 설정 파일)
- Build Context 확인: 컨텍스트에 포함될 파일 목록과 총 크기, `.dockerignore` 적용 결과 미리보기
- `.dockerignore` 작성 및 수정
- **Build Checks 연동:** `docker build --check`를 실행하여 결과를 편집기 줄 단위 진단으로 표시하고 규칙별 설명과 레퍼런스로 연결한다 [공식: Buildx 0.15.0 이상, 버전 의존]
- 편집 중 즉시 표시되는 가벼운 로컬 검사(알 수 없는 지시사항, JSON 배열 형식 오류 등)와 공식 Build Checks 결과를 구분하여 표시한다.

### 11.2 지시사항 및 문법 범위 (Dockerfile Reference 기준)

지시사항 18종: `FROM`, `RUN`, `CMD`, `LABEL`, `EXPOSE`, `ENV`, `ADD`, `COPY`, `ENTRYPOINT`, `VOLUME`, `USER`, `WORKDIR`, `ARG`, `ONBUILD`, `STOPSIGNAL`, `HEALTHCHECK`, `SHELL`, `MAINTAINER`(**deprecated**, `LABEL` 사용 안내). [공식]

추가로 다룰 문법:

| 항목 | 내용 |
|---|---|
| 파서 지시문 | `# syntax=docker/dockerfile:1`(최신 안정 프런트엔드), `# escape=`, `# check=`(skip, error, experimental) |
| 셸 형식과 exec 형식 | `CMD`/`ENTRYPOINT`의 JSON 배열 형식과 신호 처리 차이 (`JSONArgsRecommended`와 연결) |
| CMD와 ENTRYPOINT 조합 | 조합 표와 실제 실행 결과 비교 실습 |
| `RUN --mount` | `bind`, `cache`(패키지 캐시), `tmpfs`, `secret`, `ssh` |
| `RUN --network` | `default`, `none`, `host` |
| `RUN --security` | `sandbox`, `insecure`(entitlement 필요, 경고) |
| `COPY` 옵션 | `--from`, `--chown`, `--chmod`, `--link`, `--exclude`(Dockerfile 1.19+), `--parents`(Dockerfile 1.20+) [버전 의존] |
| `ADD` 옵션 | 원격 URL, Git 저장소, `--checksum`, `--keep-git-dir`, tar 자동 압축 해제 (`COPY`와의 차이) |
| Here-documents | `RUN <<EOF`, `COPY <<EOF` |
| 빌드 인자 | `ARG`, 전역 ARG와 단계 ARG의 범위, 미리 정의된 인자(`TARGETPLATFORM`, `TARGETOS`, `TARGETARCH`, `BUILDPLATFORM` 등) |
| 환경 변수 치환 | `$VAR`, `${VAR:-default}` 등 |
| 멀티 스테이지 | `FROM ... AS <name>`, `COPY --from=<stage>`, `--target` |

각 지시사항을 클릭하거나 선택하면 의미, 사용 방법, 관련 옵션, 예제, 흔한 실수, 관련 Build Check 규칙, 공식 레퍼런스를 확인할 수 있도록 한다.

### 11.3 Build Checks 규칙 연동

공식 Build Checks Reference의 규칙을 모두 콘텐츠로 제공하고, 실제 결과와 연결한다. [공식: https://docs.docker.com/reference/build-checks/]

`StageNameCasing`, `FromAsCasing`, `NoEmptyContinuation`, `ConsistentInstructionCasing`, `DuplicateStageName`, `ReservedStageName`, `JSONArgsRecommended`, `MaintainerDeprecated`, `UndefinedArgInFrom`, `WorkdirRelativePath`, `UndefinedVar`, `MultipleInstructionsDisallowed`, `LegacyKeyValueFormat`, `RedundantTargetPlatform`, `SecretsUsedInArgOrEnv`, `InvalidDefaultArgInFrom`, `FromPlatformFlagConstDisallowed`, `CopyIgnoredFile`, `InvalidDefinitionDescription`(experimental), `ExposeProtoCasing`, `ExposeInvalidFormat`

- 규칙 목록은 하드코딩하지 않고 콘텐츠 데이터로 관리하며, 실제 `--check` 출력에 처음 보는 규칙이 나오면 이름과 출력 메시지를 그대로 표시한다.
- 규칙별 "잘못된 예 → 올바른 예" 미니 실습을 제공한다.

### 11.4 Visual Dockerfile Builder

초보자가 GUI를 통해 Dockerfile을 구성할 수 있도록 한다.

- Base Image 선택(공식 이미지 추천, 태그·변형(slim/alpine 등) 설명)
- 패키지 설치 작업 추가(배포판별 패키지 관리자 패턴, 캐시 정리 모범 사례)
- 파일 복사
- 환경 변수, 빌드 인자 설정
- 작업 디렉터리 지정
- 포트 설명 추가(`EXPOSE`는 문서화이며 실제 게시가 아님을 표시)
- 실행 명령어 선택(exec 형식 기본)
- 사용자 설정(비 root 사용자 생성 패턴)
- Healthcheck 설정
- Multi-stage Build 구성(빌드 단계와 실행 단계 카드)

동기화 규칙:

- GUI는 Dockerfile을 **구문 트리(AST)로 해석한 결과**를 편집하며, 사용자가 직접 작성한 코드의 주석, 순서, 서식을 최대한 보존한다.
- GUI가 표현할 수 없는 지시사항이나 옵션은 "코드 블록"으로 표시하고 GUI에서 그 내용을 지우거나 바꾸지 않는다.
- 사용자는 GUI로 Dockerfile을 생성하거나 생성된 코드를 직접 수정할 수 있어야 하며, 어느 방향에서 수정해도 내용이 유실되지 않아야 한다. 동기화가 불가능한 경우 코드를 우선한다.
- 복잡한 Dockerfile은 원본 코드 편집과 공식 Docker 빌드 검증 기능을 활용할 수 있도록 한다.

### 11.5 실제 빌드 및 실행

- 이미지 이름 및 Tag 설정, 빌드 인자, 타깃 스테이지, 플랫폼
- 실제 Docker Build 실행(Build Center와 같은 빌드 엔진 사용)
- 실시간 Build 로그와 빌드 단계별 상태(각 단계: CACHED/실행/실패, 소요 시간)
- 빌드 성공 및 실패 분석(실패한 지시사항으로 편집기 이동, 관련 Troubleshooting 연결)
- 생성된 이미지 확인(크기, 레이어, History)
- 컨테이너 실행(포트 자동 제안)
- 서비스 실제 접속 확인(HTTP 응답 확인 버튼, 브라우저 열기)

GUI에서 클릭한 작업이 실제 Dockerfile, 명령어, 이미지 및 컨테이너와 연결되는 경험을 제공한다.

---

## 12. Build Center [필수]

Docker Build 공식 문서를 기반으로 개발한다.

### 12.1 주요 기능

| 영역 | 기능 |
|---|---|
| 빌드 구조 | Docker Build, BuildKit, Buildx 클라이언트와 BuildKit 서버 관계 설명 |
| Builder 관리 | `docker buildx ls`, `inspect`, `create`, `use`, `rm`, `stop`; 드라이버 종류(`docker`, `docker-container`, `kubernetes`/`remote`는 소개)와 차이 |
| Build Context | 로컬 디렉터리, 원격 Git, tar, stdin; `.dockerignore`; 컨텍스트 크기 경고 |
| Build Arguments | `--build-arg`, 기본 정의 인자 |
| Build Cache | Cache Hit / Miss, 캐시 무효화 원리, 레이어 순서 최적화, `RUN --mount=type=cache` |
| 캐시 관리 | `docker buildx du`, `docker buildx prune`(필터, 보존 용량), `docker builder prune` |
| 외부 캐시 [권장] | `--cache-from`/`--cache-to` (inline, local, registry 등) 개념과 로컬 실습 |
| Build Checks | 11.3과 공유 |
| Multi-stage Build | 단계 그래프 시각화, `--target` |
| Multi-platform Build [권장] | `--platform`, QEMU 에뮬레이션, 크로스 컴파일 전략, 멀티 노드는 소개 |
| 출력(Exporter) [권장] | `--load`, `--push`, `--output type=local/tar/image/oci/docker` |
| Build Secrets | `--secret`, `--ssh`와 `SecretsUsedInArgOrEnv` 규칙 연결 |
| Attestation [권장, 버전 의존] | `--sbom`, `--provenance` 및 이미지 인덱스에 저장되는 구조 |
| Bake [권장] | `docker buildx bake`, `docker-bake.hcl`/Compose 파일 기반 여러 타깃 빌드 |
| 빌드 메타데이터 | `--metadata-file`로 이미지 다이제스트 등 결과 수집 |
| 빌드 이력 [버전 의존] | Buildx가 지원하면 빌드 이력 조회 기능 활용, 없으면 DAC 자체 이력 사용 |
| 이미지 크기 비교 | 빌드 결과 간 크기·레이어 수 비교 |
| 로그 및 오류 분석 | 진행 출력 모드(`--progress=plain` 등), 실패 단계 강조 |

### 12.2 최적화 실습 (실제 비교)

- **일반 빌드 vs Multi-stage Build:** 같은 애플리케이션을 두 방식으로 실제 빌드하여 이미지 크기, 레이어 수, 포함된 도구를 나란히 비교한다.
- **Base image 변형 비교:** 같은 애플리케이션을 일반/slim/alpine 계열로 빌드하여 크기와 차이(라이브러리, 셸 유무)를 비교한다.
- **캐시 실험:** Dockerfile의 특정 줄 또는 소스 파일 하나를 바꾸고 다시 빌드한 뒤, 실제 Build 로그의 `CACHED` 표시와 다시 실행된 단계를 레이어 그림에 연결한다. 의존성 설치를 소스 복사보다 먼저 두는 순서 최적화의 효과를 시간으로 비교한다.
- **캐시 마운트 효과:** 패키지 설치에 `RUN --mount=type=cache`를 썼을 때와 쓰지 않았을 때의 재빌드 시간 비교.
- **`.dockerignore` 효과:** 대용량 파일이 있는 컨텍스트에서 전송 크기와 빌드 시간 비교.

### 12.3 멀티 플랫폼 빌드 환경 진단

- containerd image store 사용 여부 확인(Engine 29 신규 설치는 기본 사용). 사용하지 않으면 `daemon.json`의 `"features": {"containerd-snapshotter": true}` 설정 또는 `docker-container` 드라이버 Builder 사용 방법을 안내한다. [공식]
- QEMU 에뮬레이션: 공식 BuildKit에 QEMU가 포함되어 대부분 추가 설치가 필요 없으며, 에뮬레이션이 실패할 때만 `docker run --privileged --rm tonistiigi/binfmt --install all`을 안내한다(특권 컨테이너 실행 경고). [공식]
- VMware amd64 환경에서 arm64 이미지를 빌드하면 에뮬레이션 때문에 느리다는 점을 실제 시간으로 보여준다.

빌드 전후 비교 및 이미지 최적화 효과를 시각적으로 표현한다. Buildx의 추가 기능은 현재 환경 지원 여부에 따라 자연스럽게 활용할 수 있도록 한다.

---

## 13. Network Administration [필수]

Docker Networking 공식 문서를 기반으로 개발한다.

### 13.1 주요 기능

- Network List, Create, Inspect, Remove, Prune
- Container Connect, Disconnect (별칭, 고정 IP 지정)
- Network Driver 선택과 설명
- Subnet, Gateway, IP Range, IPAM 설정
- IPv6 활성화 [권장]
- `--internal` 네트워크(외부 통신 차단) [권장]
- 컨테이너 IP 주소, MAC 주소
- DNS 및 이름 기반 통신(사용자 정의 네트워크의 내장 DNS)
- Port Publishing, Port Mapping (호스트 IP 바인딩: `127.0.0.1:8080:80`처럼 로컬에만 게시하는 방법 포함)
- Network Alias

### 13.2 네트워크 유형

| 드라이버 | DAC 제공 수준 |
|---|---|
| Default Bridge (`bridge`, `docker0`) | 필수. 기본 bridge에서는 이름 기반 DNS가 없음을 실습으로 확인. 기본 bridge에서 `--link` 사용 시 최신 Engine이 경고함을 안내 [공식: Engine 29.6 릴리스 노트] |
| User-defined Bridge | 필수. 권장 방식으로 설명 |
| Host | 필수. 포트 게시가 필요 없고 격리가 없음을 비교 |
| None | 필수. 네트워크 격리 실습 |
| Macvlan | 권장. 생성 폼과 개념 설명. VMware 가상 NIC의 promiscuous 모드 요구 등 환경 제약을 안내하고 실측 결과를 기록 |
| IPvlan | 권장. Macvlan과 비교 설명 |
| Overlay | 제외 (Swarm 의존). 개념 소개만 |

### 13.3 시각화와 개념 학습

실제 컨테이너와 네트워크 정보를 기반으로 자동 구성도를 제공한다(호스트, `docker0`/사용자 정의 브리지, veth 쌍, 컨테이너, 게시된 포트).

다음 개념을 그림과 실습으로 연결한다.

- Host와 Container의 네트워크 차이 (network namespace)
- Virtual Ethernet(veth) 쌍
- Bridge
- 컨테이너 간 통신
- 서비스 이름 기반 통신 (내장 DNS `127.0.0.11`)
- Host Port와 Container Port
- NAT 및 포트 포워딩
- EXPOSE와 실제 Port Publishing의 차이
- **Docker와 Linux 방화벽의 관계:** Docker가 게시한 포트는 ufw 규칙을 우회한다(NAT 테이블에서 먼저 처리되기 때문). firewalld 사용 시 `docker` zone이 만들어진다. 사용자 규칙은 iptables의 `DOCKER-USER` 체인에 추가해야 한다. nftables 백엔드는 experimental이다. [공식]
- 네트워크 격리(서로 다른 사용자 정의 네트워크 간 통신 불가 실습)

사용자가 네트워크를 생성하거나 컨테이너를 연결하면 실제 구성도에 반영되도록 한다.

실제 통신 결과와 네트워크 설정을 함께 검증할 수 있도록 한다. 예: 진단용 컨테이너에서 `ping`/`nslookup`/HTTP 요청을 실행하는 "통신 테스트" 버튼과 결과 표시. 진단용 이미지는 공식 이미지(예: `busybox`, `alpine`)를 사용한다.

---

## 14. Volume 및 Storage Administration [필수]

Docker Storage 공식 문서를 기반으로 개발한다.

### 14.1 주요 기능

- Volume List, Create(드라이버, 드라이버 옵션, 라벨), Inspect, Remove, Prune(익명 볼륨 기본 대상, `--all` 영향 범위 미리보기)
- Named Volume, Anonymous Volume
- Bind Mount (읽기 전용, 바인드 전파는 소개)
- tmpfs Mount (크기, 모드)
- `--mount`와 `-v` 문법 비교, 볼륨 하위 경로 마운트(`volume-subpath`) [버전 의존]
- Image mount (`--mount type=image`, Engine 29.7부터 experimental 해제) [버전 의존, 공식: 릴리스 노트]
- 컨테이너와 저장소 관계(어떤 컨테이너가 어떤 볼륨을 쓰는지)
- 데이터 저장 위치(Mountpoint)
- 데이터 크기 및 디스크 사용량(`docker system df -v`)
- 볼륨 내용 탐색(임시 컨테이너로 파일 목록 조회) [권장]
- Volume Backup 및 Restore: 공식 문서의 `--volumes-from` + `tar` 방식으로 백업 파일을 만들고 복원한다
- 사용하지 않는 Volume 확인

### 14.2 개념 및 실습

다음 개념을 실제 실습과 애니메이션으로 이해하도록 구성한다.

- 컨테이너의 Writable Layer
- 컨테이너 제거와 데이터의 관계
- Named Volume의 생애주기
- Bind Mount와 Host 파일시스템(호스트 파일 수정이 즉시 반영되는 실습)
- 컨테이너 간 데이터 공유
- 데이터베이스 영속성
- Storage Driver(classic, overlay2)와 snapshotter(containerd image store, overlayfs)
- OverlayFS(lowerdir/upperdir/merged 개념)
- containerd Image Store

대표적인 실습 예시:

1. 컨테이너 생성
2. 실습 데이터 저장
3. 컨테이너 제거
4. 컨테이너 재생성
5. 데이터 유지 여부 확인
6. Volume 사용 여부에 따른 결과 비교

교육용 자원을 이용한 실제 실습 결과와 개념도를 연결한다.

텍스트 설명만으로 끝나지 않고 사용자가 직접 버튼을 누르며 데이터 영속성을 확인하도록 한다.

---

## 15. Registry 및 Docker Hub [필수]

Docker Hub 및 공식 Registry 관련 문서를 기반으로 구성한다.

### 15.1 주요 기능

- Docker Hub 이미지 탐색 (`docker search` 및 Hub 공개 정보)
- Docker Official Images, Verified Publisher 등 신뢰 배지 표시
- 이미지 상세 정보, Tag 탐색, 플랫폼 및 아키텍처 확인
- Docker Pull, Tag, Push
- Registry Login, Logout (토큰 사용 권장 안내)
- Private Registry 연결
- Local Registry 실습 (공식 `registry` 이미지로 `localhost:5000` 레지스트리 실행 → tag → push → 로컬 이미지 삭제 → pull)
- 이미지 저장 및 불러오기 (save/load와 registry 배포의 차이)
- Registry 인증 구조 (`~/.docker/config.json`, credential store/helper, 토큰)
- 이미지 배포 및 버전 관리 (시맨틱 태그, `latest`의 의미, 다이제스트 고정)
- 이미지 이름 구조: `[registry/][namespace/]repository[:tag][@digest]`, 생략 시 `docker.io/library/` 기본값

### 15.2 운영상 주의 사항 (공식 문서 기준)

- **Pull 사용 제한:** 비인증 사용자는 IPv4 주소(또는 IPv6 /64) 기준 6시간당 100회, Personal 인증 사용자는 6시간당 200회. Pro/Team/Business는 무제한. 제한 초과 오류(긴 메시지와 문서 링크 포함)와 남용 방지 제한(`429 Too Many Requests` 단독)을 구분하여 안내한다. [공식: https://docs.docker.com/docker-hub/usage/]
- 실습이 많은 교육 환경을 위해 로그인 권장, 이미 받은 이미지 재사용, Local Registry 활용 방법을 안내한다.
- **Insecure registry:** Engine 29.10부터 `insecure-registries`를 명시적으로 설정한 경우 loopback 레지스트리(127.0.0.0/8, ::1)를 자동으로 insecure로 취급하지 않는다. Local Registry 실습에서 HTTP 오류가 나면 이 변경 사항과 설정 방법을 안내한다. [공식: Engine 29.10.0 릴리스 노트]
- 인증 정보는 Docker CLI의 credential store 등 현재 환경의 표준 방식을 그대로 사용하며, DAC는 비밀번호나 토큰을 자체 DB에 저장하지 않는다.

Docker Hub 공식 이미지의 특성과 역할을 소개한다.

Nginx, Apache HTTP Server(`httpd`), Ubuntu, Debian, Alpine, BusyBox, Python, Node.js, OpenJDK 계열(공식 이미지 상태와 대체 이미지 안내는 Docker Hub 실제 정보 기준), Tomcat, MariaDB, MySQL, PostgreSQL, Redis, WordPress, registry 등의 대표적인 이미지 활용법을 교육 콘텐츠와 연결한다.

공식 이미지 여부, 지원 태그, 지원 아키텍처, deprecated 여부는 실제 Docker Hub 데이터와 공식 자료를 기준으로 표시하고 하드코딩하지 않는다. Hub에 접근할 수 없으면 마지막으로 확인한 정보임을 날짜와 함께 표시한다.

---

## 16. Compose Studio [필수]

DAC의 가장 중요한 개발 및 교육 기능 중 하나이다.

Docker Compose 공식 문서와 Compose File Reference(Compose Specification)를 기반으로 실제 Compose 프로젝트를 작성하고 배포할 수 있는 작업 공간을 개발한다.

### 16.1 YAML Editor

- `compose.yaml` 작성 (기본 파일명은 `compose.yaml`; `compose.yml`, `docker-compose.yaml`, `docker-compose.yml`은 하위 호환으로 인식)
- 기존 Compose 파일 불러오기, 프로젝트 디렉터리 선택
- YAML 문법 강조, 줄 번호, 접기
- Compose Spec JSON Schema 기반 자동완성과 호버 설명
- 직접 편집, 파일 저장
- 구성 파일 비교(diff): 저장본 vs 편집본, 원본 vs override, 선언 vs 실행 중
- `.env` 파일 작성 및 수정, `env_file` 연결
- Dockerfile 연결 (Dockerfile Studio로 이동)
- 프로젝트 파일 관리
- YAML 구문 검증 (로컬 파서)
- **실제 `docker compose config` 검증:** 보간, 병합, include가 적용된 최종 모델을 보여주고 오류를 편집기 위치로 연결한다. `--format json` 출력을 시각화의 기준 데이터로 사용한다.
- 최상위 `version` 키는 쓰지 않는다. 사용자가 작성하면 더 이상 필요 없는 legacy 항목이라는 경고와 함께 Legacy versions 문서로 연결한다.

### 16.2 Compose Specification 범위

Compose File Reference를 기준으로 주요 구성 요소를 콘텐츠와 자동완성에 반영한다. [공식: https://docs.docker.com/reference/compose-file/]

| 분류 | 항목 |
|---|---|
| 최상위 요소 | `name`, `services`, `networks`, `volumes`, `configs`, `secrets`, `include`, `models` [선택], `jobs` [Experimental, 버전 의존] |
| 서비스 기본 | `image`, `build`(context, dockerfile, args, target, cache_from, platforms, secrets 등 Build Specification), `container_name`, `hostname`, `command`, `entrypoint`, `working_dir`, `user`, `labels`, `platform`, `pull_policy` |
| 환경 | `environment`, `env_file`, 보간(`${VAR}`, `${VAR:-default}`, `${VAR:?error}`), `.env` 우선순위 |
| 네트워크 | `ports`(짧은/긴 문법), `expose`, `networks`(aliases, ipv4_address), `network_mode`, `extra_hosts`, `dns` |
| 저장소 | `volumes`(짧은/긴 문법, bind/volume/tmpfs), `tmpfs`, 최상위 `volumes`의 `external`, `driver` |
| 의존성·상태 | `depends_on`(짧은 문법, `condition: service_started / service_healthy / service_completed_successfully`, `restart`, `required`), `healthcheck`, `restart`, `stop_signal`, `stop_grace_period`, `init` |
| 자원 | `deploy.resources.limits/reservations`(cpus, memory, pids), `mem_limit`/`cpus` 등 서비스 수준 속성, `ulimits` |
| 설정·비밀 | `configs`, `secrets`(파일·환경 변수 원본, 컨테이너 내 `/run/secrets/` 마운트) |
| 개발 | `develop.watch`(Compose Watch, 16.5) |
| 구성 재사용 | `profiles`, `extends`, `include`, 다중 파일 병합(`-f a.yaml -f b.yaml`, `compose.override.yaml` 자동 병합), YAML anchor/alias(fragments), `x-` 확장 필드(extensions), 병합 규칙(merge) |
| 보안 | `read_only`, `cap_add`/`cap_drop`, `security_opt`, `privileged` 경고 |
| 기타 | `logging`, `scale`/`deploy.replicas`, `gpus` [선택], `post_start`/`pre_stop` 수명 주기 훅 [버전 의존] |

각 YAML 항목의 의미, 사용 방식, 예제, 흔한 실수, 공식 레퍼런스를 연결한다. 실제 지원 여부는 설치된 Compose 버전을 감지하여 표시한다(예: Compose v5.6부터 지원하지 않는 속성에 대한 경고 출력, v5.7의 `umask` 속성, v5.8의 `jobs`). [공식: Compose 릴리스]

### 16.3 Visual Compose Builder

GUI를 통해 여러 서비스의 구성 요소를 추가하고 수정할 수 있도록 한다.

- 서비스 추가 (빈 서비스, 공식 이미지 프리셋, Project Templates에서 가져오기, Containers 화면의 `docker run` 설정 가져오기)
- 서비스 이름 설정 (DNS 이름이 된다는 점 강조)
- 이미지 선택
- Dockerfile 및 Build Context 연결
- 환경 변수 설정 (`.env` 변수와 비밀 값 구분)
- 포트 연결
- 네트워크 생성 및 연결
- 볼륨 생성 및 연결
- 서비스 의존성 설정 (조건 선택: started/healthy/completed_successfully)
- Healthcheck 설정
- Restart Policy
- 리소스 설정
- profiles 지정
- Watch 규칙 설정

동기화 규칙:

- GUI에서 구성한 정보에 따라 Compose YAML이 생성된다.
- 사용자가 YAML을 직접 수정하면 가능한 범위에서 GUI 및 구성도에 반영한다. YAML 수정은 주석·순서·anchor를 보존하는 Document 단위 편집으로 처리한다.
- GUI가 표현하지 못하는 구조(복잡한 anchor 병합, 확장 필드, 미지원 속성)는 "코드 전용" 표시로 남기고 GUI에서 덮어쓰지 않는다.
- 구조적으로 복잡한 YAML은 원본 코드 편집을 유지하고 실제 `docker compose config` 검증 결과를 활용한다.

### 16.4 실제 Compose 운영

| 분류 | 명령 |
|---|---|
| 검증·조회 | `config`(`--services`, `--volumes`, `--profiles`, `--hash`, `--format json`), `ls`, `ps`(`--format json`), `images`, `top`, `port`, `version` |
| 준비 | `pull`, `build`(`--no-cache`, `--pull`), `create` |
| 실행 | `up`(`-d`, `--build`, `--force-recreate`, `--no-deps`, `--remove-orphans`, `--wait`, `--watch`, `--scale`, `--profile`), `run`(일회성 작업, `--rm`), `exec` |
| 제어 | `start`, `stop`, `restart`, `pause`, `unpause`, `kill` |
| 정리 | `down`(`--volumes` 영향 경고, `--rmi`, `--remove-orphans`), `rm` |
| 관찰 | `logs`(`-f`, `--since`, `--tail`, 서비스별), `events`(`--json`), `stats` |
| 파일 | `cp` |
| 개발 | `watch` |
| 배포 [선택] | `push`, `publish`(OCI artifact로 Compose 애플리케이션 게시, 소개 수준) |

- 실제 Compose 프로젝트를 선택하고 관리할 수 있도록 한다(`docker compose ls --all`, 프로젝트 이름 `-p`/`name:` 규칙 설명).
- 실행 중인 서비스, 네트워크, 볼륨, 이미지 및 전체 프로젝트 상태를 시각화한다.
- **변경 감지:** Compose는 서비스 설정의 해시를 컨테이너 라벨(`com.docker.compose.config-hash`)에 저장하고 `up` 시 비교하여 재생성 여부를 결정한다. DAC는 `docker compose config --hash`와 실행 중 컨테이너 라벨을 비교하여 "재생성될 서비스"를 미리 보여준다. [실측으로 확인 후 문서화]
- 변경 사항을 적용하고 실제로 서비스가 어떻게 재생성되는지(어떤 컨테이너가 Recreate/Start/Running 유지되는지) 진행 로그와 구성도 애니메이션으로 확인하는 교육 경험을 제공한다.
- `down`과 `down --volumes`, `stop`의 차이(데이터 보존 여부)를 실행 전에 그림으로 보여준다.

### 16.5 Compose Watch (개발 루프) [권장]

- `develop.watch` 규칙: `path`, `action`(`sync`, `rebuild`, `sync+restart`, `sync+exec`), `target`, `ignore`, `include`, `initial_sync`. `image`만 쓰는 서비스가 아니라 `build`가 있는 서비스에서 동작한다. [공식: https://docs.docker.com/compose/how-tos/file-watch/]
- `docker compose up --watch`와 `docker compose watch`(애플리케이션 로그와 빌드·동기화 로그 분리)의 차이를 보여준다.
- Project Templates의 Python/Node.js 프로젝트에서 소스를 수정하면 컨테이너에 즉시 반영되는 실습을 제공한다.

### 16.6 Architecture Visualization

Compose YAML의 선언된 구성을 분석하여 아키텍처 구성도를 생성한다. 분석 기준은 `docker compose config --format json`의 최종 모델이다(병합·보간·include 적용 후).

실제 Docker Inspect 및 Compose 라벨(`com.docker.compose.project`, `com.docker.compose.service` 등)을 활용하여 실행 중인 구성도도 생성한다.

다음 두 가지를 구분하여 비교할 수 있도록 한다.

- Desired Configuration — Compose 파일에 정의된 구성
- Running Configuration — 실제 실행 중인 Docker 환경

차이(서비스 누락, 고아 컨테이너, 설정 해시 불일치, 포트 차이, 스케일 차이)를 색상과 목록으로 표시한다.

서비스, 컨테이너, 포트, 네트워크 및 볼륨의 관계를 직관적으로 표현한다. depends_on 관계는 시작 순서 애니메이션으로 재생할 수 있다.

GUI, YAML, CLI, 실제 실행 결과 및 아키텍처 시각화가 하나의 흐름으로 연결되어야 한다.

---

## 17. Engine & Security (v2 신설) [필수]

v1의 Installation Center 6.5(daemon.json, 데이터 위치, Context)와 Settings의 Docker 환경 설정을 하나의 메뉴로 묶고 공식 문서 기반 운영·보안 기능을 보강한다.

### 17.1 daemon.json 편집기

- `/etc/docker/daemon.json`을 읽어 폼 + JSON 편집기로 보여준다(파일이 없으면 "기본값 사용 중" 표시).
- 주요 설정 항목: `log-driver`/`log-opts`, `data-root`, `features.containerd-snapshotter`, `live-restore`, `default-address-pools`, `dns`, `registry-mirrors`, `insecure-registries`, `default-ulimits`, `userns-remap`, `ipv6`, `firewall-backend` [experimental], `default-stop-timeout` [버전 의존] 등. 목록은 `dockerd` 레퍼런스를 기준으로 콘텐츠 데이터로 관리한다.
- 적용 흐름: 변경 전후 diff 표시 → `dockerd --validate --config-file <임시파일>`로 검증 → 백업 생성 → Privileged Helper로 저장 → `systemctl restart docker`(또는 지원 항목은 reload) → 상태 재확인 → 실패 시 백업으로 자동 복구.
- 재시작 시 실행 중인 컨테이너에 미치는 영향(`live-restore` 여부, 재시작 정책)을 미리 안내한다.
- 로그·스토리지 등 **새로 생성되는 컨테이너에만 적용되는 설정**을 표시한다. [공식: logging 문서]

### 17.2 로깅

- 지원 드라이버: `none`, `local`, `json-file`(기본), `syslog`, `journald`, `gelf`, `fluentd`, `awslogs`, `splunk`, `gcplogs` (`etwlogs`는 Windows 전용) [공식]
- 기본 권장 예시:

```json
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" }
}
```

`log-opts` 값은 문자열이어야 한다는 점을 검증한다. [공식: https://docs.docker.com/engine/logging/configure/]

- 컨테이너별 로그 크기와 위치를 보여주고 과도한 로그를 경고한다.

### 17.3 보안

- **Daemon 접근 = root 권한:** docker 그룹과 socket 권한의 의미, socket을 컨테이너에 마운트하는 위험, TCP로 API를 노출할 때 TLS 필요성(DAC는 원격 노출 기능을 제공하지 않고 교육만 한다).
- 컨테이너 보안 점검표 [권장]: root로 실행되는 컨테이너, `--privileged`, 위험한 capability, socket 마운트, 호스트 네트워크·PID 사용, 읽기 전용이 아닌 루트 파일시스템, 게시된 포트(0.0.0.0 바인딩) 목록화.
- 커널 보안 기능 소개와 실제 상태: seccomp 기본 프로필, AppArmor 기본 프로필(`docker-default`), capabilities, user namespace(`userns-remap`), Rootless mode. 실제 상태는 `docker info`의 Security Options로 표시한다.
- 최근 기본 seccomp 프로필 변경과 같은 버전별 동작 차이는 릴리스 노트로 연결한다(예: Engine 29.4.2의 `AF_ALG`, `socketcall(2)` 차단). [공식: 릴리스 노트]
- 이미지 보안: 공식/검증 이미지 사용, 다이제스트 고정, 최소 이미지, 비 root 사용자, 비밀을 ARG/ENV에 넣지 않기(Build Checks 연결), SBOM. Docker Scout는 소개만 한다(설치·로그인 필요) [선택].

### 17.4 방화벽 연동 정보

- 현재 iptables 변형(`iptables-nft`/`iptables-legacy`), ufw/firewalld 상태, Docker가 만든 체인(`DOCKER`, `DOCKER-USER` 등) 조회(읽기 전용).
- 게시된 포트가 ufw를 우회한다는 경고와 `127.0.0.1` 바인딩 또는 `DOCKER-USER` 체인 규칙으로 제한하는 방법 안내. [공식]
- 방화벽 규칙의 변경 기능은 제공하지 않는다(FAC 영역). 안전한 확인 명령과 공식 문서만 제공한다.

### 17.5 Docker Context [권장]

- `docker context ls`, `inspect`, `use`, `create`(로컬 socket, SSH 원격은 소개), `rm`
- 현재 Context가 DAC 연결 대상과 같은지 표시. `DOCKER_HOST`, `DOCKER_CONTEXT` 환경 변수 우선순위 설명.

### 17.6 시스템 자원 정리

- `docker system df`(요약, `-v` 상세) 시각화
- 정리 대상별 미리보기와 실행: `container prune`, `image prune`(`-a`), `volume prune`(`--all`), `network prune`, `builder prune`, `system prune`(`-a`, `--volumes`)
- 실행 전 "삭제될 항목 목록과 회수될 용량"을 계산하여 보여준다. 필터(`until`, `label`)를 지원한다.
- 기본 대상은 DAC 실습 자원 라벨(5.6)로 제한하는 "실습 자원만 정리" 버튼을 제공한다.

---

## 18. Terminal, Monitoring 및 Troubleshooting

### 18.1 Terminal 및 CLI [필수]

- 컨테이너 내부 터미널 (xterm.js, 셸 자동 감지 `bash`→`sh`, 크기 조절, 복사·붙여넣기)
- 실행 명령어 표시와 복사(한 줄/여러 줄 형식 선택, 긴 명령은 `\` 줄바꿈으로 자연스럽게 정렬)
- Docker 작업 이력
- 실행 결과 및 오류 출력 (stdout/stderr 구분, 종료 코드)
- 명령어별 공식 레퍼런스
- Docker CLI 명령어 가이드 (관리 명령 `docker container ...` 형식과 단축 형식 `docker ps` 대응 표)
- `--format` Go 템플릿과 `--filter` 학습 도구 [권장]: 템플릿을 입력하면 실제 결과를 미리 보여준다

GUI에서 실행한 작업에 대응하는 실제 CLI를 확인하고 복사할 수 있도록 한다.

API로 수행한 작업은 실제 호출 방식과 대응하는 CLI 예시를 구분하여 표시한다. 예:

```
[Engine API]  POST /v1.57/containers/create?name=web   (body: Image, HostConfig.PortBindings ...)
              POST /v1.57/containers/{id}/start
[대응 CLI]    docker container run -d --name web -p 8080:80 nginx
[직접 호출]   curl --unix-socket /var/run/docker.sock -X POST http://localhost/v1.57/containers/{id}/start
```

(버전 번호는 실제 협상된 값으로 표시한다.)

**호스트 셸:** DAC는 임의의 호스트 셸 터미널을 웹으로 제공하지 않는다(보안상 이유). 호스트 명령이 필요한 학습은 복사 가능한 명령과 결과 예시로 안내한다. [v2 결정]

사용자는 DAC를 활용하면서 자연스럽게 Docker CLI에도 익숙해질 수 있어야 한다.

### 18.2 Monitoring [필수]

실제 시스템 및 Docker 데이터를 활용한다.

- CPU 사용량, Memory 사용량(제한 대비 비율), Network I/O, Block I/O, PIDs
- 컨테이너 상태, Healthcheck 상태와 최근 결과 로그, Restart Count
- 컨테이너 로그 (다중 컨테이너 동시 보기, 검색, 일시정지)
- Docker Events (유형·동작·자원 필터, 타임라인)
- Docker Disk Usage
- Compose 프로젝트별 자원 현황 (`docker compose stats` 또는 라벨 기반 집계)
- 호스트 자원과 컨테이너 자원 비교

차트 및 실시간 시각화를 활용한다. stats 스트림은 화면에 보이는 컨테이너만 구독하여 부하를 줄인다.

### 18.3 Troubleshooting [필수]

Docker 공식 문서에서 실제 운영과 장애 해결에 필요한 내용을 조사한다.

주요 학습 및 분석 영역:

| 영역 | 증상 예 | 진단 데이터 |
|---|---|---|
| Docker 미설치 | `docker: command not found` | 패키지 상태 |
| Daemon 미실행 | `Cannot connect to the Docker daemon` | `systemctl status docker`, `journalctl -u docker` |
| Socket 권한 오류 | `permission denied ... docker.sock` | 그룹 소속, 재로그인 여부 |
| daemon.json 오류 | 재시작 실패 | `dockerd --validate`, journal |
| APT 설치 오류 | GPG 키, 저장소, 잠금, 충돌 패키지 | 설치 로그 |
| 이미지 다운로드 실패 | 이름/태그 오류, 네트워크, 프록시 | Pull 로그 |
| Hub 사용 제한 | `toomanyrequests` | 인증 상태 |
| Registry 인증 오류 | `unauthorized` | `config.json`, credential store |
| Insecure registry | HTTP 응답/인증서 오류 | `insecure-registries` 설정 |
| 컨테이너 비정상 종료 | Exit code 1/126/127/137/139/143 | Exit code 해석표, 로그, OOMKilled |
| 포트 충돌 | `port is already allocated` / `address already in use` | 사용 중 포트 조회 |
| 컨테이너 이름 충돌 | `Conflict. The container name ... is already in use` | 기존 컨테이너 |
| 네트워크 연결 실패 | 서로 다른 네트워크, 기본 bridge 이름 해석 | 네트워크 구성도 |
| DNS 및 이름 해석 | 호스트 DNS, 내장 DNS | `/etc/resolv.conf`(컨테이너) |
| Volume 및 Bind Mount | 권한(UID 불일치), 경로 없음, 빈 디렉터리 덮어씀 | inspect Mounts |
| Dockerfile 빌드 실패 | 지시사항 오류, 명령 실패 | 빌드 로그, Build Checks |
| Build Context 문제 | 파일 없음, 과도한 컨텍스트 | `.dockerignore`, 컨텍스트 목록 |
| Compose YAML 오류 | 들여쓰기, 타입 오류, 알 수 없는 속성 | `docker compose config` |
| 환경 변수 문제 | 보간 누락, 우선순위 | `config` 결과 비교 |
| 서비스 시작 순서 | DB 준비 전 앱 시작 | depends_on 조건, healthcheck |
| Healthcheck 실패 | unhealthy | Health 로그 |
| 메모리 부족 및 OOM | Exit 137, OOMKilled | stats, 제한 값 |
| 디스크 공간 부족 | `no space left on device` | `system df`, 로그 크기 |
| 플랫폼·아키텍처 불일치 | `exec format error`, platform 경고 | 이미지 플랫폼 |
| 방화벽 관련 | ufw로 막았는데 접속됨 | 17.4 정보 |
| 32-bit 프로그램 오류 | 최근 seccomp 변경 영향 | 릴리스 노트 |

- 증상 → 가능한 원인 → 확인 명령(실행 버튼) → 해결 방법 → 공식 문서 구조로 콘텐츠를 `content/troubleshooting/`에 데이터로 관리한다.
- DAC의 작업이 실패하면 오류 메시지를 이 데이터와 매칭하여 관련 항목을 자동으로 제안한다.
- **장애 재현 실습 [권장]:** 포트 충돌, 이름 충돌, OOM, 잘못된 명령, healthcheck 실패, DNS 실패 등을 안전한 실습 자원으로 일부러 발생시키고 진단·해결해 보는 시나리오를 제공한다.

실제 오류 메시지, 로그, 관련 자원 및 설정을 활용하여 사용자가 원인을 확인할 수 있도록 한다.

공식 문서와 연결되는 진단 및 해결 가이드를 제공한다.

오류를 단순히 숨기지 않고 중요한 교육 자료로 활용한다.

---

## 19. Easy Center [필수]

Easy Center는 DAC의 대표적인 초보자 교육 기능이다.

Docker는 하나의 일관된 기술 생태계이므로 KSC처럼 여러 독립적인 보안 기술 분야를 연결하는 복잡한 구조보다 하나의 연속적인 Docker 학습 과정으로 구성할 수 있다.

사용자가 Docker 설치부터 실제 애플리케이션 배포까지 순서대로 경험하도록 한다. Docker Learn의 "Get started with Docker containers" 경로(컨테이너와 이미지 → 애플리케이션 실행 → 데이터 유지 → Compose로 데이터베이스와 함께 실행)의 흐름을 반영하되, DAC는 설치와 운영까지 확장한다. [공식: https://docs.docker.com/learn/]

### 19.1 기본 학습 흐름

v1의 18단계를 유지하면서 5개 장(Chapter)으로 묶고, 설치 직후의 권한 처리와 마지막 정리 단계를 보강했다.

| 장 | 단계 | 실습 주제 | 연결 기능 | 핵심 결과물 (다음 단계에서 재사용) |
|---|---|---|---|---|
| **1. 준비** | 00 | 내 환경 살펴보기 (OS, 가상화, 디스크, Docker 미설치 확인) | Dashboard | 환경 리포트 |
| | 01 | Docker 설치 및 검증 (APT 저장소, hello-world, docker 그룹·재로그인) | Installation Center | 설치된 Engine |
| | 02 | Docker Engine과 내부 구조 이해 (CLI → API → dockerd → containerd → runc) | Architecture | 실제 구성 스냅샷 |
| **2. 컨테이너** | 03 | 첫 번째 이미지 다운로드 (태그, 다이제스트, 레이어) | Images | `nginx` 이미지 |
| | 04 | 첫 번째 컨테이너 실행 | Containers | `dac-web` 컨테이너 |
| | 05 | Port Mapping 및 서비스 접속 (브라우저로 확인, 127.0.0.1 바인딩) | Containers, Networks | 접속 가능한 웹 |
| | 06 | 컨테이너 내부 터미널 및 로그 | Terminal & Logs | 수정한 웹 페이지 |
| | 07 | 컨테이너 생애주기 (stop, start, pause, rm, 재시작 정책) | Containers | 상태 전이 기록 |
| **3. 데이터와 네트워크** | 08 | Volume 및 Bind Mount (삭제 후 데이터 유지 비교) | Volumes | `dac-data` 볼륨 |
| | 09 | Docker Network 및 컨테이너 통신 (기본 bridge vs 사용자 정의, DNS) | Networks | `dac-net` 네트워크 |
| **4. 이미지 만들기** | 10 | 첫 번째 Dockerfile 작성 | Dockerfile Studio | 앱 소스 + Dockerfile |
| | 11 | 나만의 Docker 이미지 빌드 및 실행 | Build Center | `dac-app:1.0` |
| | 12 | 이미지 레이어 및 캐시 이해 (변경 후 재빌드 비교, Build Checks) | Build Center | 캐시 비교 리포트 |
| | 13 | Multi-stage Build 및 이미지 최적화 | Build Center | `dac-app:1.1` 크기 비교 |
| | 14 | 이미지 Tag 및 Registry 활용 (Local Registry push/pull) | Registry | `localhost:5000/dac-app` |
| **5. 애플리케이션 배포와 운영** | 15 | Docker Compose YAML 작성 (앞 단계의 `docker run` 설정을 YAML로) | Compose Studio | `compose.yaml` |
| | 16 | 멀티 컨테이너 애플리케이션 배포 (Web + App + DB, healthcheck, depends_on) | Compose Studio | 3-Tier 프로젝트 |
| | 17 | 실제 프로젝트 수정 및 재배포 (설정 변경 → 재생성 확인, Compose Watch) | Compose Studio | v2 배포 |
| | 18 | 모니터링 및 트러블슈팅 (일부러 장애를 만들고 해결) | Monitoring, Troubleshooting | 장애 해결 기록 |
| | 19 | 정리와 다음 단계 (실습 자원 정리, system df, 보안 체크리스트, 수료 요약) | Engine & Security | 학습 요약 카드 |

위 학습 흐름은 기본 구성이며 Docker Learn 및 공식 기술 문서를 조사하여 교육적으로 더욱 효과적인 순서로 조정할 수 있다. 조정 시 변경 이유를 `docs/CONTENT_VERIFICATION.md`에 기록한다.

### 19.2 단계 정의 형식

각 단계는 `content/easy/<step-id>.yaml`로 정의하며 화면 코드와 분리한다.

```yaml
id: easy-05-port-mapping
chapter: 2
title: { ko: "포트를 열고 접속하기", en: "Publish a port and connect" }
goal: { ko: "컨테이너 안의 웹 서버에 내 브라우저로 접속합니다.", en: "..." }
requires:                       # 사전 조건 (자동 점검)
  - docker.running
  - image.exists: nginx
produces:                       # 이 단계가 만드는 자원 (라벨 자동 부여)
  - container: dac-web
visual: scene-port-publishing   # 개념 애니메이션 장면 ID
actions:                        # Action Registry ID + 인자
  - id: container.run
    args: { image: nginx, name: dac-web, ports: ["127.0.0.1:8080:80"] }
verify:                         # 검증 조건 (실제 상태로 판정)
  - container.running: dac-web
  - http.get: { url: "http://127.0.0.1:8080", expectStatus: 200 }
explain: learn/port-mapping#result
deepDive: [learn/networking-nat, learn/expose-vs-publish]
refs: [cli-container-run-publish, network-port-publishing]
reset:                          # 단계 초기화
  - container.remove: { name: dac-web, force: true }
```

- **검증은 실제 Docker 상태로 판정**한다. 버튼을 눌렀다는 사실만으로 완료 처리하지 않는다.
- 사전 조건이 충족되지 않으면 무엇이 필요한지와 "앞 단계 자동 준비" 버튼을 제공한다(예: 이미지가 없으면 Pull).
- 각 단계는 "초기화" 기능으로 다시 실습할 수 있다.

### 19.3 Easy Center 사용자 경험

초보자는 어떤 명령어를 실행해야 하는지, 다음에 무엇을 해야 하는지 알기 어렵다.

Easy Center는 복잡한 옵션을 처음부터 보여주는 대신 현재 실습에 필요한 기능을 쉽게 제공한다.

각 단계의 기본 화면 흐름:

1. 현재 실습 주제와 목표 (한 문장)
2. 무엇을 체험하는지 간단한 설명
3. 직관적인 그림 또는 애니메이션 (개념도 배지)
4. 실제 실행 버튼
5. 실행된 명령어 (복사 가능)
6. 실제 결과 (실제 환경 배지)
7. 결과에 대한 짧은 설명 ("방금 일어난 일")
8. 관련 상세 학습 (Learning Center로 펼치기)
9. 다음 단계 진행

추가 요구사항:

- **"직접 입력해 보기" 선택지 [권장]:** 버튼 대신 사용자가 명령을 직접 입력하면 DAC가 결과를 확인한다. 단, 입력은 컨테이너 터미널 또는 안내된 호스트 터미널에서 실행하고 DAC는 상태 변화로 검증한다(18.1의 호스트 셸 미제공 원칙 유지).
- **미니 퀴즈 [권장]:** 단계 끝에 1~2문항의 확인 질문(예: "컨테이너를 지우면 볼륨 데이터는?")을 제공하되 진행을 막지 않는다.
- **HackNyang 캐릭터 안내:** DAC 고양이 캐릭터가 단계 안내, 성공 축하, 오류 위로 메시지를 짧게 전달한다. 텍스트가 과도해지지 않게 한다.

이전 단계에서 다운로드하거나 생성한 이미지, 컨테이너, Dockerfile, 네트워크, 볼륨 등을 다음 단계에서 재활용한다.

사용자가 하나의 연속적인 프로젝트를 진행하면서 Docker를 이해하도록 한다.

### 19.4 정보의 점진적 공개

처음부터 수많은 기술 용어와 명령어 옵션을 노출하지 않는다.

먼저 실행 버튼과 핵심 결과를 보여주고, 실제 명령어와 기술 원리, 상세 옵션 및 공식 문서는 사용자가 궁금할 때 자연스럽게 확인하도록 한다.

모든 이론을 읽어야 다음 단계로 진행하도록 만드는 방식보다 실제 체험을 중심으로 구성한다.

사용자는 관심 있는 단계부터 시작하거나 이전 단계를 다시 실습할 수도 있어야 한다.

진행 상태와 이전 실습 결과는 SQLite에 저장하고, 실제 Docker 상태와 다르면(예: 사용자가 직접 컨테이너를 지움) 다시 점검하여 표시한다.

이미 Docker가 설치되어 있거나 실습 환경이 준비된 경우 해당 단계를 자동 점검으로 완료 처리하고 자연스럽게 이어서 진행할 수 있도록 한다.

Easy Center는 단순한 메뉴 바로가기 모음이 아니라 기존 DAC 기능을 실제로 연결하는 Guided Workflow이다. 각 단계의 실행 버튼은 해당 기능 화면(예: Containers)과 같은 Action Registry를 사용한다.

---

## 20. Project Templates [필수]

Docker를 배우는 사용자가 실제 서비스를 쉽게 구성하고 수정할 수 있도록 프로젝트 템플릿을 제공한다.

| 템플릿 | 핵심 학습 요소 | 검증 방법 |
|---|---|---|
| Hello World | 이미지 실행, 출력 | 출력 문자열 |
| Nginx 정적 웹사이트 | Bind mount, 포트 | HTTP 200, 페이지 내용 |
| Apache 웹 서버 (`httpd`) | 설정 파일 마운트 | HTTP 200 |
| Python 애플리케이션 | Dockerfile, 의존성 캐시, Compose Watch | API 응답 |
| Node.js 애플리케이션 | `.dockerignore`, Multi-stage, Watch | API 응답 |
| Java / Tomcat 애플리케이션 | 빌드 단계와 실행 단계 분리 | HTTP 응답 |
| MariaDB | 볼륨 영속성, 환경 변수, secrets | 접속·쿼리 |
| MySQL | 초기화 스크립트 | 접속·쿼리 |
| PostgreSQL | healthcheck(`pg_isready`) | 접속·쿼리 |
| Redis | 데이터 지속성 옵션 | `PING`/`SET`/`GET` |
| WordPress | 2개 서비스 + 볼륨 | 설치 화면 응답 |
| Nginx Reverse Proxy | 서비스 이름 기반 프록시 | 프록시 경유 응답 |
| Web + Application 2-Tier | 서비스 간 통신 | 앱이 응답 생성 |
| Web + Application + Database 3-Tier | depends_on 조건, 네트워크 분리(front/back), 볼륨 | 데이터 쓰기 → 재시작 후 읽기 |
| Local Docker Registry | registry 이미지, tag/push/pull | 카탈로그 API 응답 |

공식 Docker 이미지와 Docker 공식 문서의 학습 예시를 기반으로 템플릿을 설계한다. 이미지 태그는 템플릿 메타데이터에 명시하고, 콘텐츠 검증 시 Docker Hub에서 현재 지원 태그인지 확인한다.

필요한 파일:

- `Dockerfile` (필요한 경우)
- `compose.yaml`
- `.dockerignore`
- `.env.example` (실제 비밀 값은 포함하지 않음)
- 애플리케이션 소스
- 필요한 설정 파일
- `README.md` (실행 및 검증 가이드, 아키텍처 그림 설명)
- `template.yaml` (DAC용 메타데이터: 이름, 난이도, 학습 요소, 포트, 검증 조건, 레퍼런스)

사용자는 템플릿을 선택하여 작업 공간(`~/dac-workspace/<project>`)에 복사한 뒤 바로 실습하고 이후 Dockerfile이나 Compose YAML을 자유롭게 수정할 수 있도록 한다. 원본 템플릿은 변경하지 않는다.

포트 충돌을 피하도록 실행 전 사용 가능한 호스트 포트를 확인하고 제안한다.

실제 2-Tier 및 3-Tier 프로젝트에서는 컨테이너가 단순히 실행되는 것뿐 아니라 애플리케이션 간 실제 연동이 이루어지는지 검증한다.

프로젝트의 아키텍처, 네트워크, 포트, 볼륨 및 데이터 흐름(요청이 Web → App → DB로 흐르는 애니메이션)을 시각화한다.

---

## 21. Learning Center [필수]

Docker 공식 기술 문서를 기반으로 체계적인 교육 콘텐츠를 구성한다.

### 21.1 학습 모듈

| 영역 | 모듈 |
|---|---|
| 기초 | 컨테이너란 무엇인가, 가상머신과 컨테이너의 차이, Docker 플랫폼 개요(Engine, Desktop, Hub, Build, Compose), OCI 표준과 이미지 형식 |
| 구조 | Docker Architecture, Docker 설치 구조(패키지 5종), Docker Client와 Daemon, CLI 플러그인, Docker Context, Docker Engine API와 버전 협상, containerd와 runc, containerd image store |
| 이미지 | Image와 Container, Image Layer, Copy-on-Write, Container Writable Layer, Tag와 Digest, 이미지 인덱스와 멀티 플랫폼, Docker Registry, Docker Hub와 Official Images, 사용 제한 |
| 리눅스 기술 | Namespace, Cgroups(v2), capabilities, seccomp, AppArmor, Storage Driver와 OverlayFS |
| 컨테이너 운영 | 컨테이너 생애주기, PID 1과 신호 처리(`--init`, exec 형식), Restart Policy, Healthcheck, Resource Limit, 로그와 로깅 드라이버, Exit code 해석 |
| 네트워크 | Docker Network, 네트워크 드라이버, Port Mapping, EXPOSE와 게시의 차이, Docker DNS, 네트워크 격리, Docker와 방화벽 |
| 저장소 | Volume, Bind Mount, tmpfs, 볼륨 백업·복원, 데이터베이스 영속성 |
| 빌드 | Dockerfile, 파서 지시문, Build Context와 `.dockerignore`, BuildKit, Buildx와 Builder, Build Cache와 무효화, 캐시 마운트, Multi-stage Build, Build Checks, Build Secrets, 멀티 플랫폼 빌드, Attestation(SBOM/provenance), Bake |
| Compose | Docker Compose 애플리케이션 모델, YAML 기초, 서비스·네트워크·볼륨, 환경 변수와 보간·우선순위, Service Dependency, Healthcheck와 시작 순서, profiles, 다중 파일·include·extends, Compose Watch, configs와 secrets, 운영 환경에서의 Compose |
| 보안·운영 | Docker 보안 개요, docker 그룹과 socket의 의미, Rootless Docker, user namespace, 이미지 보안 모범 사례, daemon.json, 자원 정리(prune), 모니터링, 트러블슈팅, 애플리케이션 배포, Docker 운영 모범 사례 |
| 생태계 소개 [선택] | Docker Desktop, Docker Scout, Build Cloud, Compose Bridge, AI 모델과 Compose, Docker Sandboxes(Docker Learn 학습 경로) — 소개와 공식 링크 중심 |

Docker 공식 문서의 실제 기술 구조를 조사하여 누락된 주요 개념을 보강한다.

### 21.2 콘텐츠 구조

각 교육 콘텐츠는 다음 구조를 활용한다.

- 초보자가 이해할 수 있는 한 줄 설명
- 왜 필요한 기술인지
- 핵심 기술 원리
- 직관적인 그림
- 단계별 애니메이션
- 실제 Docker 명령어
- 실제 구성 파일
- 관련 실습 (Easy Center 단계 또는 독립 미니 실습)
- 실제 결과 및 검증
- 흔한 실수와 오해
- 관련 개념
- 공식 레퍼런스 (레퍼런스 ID)

콘텐츠 파일 형식(예: `content/learn/<module-id>.<lang>.md` + front matter):

```yaml
---
id: port-mapping
title: 포트 매핑
level: beginner          # beginner | intermediate | advanced
oneLiner: 호스트의 문을 열어 컨테이너 안 서비스에 연결하는 방법
scenes: [scene-port-publishing, scene-nat]
labs: [easy-05-port-mapping]
commands: [container.run, container.port]
related: [expose-vs-publish, docker-dns, firewall]
refs: [network-port-publishing, cli-container-run-publish]
verified: { docs: 2026-12-05, runtime: null }   # 공식 문서 확인일, 실측 확인일
---
```

- 교육센터를 방대한 텍스트만 나열하는 형태로 구성하지 않는다. 한 화면의 본문은 짧게 유지하고 그림·실습·접기 영역을 활용한다.
- 기술을 직접 조작하고 결과를 확인할 수 있는 교육 경험을 우선한다.
- DAC의 각 기능 화면에서도 관련 교육 콘텐츠를 자연스럽게 확인할 수 있도록 한다("이 화면에서 배우기" 패널).
- Easy Center와 Learning Center는 동일한 교육 데이터(장면, 설명, 레퍼런스)를 재사용한다.
- 용어집(`content/glossary.yaml`)에서 한국어 설명과 영문 원어를 함께 관리하고, 본문의 용어에 마우스를 올리면 정의를 보여준다.
- 학습 진도와 "학습 지도"(개념 간 연결 그래프)를 제공한다 [권장].

---

## 22. Docker 시각화 및 인터랙티브 애니메이션 [필수]

DAC의 핵심 차별점으로 적극 개발한다.

Docker 공식 문서의 기술적 정확성을 기반으로 자체적인 교육용 그림, 일러스트, 애니메이션 및 인터랙티브 시각화를 제작한다.

### 22.1 두 종류의 시각화

| 종류 | 배지 | 데이터 | Docker 상태 변경 |
|---|---|---|---|
| 개념 애니메이션 | "개념도" | 장면 정의 데이터(고정) | 없음. Docker 미설치 상태에서도 재생 가능 |
| 실제 환경 시각화 | "실제 환경" | Engine API, Compose, 이벤트 실시간 데이터 | 사용자가 실행한 작업의 결과를 반영 |

실제 Docker 환경을 변경하는 실습과 개념 이해를 위한 애니메이션을 명확하게 구분한다.

### 22.2 장면(Scene) 정의

애니메이션은 코드에 직접 흩어 놓지 않고 장면 데이터로 정의하여 재사용한다(`packages/visual/scenes/`).

- 장면은 요소(CLI, dockerd, containerd, runc, 레이어, 컨테이너, 네트워크, 볼륨, 레지스트리, HackNyang 캐릭터 등), 단계(step), 단계별 강조·이동·설명 문구(ko/en)로 구성한다.
- 모든 장면은 재생/일시정지/이전/다음 단계 컨트롤과 속도 조절을 제공한다.
- 사용자가 설정을 바꾸면(예: 볼륨 사용 여부 토글) 장면의 결과가 바뀌는 **인터랙티브 파라미터**를 지원한다.
- `prefers-reduced-motion` 설정 시 애니메이션 대신 단계별 정지 그림으로 보여준다.

### 22.3 대표 시각화

**Docker 내부 구조**
- Docker Client에서 Daemon으로 요청 (socket, API 버전)
- Docker Registry에서 이미지 다운로드 (매니페스트 → 레이어 병렬 다운로드 → 압축 해제)
- containerd와 runc의 역할
- 이미지에서 컨테이너가 생성되는 과정 (create → start, namespace·cgroup 생성)

**Image Layer**
- Base Image
- Dockerfile 빌드 단계와 레이어 대응
- 이미지 레이어 재사용(여러 이미지가 같은 레이어 공유)
- 컨테이너의 Writable Layer
- Copy-on-Write

**Build Cache**
- Dockerfile 변경
- 빌드 캐시 재사용과 캐시 무효화 (변경된 줄 이후가 다시 실행되는 연쇄)
- 재빌드 범위
- Multi-stage Build 전후 비교 (최종 이미지에 들어가는 것만 남음)
- 캐시 마운트의 효과

**Network**
- Host와 Container, Network Namespace
- Bridge Network, Virtual Ethernet
- 컨테이너 간 통신, DNS 기반 이름 해석
- Host Port와 Container Port, NAT 및 Port Publishing
- 방화벽(ufw)과 Docker 규칙의 처리 순서

**Storage**
- 컨테이너 내부 데이터, Named Volume, Bind Mount, tmpfs
- 컨테이너 삭제 전후 데이터 비교
- OverlayFS의 계층 합성

**Linux Container 기술**
- Namespace를 통한 격리
- Cgroups를 통한 자원 관리 (메모리 제한 초과 → OOM)
- 프로세스와 파일시스템
- 가상머신과 컨테이너의 구조 비교

**Compose**
- YAML에서 서비스 생성
- 여러 서비스의 네트워크 연결
- Volume 연결
- 서비스 시작 및 종료 (depends_on 순서, healthy 대기)
- Web / Application / Database 관계
- Compose 설정 변경과 실제 서비스 변화 (재생성되는 서비스만 교체)
- Compose Watch의 sync/rebuild 차이

**Registry**
- 이미지 빌드 → 태깅 → Push → Registry 저장 → Pull → 다른 환경에서 컨테이너 배포
- Tag가 가리키는 대상이 바뀌는 것과 Digest 고정의 차이

**설치 (v2 추가)**
- APT 저장소, GPG 서명 검증, 패키지 5종 설치, systemd 서비스 시작, 구성 요소가 차례로 켜지는 장면

사용자가 버튼을 누르거나 설정을 변경하면 그림과 결과가 달라지는 인터랙티브 콘텐츠를 적극 활용한다.

HackNyang 캐릭터, 컨테이너, 이미지 레이어, 서버, 네트워크, 데이터베이스 등의 요소를 활용해 일관된 교육용 디자인 스타일을 발전시킨다. 아이콘과 일러스트는 자체 제작 SVG로 만들고, Docker 상표(Moby 고래 로고 등)를 DAC 브랜드처럼 사용하지 않는다. Docker 공식 상표는 공식 링크·설명 맥락에서만 Docker의 브랜드 가이드라인에 맞게 사용한다.

단순한 장식용 움직임보다 실제 기술 원리를 직관적으로 이해시키는 시각화를 우선한다.

---

## 23. UI/UX 및 브랜드 [필수]

DAC는 전문적인 상용 소프트웨어 수준의 시각적 완성도를 지향한다.

다만 제품의 목적은 Docker 교육 및 실제 관리이며 복잡한 상용 제품 운영 시스템을 구축하는 것이 아니다.

### 23.1 UI 구성 요소

- 전문적인 대시보드
- 직관적인 메뉴 구조 (6장의 그룹 사이드바, 접기 가능)
- 명확한 실행 버튼 (주 작업 1개를 강조, 위험 작업은 빨간색 계열과 확인 단계)
- 카드형 정보 구성
- 가독성 높은 타이포그래피 (한글 본문 폰트와 코드용 고정폭 폰트를 로컬 번들)
- 코드 편집기
- CLI 명령어 표시 (고정폭, 가로 스크롤 또는 의미 단위 줄바꿈, 한 글자 단위 줄바꿈 금지)
- 실시간 로그
- 실제 데이터 차트
- Docker 아키텍처 구성도
- 교육용 일러스트
- 인터랙티브 애니메이션
- 반응형 화면 (기준 해상도: 1920×1080, 1440×900, 1366×768, 1280×800; 최소 지원 폭 1024px, 그 이하는 읽기 위주 레이아웃)
- 한국어·영어 (기본 한국어, 기술 용어는 영문 원어 병기 규칙을 용어집으로 통일)
- Light/Dark 테마 (기본은 시스템 설정 따름)
- 키보드 조작과 접근성 (포커스 표시, 색에만 의존하지 않는 상태 표시: 아이콘 + 텍스트)

### 23.2 기존 제품에서 얻은 UI/UX 교훈 (처음부터 방지)

- 글자 겹침
- 좁은 공간에서 한 글자씩 줄바꿈되는 문제 (한글 `word-break: keep-all`, 최소 폭 지정)
- 카드 영역을 넘어가는 제목 (말줄임 + 툴팁)
- 화면 밖으로 잘리는 테이블 (가로 스크롤 컨테이너, 열 우선순위에 따른 숨김)
- 부자연스러운 CLI 명령어 줄바꿈
- 지나치게 많은 텍스트
- 불균형한 정보 배치

이 항목들은 Playwright 시각 검증의 자동 점검 항목으로 만든다(27.3).

### 23.3 브랜드와 로고

첨부된 HackNyang Brand System 이미지(`hacknyang-logo.jpg`)를 기준으로 한다. 이 이미지는 제품군 공통 브랜드 디자인 구상이며 "실제 기존 로고 원본과는 별개"라고 표기되어 있다.

로고 구성: 뾰족한 두 귀(안쪽에 어두운 삼각형)가 있는 고양이 얼굴 실루엣, 얼굴 중앙의 둥근 직사각형 터미널 화면(진한 남색), 화면 안의 `>_` 프롬프트(밝은 민트 화이트).

| 제품 | 분야 | 색상 |
|---|---|---|
| LAC | Linux | `#34B982` |
| KSC | Security | `#815BD5` |
| **DAC** | **Docker** | **`#2496ED`** |
| KAC | Kubernetes | `#326CE5` |
| FAC | Firewall | `#E87532` |

요구사항:

- DAC 로고를 이미지에서 잘라 쓰지 않고 **SVG로 재작성**한다(`assets/brand/dac-logo.svg`, 단색·다크 배경용·파비콘 16/32/180/512px 변형). 이미지의 비율(귀 각도, 얼굴 원형, 화면 위치, `>_` 굵기)을 최대한 따른다.
- 사이드바 상단, 브라우저 파비콘, 로딩 화면, About, Easy Center 안내 캐릭터, 빈 상태(empty state) 일러스트에 사용한다.
- 귀 안쪽 어두운 삼각형은 DAC 기본색보다 어두운 파란색을 사용한다(이미지에서 추출하여 토큰화).
- About 페이지에서 HackNyang 제품군 색상 체계를 작게 소개할 수 있다.

### 23.4 디자인 토큰

| 토큰 | 값 | 용도 |
|---|---|---|
| `--dac-primary` | `#2496ED` | 브랜드, 강조 영역, 선택 상태, 다크 테마의 링크·버튼 |
| `--dac-primary-strong` | `#1A73BD` 권장 (흰 글자 대비 약 4.96:1) | **라이트 테마에서 흰 글자를 올리는 버튼 배경**, 라이트 테마 링크 텍스트 |
| `--dac-primary-soft` | `#2496ED` 10~15% 투명도 | 선택 행, 배지 배경 |
| `--dac-terminal` | 로고 화면의 진한 남색(이미지 추출, 약 `#0A1626`) | 터미널·코드 블록 배경, 다크 테마 표면 |
| `--dac-prompt` | 로고 `>_`의 밝은 민트 화이트(이미지 추출) | 터미널 프롬프트 강조 |
| 상태 색상 | 성공(녹색), 경고(주황), 오류(빨강), 정보(파랑) | 텍스트와 아이콘을 함께 사용 |

명도 대비 규칙 (WCAG 2.x AA 기준으로 검증):

- `#2496ED` 위의 흰 글자 대비는 약 3.15:1로, 일반 크기 본문 텍스트의 AA 기준(4.5:1)에 미달한다. 따라서 흰 글자 버튼에는 `--dac-primary-strong`을 쓰거나 큰 굵은 글자(AA 대형 텍스트 기준 3:1)에만 `#2496ED` 배경을 쓴다.
- `#2496ED`는 진한 남색 배경(`#0A1626` 근처) 위에서 약 5.8:1이므로 다크 테마의 링크와 강조 텍스트에 그대로 사용할 수 있다.
- 최종 토큰 값은 대비 검사 스크립트로 확인하고 `docs/ARCHITECTURE.md`에 기록한다.

### 23.5 About 페이지

About 페이지는 간결하게 구성한다.

```
[DAC 로고]
Docker Administration Center
Docker Management & Education
버전 x.y.z (빌드 정보)
감지된 Docker Engine / Compose / Buildx 버전
Product Design
HackNyang
```

공식 문서 및 오픈소스 라이선스 고지(사용한 라이브러리 목록)를 접기 영역으로 제공한다. Docker는 Docker, Inc.의 상표이며 DAC는 Docker, Inc.와 무관한 교육용 소프트웨어라는 고지를 짧게 포함한다.

학습 모드와 Pro 모드를 별도로 구분하지 않는다.

초보자와 전문가 모두 동일한 Docker 기능과 교육 콘텐츠를 자유롭게 활용할 수 있도록 한다.

---

## 24. 실행 구조 및 데이터 관리

실제 Docker 환경과 연동되는 기능을 중심으로 개발한다(구조는 5장).

GUI 설정, 생성된 구성 파일, 실제 실행 작업 및 결과가 서로 일치하도록 설계한다.

다음 요소를 관리한다.

| 요소 | 저장 위치 | 비고 |
|---|---|---|
| 실행 작업(Job), 상태, 명령어, 결과, 로그 | SQLite + 로그 파일 | 상태: 대기, 진행 중, 성공, 실패, 취소됨, 중단됨(서버 재시작 등) |
| 프로젝트, Dockerfile, Compose YAML | `~/dac-workspace` 파일 | DB에는 경로와 메타데이터만 |
| 실습 진행 상태 | SQLite | 실제 Docker 상태로 재검증 |
| 교육 콘텐츠, 공식 레퍼런스 | `content/` (읽기 전용 번들) | |
| 설정 | SQLite 또는 설정 파일 | 언어, 테마, 포트, 작업 공간, 권한 방식 |
| 작업 이력 | SQLite | 내보내기(Markdown/JSON) [권장], 비밀 값 마스킹 |

- 작업이 오래 걸리는 이미지 다운로드, 빌드, 설치 및 Compose 배포는 실제 진행 상태(레이어별 Pull 진행률, 빌드 단계, 설치 단계)를 표시한다.
- 장시간 작업은 브라우저를 닫거나 새로 고쳐도 서버에서 계속 진행되고, 다시 열면 진행 상황을 이어서 보여준다.
- 취소 가능한 작업은 취소 버튼을 제공하고, 취소가 Docker 상태에 남기는 결과(예: 일부 레이어만 받은 상태)를 설명한다.
- 성공, 실패, 진행 중 및 중단 상태를 실제 결과(종료 코드, API 응답)에 맞게 구분한다.
- Docker 설치 및 서비스 관리에 필요한 관리자 권한은 일반 애플리케이션 실행과 구분하여 필요한 작업에만 사용한다(5.3).
- Docker Socket의 권한 특성을 고려해 로컬 교육용 애플리케이션에 적합한 단순하고 현실적인 실행 구조를 선택한다(로컬 바인딩, 토큰, Origin 검증).
- 삭제 및 자원 정리 작업에서는 대상과 데이터 영향 범위를 명확하게 표시한다.
- 비밀 값(레지스트리 토큰, `.env`의 비밀번호, sudo 비밀번호)은 로그·이력·화면 출력에서 마스킹한다.
- 외부 AI API 비용 없이 독립적으로 작동하는 제품으로 개발한다.

---

## 25. 공식 레퍼런스 및 콘텐츠 검증

Docker 공식 문서는 모든 기술 설명과 기능 설계의 기준이다.

개발 중 다음을 확인한다.

- 공식 문서의 실제 설명
- Docker CLI 문법과 명령어 옵션
- Dockerfile 지시사항과 파서 지시문
- Build Checks 규칙
- Compose Specification
- 설치 방법과 지원되는 운영체제
- 지원되는 기능 및 버전 (Engine, API, Compose, Buildx, Dockerfile 프런트엔드)
- Docker 내부 구조
- 교육용 그림 및 애니메이션의 기술적 정확성
- 실제 실행 결과

공식 문서가 변경되었거나 기능이 deprecated, beta 또는 experimental 상태인 경우 현재 상태를 정확하게 반영한다(레퍼런스 `status` 필드와 UI 배지).

각 교육 콘텐츠에 실제로 해당 내용을 설명하는 공식 하위 문서 링크를 연결한다. 가능한 경우 페이지 안의 해당 절까지 연결한다.

모든 참고 자료를 Docker 공식 홈페이지 및 Docker Docs 중심으로 일관되게 구성한다. Compose 릴리스 노트처럼 Docker Docs가 공식적으로 GitHub로 연결하는 경우에만 해당 Docker 공식 GitHub 저장소를 레퍼런스로 사용한다.

실제 실행 환경에서 확인한 정보와 공식 문서에서 확인한 정보가 다른 경우 원인을 확인하고 지원 버전 및 환경 차이를 설명한다.

검증 결과를 `docs/CONTENT_VERIFICATION.md`에 정리한다. 형식 예:

| 콘텐츠 ID | 주장(요약) | 공식 근거 | 문서 확인일 | 실측 환경 | 실측 결과 | 상태 |
|---|---|---|---|---|---|---|
| port-mapping | `EXPOSE`만으로는 호스트에서 접속 불가 | ref: dockerfile-expose | 2026-12-05 | Ubuntu 22.04, Engine 29.x | 일치 | 검증됨 |

Docker 공식 문서의 내용을 자체적인 설명, 실습 및 시각화로 재구성하여 HackNyang의 교육 콘텐츠를 구축한다.

---

## 26. 개발 보조 도구 활용

현재 설치되어 있는 Claude Code 개발 보조 도구를 확인하고 적극 활용한다.

- Ponytail
- RTK
- UI/UX Pro Max
- Playwright

Ponytail과 RTK는 불필요한 코드 및 출력을 줄이고 효율적인 개발에 활용한다.

UI/UX Pro Max는 전문적인 제품 디자인과 사용자 경험을 구현하는 데 활용한다.

Playwright를 통해 실제 브라우저에서 기능과 레이아웃을 검증한다.

도구가 설치되어 있지 않거나 사용할 수 없으면 그 사실을 `PROJECT_STATUS.md`에 기록하고 대체 방법으로 진행한다.

제품의 교육적 가치와 기능 완성도를 개발 보조 도구의 간소화 지침보다 우선한다.

---

## 27. 실제 기능 및 제품 검증

단순히 화면만 구현하는 것이 아니라 실제 Docker 기능이 정상적으로 작동하는 제품을 개발한다.

### 27.1 검증 3단계

| 단계 | 내용 | Docker 필요 |
|---|---|---|
| 자동 테스트 | 단위 테스트(파서, Action Registry, Dockerfile/YAML 동기화, 권한·위험도 판정), Engine API fixture 기반 통합 테스트, UI E2E(모의 백엔드) | 아니오 |
| 공식 문서 검증 | 레퍼런스 링크 확인, 콘텐츠 주장과 공식 문서 대조, 버전 스냅샷 갱신 | 아니오(네트워크 필요) |
| 실제 환경 검증 | VMware Ubuntu 22.04에서 실제 Docker로 기능 실행 | 예 |

자동 테스트, 공식 문서 검증, 실제 환경 검증을 구분하여 보고한다.

### 27.2 실제 환경 검증 시나리오 (순서대로)

1. **VMware 스냅샷 생성** (Docker 미설치 상태) — 사용자 작업
2. Docker 미설치 상태에서 DAC 실행, Dashboard·학습 콘텐츠·개념 애니메이션 동작, Docker 필요 메뉴의 안내 표시
3. 설치 전 환경 점검 결과 확인
4. Installation Center에서 APT 저장소 방식 설치 → `hello-world` → DAC API 연결
5. docker 그룹 추가 → 재로그인 전 "권한 없음" 상태 감지 → 재로그인 후 정상 연결
6. Docker Engine 상태, 버전, containerd image store 사용 여부 확인
7. 실제 이미지 다운로드(진행률), 컨테이너 생성 및 실행, 내부 명령 실행, 실제 서비스 접속
8. Dockerfile 작성, Build Checks, 빌드, Build 로그 및 이미지 확인, 캐시 재사용 확인, Multi-stage 크기 비교
9. 네트워크 생성 및 연결, 컨테이너 간 실제 통신, 이름 기반 DNS
10. Volume 데이터 저장 및 유지, 백업·복원
11. 이미지 태깅, Local Registry push/pull
12. Compose YAML 작성 및 `config` 검증, 프로젝트 배포, 2-Tier·3-Tier 실제 연동
13. 설정 변경 및 재배포(재생성 서비스 확인), Compose Watch
14. daemon.json 로그 설정 적용·검증·복구
15. 모니터링(stats, events), 트러블슈팅 장애 재현 시나리오
16. Easy Center 00~19 단계 전체 진행
17. 자원 정리(실습 자원만), Docker 제거(패키지만 / 데이터까지) 후 미설치 상태 재확인
18. (선택) 편의 스크립트 `--dry-run`, 수동 패키지 설치 — 스냅샷 복원 후 별도 검증
19. (선택) Rootless 진단, Desktop 미지원 사유 진단 결과 확인

현재 Docker 설치 상태나 실습 환경으로 인해 모든 설치 방식 및 기능을 직접 검증하기 어려운 경우 실제 검증 범위와 필요한 추가 환경을 명확하게 기록한다(예: Docker Desktop은 VMware 중첩 가상화 미지원으로 설치 검증 대상 아님, Macvlan은 VMware 네트워크 설정에 따라 결과가 다름).

### 27.3 UI/UX 및 브라우저 검증 (Playwright)

- 단순히 HTTP 및 JavaScript 오류만 확인하는 것이 아니라 실제 화면의 가독성, 글자 겹침, 카드 배치, 코드 편집기, 테이블 및 사용자 동선을 확인한다.
- 모든 주요 화면 × {ko, en} × {Light, Dark} × {1920, 1440, 1366, 1280} 조합의 스크린샷을 생성한다.
- 자동 점검: 요소 겹침(bounding box 교차), 부모 영역을 넘는 텍스트, 한 글자 줄바꿈(한 줄에 1~2글자만 있는 텍스트 블록), 가로로 잘린 테이블, 콘솔 오류, 명도 대비(axe 등 접근성 검사 도구).
- 핵심 사용자 동선 E2E: 설치 마법사 흐름(모의 helper), 컨테이너 실행 → 로그 → 삭제, Dockerfile GUI ↔ 코드 동기화, Compose GUI ↔ YAML 동기화, Easy Center 단계 진행.

### 27.4 전체 검증 항목

- Docker 미설치 상태에서 DAC 실행
- Docker 설치 기능 (APT 저장소 실제 설치)
- Docker Engine 상태 확인
- 실제 이미지 다운로드
- 컨테이너 생성 및 실행, 내부 명령어 실행, 실제 서비스 접속
- Dockerfile 작성 및 빌드, Build Checks, Build 로그 및 이미지 확인
- 네트워크 생성 및 연결, 컨테이너 간 실제 통신
- Volume 데이터 저장 및 유지
- 이미지 태깅, Registry 관련 작업
- Compose YAML 작성 및 검증, Compose 프로젝트 배포
- 2-Tier 및 3-Tier 애플리케이션 실제 연동
- 설정 변경 및 재배포
- Engine 설정(daemon.json) 적용 및 복구
- 모니터링, 트러블슈팅
- Easy Center 단계별 진행
- 교육 콘텐츠 연결, 공식 레퍼런스, 교육용 시각화
- 보안: 로컬 바인딩, 토큰·Origin 검증, Privileged Helper 화이트리스트, 비밀 값 마스킹
- 한국어 및 영어, Light/Dark, 반응형 UI
- 전체 회귀 테스트

---

## 28. 개발 진행 및 문서화

### 28.1 시작 절차

1. 현재 운영체제, 프로젝트 디렉터리(`~/docker-admin-center`), 개발 환경 및 설치된 도구를 확인한다(1.1).
2. LAC와 KSC 소스가 같은 VM에 있으면 구조, 스택, UI 컴포넌트, 교육 데이터 형식을 확인하고 재사용할 부분을 `docs/ARCHITECTURE.md`에 기록한다. 없으면 이 문서의 권장 구조로 진행한다.
3. 0.3의 공식 문서 스냅샷이 여전히 유효한지 다시 확인한다.
4. Docker 공식 문서를 조사하여 전체 기능 구조와 교육 콘텐츠 범위를 `docs/REFERENCE_MAPPING.md`에 정의한다.

### 28.2 개발 단계 (권장 순서)

| 단계 | 범위 | 완료 기준 |
|---|---|---|
| M0 기반 | 프로젝트 구조, 서버·웹 골격, 브랜드 토큰·로고 SVG, i18n, 테마, Action Registry, Job Runner, 로컬 보안(바인딩·토큰) | Docker 없이 실행, 빈 화면 Playwright 통과 |
| M1 설치 | System Adapter, Dashboard(시스템), Installation Center(점검·APT 설치·설치 후 작업·관리·제거), Privileged Helper | **실제 VM에서 Docker 설치·검증 성공** |
| M2 핵심 운영 | Docker Adapter, Containers, Images, Networks, Volumes, Terminal & Logs, Architecture(실제 구성) | 생성·조회·삭제 실측 |
| M3 개발 도구 | Dockerfile Studio, Build Center, Registry | 빌드·캐시·Multi-stage·Local Registry 실측 |
| M4 Compose | Compose Studio(편집기, Visual Builder, 운영, Desired/Running 비교, Watch), Project Templates | 3-Tier 실측 |
| M5 교육 | Easy Center 전 단계, Learning Center 모듈, 개념 애니메이션 장면, Troubleshooting 데이터 | 단계 검증 조건 통과 |
| M6 운영·보안 | Engine & Security, Monitoring, 자원 정리, History | daemon.json 적용·복구 실측 |
| M7 완성 | UI/UX 다듬기, 접근성, 전체 회귀, 문서, 최종 보고 | 27장 전체 |

각 단계는 실제 기능 구현, UI/UX, 교육 콘텐츠, 시각화 및 테스트를 함께 진행한다. 불필요하게 계획만 반복하기보다 제품을 실제로 구축하고 검증하면서 개선한다.

세부 기술적 선택은 자율적으로 판단한다.

### 28.3 문서

다음 문서를 작성하고 개발 과정에 따라 갱신한다.

| 문서 | 내용 |
|---|---|
| `README.md` | 제품 소개, 요구 환경, 설치(bootstrap), 실행, 데이터 위치, 제거 |
| `CLAUDE.md` | Claude Code 작업 규칙: 이 문서 위치, 디렉터리 구조, 명령(dev/test/lint/e2e), Action Registry·콘텐츠 추가 방법, 금지 사항(임의 root 명령, 레퍼런스 URL 추측, 하드코딩된 버전) |
| `PROJECT_STATUS.md` | 현재 단계, 완료/진행/미완료, 환경 정보, 차단 요소 |
| `CHANGELOG.md` | 버전별 변경 (Keep a Changelog 형식 권장) |
| `docs/REQUIREMENTS.md` | 이 문서 |
| `docs/ARCHITECTURE.md` | 실행 구조, 권한 모델, 데이터 모델, 기술 선택 이유, 디자인 토큰 |
| `docs/REFERENCE_MAPPING.md` | 기능·콘텐츠 ↔ 공식 문서 매핑 |
| `docs/CONTENT_VERIFICATION.md` | 콘텐츠 검증 결과 |
| `docs/USER_ACTIONS.md` | 사용자가 직접 해야 하는 작업(스냅샷, sudo 비밀번호, 재로그인, Hub 로그인 등) |
| `docs/TEST_REPORT.md` | 자동/문서/실측 검증 결과 |

사용자가 직접 수행해야 하는 환경 구성이나 관리자 권한 작업은 가능한 한 명확하게 정리하고 진행 가능한 다른 개발 작업을 계속한다.

Git을 활용하여 개발 단계를 관리하고 이후에도 지속적인 개선이 가능하도록 구성한다(단계별 커밋, 의미 있는 커밋 메시지, 버전 태그). 비밀 값과 로컬 데이터(`.env`, DB, 작업 공간)는 `.gitignore`로 제외한다.

기존 LAC와 KSC의 개발 경험을 활용하되 아직 공통 프레임워크 개발을 별도 목표로 설정할 필요는 없다.

먼저 독립적으로 사용할 수 있는 DAC 제품을 완성한다.

---

## 29. 최종 개발 보고

개발 완료 후 다음 내용을 보고한다.

- DAC 버전
- 전체 개발 구조
- 구현된 메뉴 및 기능
- Docker 공식 문서 기반 기능 매핑 결과
- 지원하는 Docker 설치 방식과 실제 검증 여부
- 검증에 사용한 Docker Engine, API, Compose, Buildx 버전
- 실제 실행 및 관리 기능
- Dockerfile Studio
- Build Center
- Compose Studio
- Engine & Security
- Architecture Visualization
- Easy Center 학습 단계
- Project Templates
- Learning Center 콘텐츠
- 교육용 그림 및 애니메이션
- 공식 레퍼런스 연결
- 실제 Docker 환경 검증 결과
- 자동 테스트 결과
- UI/UX 및 브라우저 검증 결과
- 보안 검토 결과
- 미구현 및 미검증 항목
- 추가 개발 가능 항목
- 사용자 작업
- 실행 및 설치 방법
- 데이터 저장 위치
- Git 개발 상태

---

## 부록 A. 주요 작업의 CLI ↔ Engine API 대응 (Action Registry 시작점)

API 경로는 `/v{협상된 버전}` 접두사를 붙여 호출한다. 세부 파라미터는 Engine API 레퍼런스에서 확인한다.

| 작업 | CLI | Engine API |
|---|---|---|
| 버전·정보 | `docker version`, `docker info` | `GET /version`, `GET /info` |
| 디스크 사용량 | `docker system df` | `GET /system/df` |
| 이벤트 | `docker events` | `GET /events` |
| 컨테이너 목록 | `docker container ls -a` | `GET /containers/json?all=1` |
| 생성·시작 | `docker container create` / `start` | `POST /containers/create`, `POST /containers/{id}/start` |
| 중지·재시작·강제 종료 | `stop` / `restart` / `kill` | `POST /containers/{id}/stop`, `/restart`, `/kill` |
| 일시정지 | `pause` / `unpause` | `POST /containers/{id}/pause`, `/unpause` |
| 삭제 | `docker container rm` | `DELETE /containers/{id}` |
| 상세·로그·통계·프로세스 | `inspect` / `logs` / `stats` / `top` | `GET /containers/{id}/json`, `/logs`, `/stats`, `/top` |
| exec | `docker container exec` | `POST /containers/{id}/exec`, `POST /exec/{id}/start` |
| 파일 복사 | `docker container cp` | `GET`/`PUT /containers/{id}/archive` |
| 이미지 목록·상세·이력 | `docker image ls` / `inspect` / `history` | `GET /images/json`, `/images/{name}/json`, `/images/{name}/history` |
| Pull | `docker image pull` | `POST /images/create?fromImage=&tag=` |
| Tag·Push | `docker image tag` / `push` | `POST /images/{name}/tag`, `POST /images/{name}/push` |
| 이미지 삭제·정리 | `docker image rm` / `prune` | `DELETE /images/{name}`, `POST /images/prune` |
| 네트워크 | `docker network ls/create/inspect/rm/connect/disconnect` | `GET /networks`, `POST /networks/create`, `GET`/`DELETE /networks/{id}`, `POST /networks/{id}/connect`, `/disconnect` |
| 볼륨 | `docker volume ls/create/inspect/rm/prune` | `GET /volumes`, `POST /volumes/create`, `GET`/`DELETE /volumes/{name}`, `POST /volumes/prune` |
| 빌드 | `docker buildx build` | CLI 사용 (BuildKit 세션) |
| Compose 전체 | `docker compose ...` | CLI 사용 (라벨로 자원 조회는 API 병행) |

## 부록 B. 용어 표기 원칙

- 기술 용어는 Docker 공식 문서의 영문 원어를 기준으로 하고 한국어 설명을 붙인다. 예: Container(컨테이너), Image(이미지), Volume(볼륨), Bind Mount(바인드 마운트), Build Context(빌드 컨텍스트).
- 같은 개념은 모든 화면과 콘텐츠에서 같은 표기를 쓴다(`content/glossary.yaml`가 기준).
- 명령어, 옵션, 파일명, 키 이름은 번역하지 않고 코드 서식으로 표시한다.

---

## 최종 제품 목표

Docker Administration Center는 단순히 컨테이너를 생성하고 삭제하는 Docker 관리 GUI가 아니다.

Docker 공식 문서에 존재하는 기술들을 실제로 경험하고 조작하고 이해할 수 있도록 만드는 인터랙티브 Docker 교육 소프트웨어이다.

Docker가 설치되지 않은 사용자는 Installation Center에서 시작한다.

초보자는 Easy Center에서 순서대로 실습하며 Docker를 이해한다.

개발자는 Dockerfile Studio, Build Center와 Compose Studio를 활용하여 실제 애플리케이션을 구축한다.

운영자는 Containers, Images, Networks, Volumes, Registry, Engine & Security, Monitoring 및 Troubleshooting 기능을 활용한다.

모든 사용자는 실제 명령어, 실행 결과, 시각화 및 공식 레퍼런스를 통해 Docker 기술을 학습한다.

**Docker 공식 문서를 살아 있는 실습 환경으로 만든다.**

**복잡한 기술은 편리하게, 어려운 원리는 직관적으로, 실제 작업은 재미있게.**

Install → Discover → Build → Deploy → Operate → Master

Docker Administration Center

Product Design: HackNyang

공식 Docker 기술 문서를 충분히 조사하고 세부 구현은 자율적으로 판단하여 지금부터 실제 제품 개발을 시작한다. 첫 목표는 M0~M1, 즉 Docker가 없는 Ubuntu 22.04 VM에서 DAC를 실행하고 Installation Center로 Docker를 실제 설치·검증하는 것이다.
