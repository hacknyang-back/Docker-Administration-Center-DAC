---
id: docker-overview
area: basics
title: Docker란 무엇인가
level: beginner
oneLiner: 애플리케이션과 그 실행 환경을 하나로 묶어 어디서나 똑같이 실행하는 플랫폼
scenes:
- scene-vm-container
labs:
- easy-00-environment
related:
- vm-vs-container
- docker-architecture
- image-layers
refs:
- engine-overview
- learn-get-started
verified:
  docs: '2026-12-05'
  runtime: '2026-12-30'
---
## 왜 필요한가요?

"내 PC에선 되는데 서버에선 안 돼요"의 원인은 대부분 실행 환경 차이입니다. Docker는 라이브러리·설정·런타임까지 이미지에 담아 이 차이를 크게 줄입니다. 다만 커널은 이미지에 들어 있지 않고 호스트의 것을 쓰며, CPU 종류(amd64, arm64)도 맞아야 합니다.

## 핵심 원리

- **이미지**: 실행에 필요한 파일과 설정을 담은 읽기 전용 꾸러미
- **컨테이너**: 이미지를 바탕으로 실행된, 격리된 프로세스
- **레지스트리**: 이미지를 저장·배포하는 곳 (Docker Hub 등)
- **Engine**: 이 모든 것을 관리하는 서버(dockerd)와 CLI
- Docker 플랫폼에는 Engine 외에 Desktop, Hub, Build(BuildKit), Compose가 있습니다.

## 직접 해 보기

```bash
docker run --rm hello-world
docker version
```

## 흔한 실수와 오해

- 컨테이너는 가벼운 VM이 아닙니다. 커널을 공유하는 프로세스입니다.
- 이미지를 수정하는 것이 아니라 새 이미지를 빌드합니다.
