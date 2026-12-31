---
id: install-structure
area: architecture
title: Docker 설치 구조 (패키지 5종)
level: beginner
oneLiner: docker-ce, docker-ce-cli, containerd.io, docker-buildx-plugin, docker-compose-plugin
scenes:
- scene-install
labs:
- easy-01-install
related:
- docker-group
- docker-daemon
refs:
- engine-install-ubuntu
- linux-postinstall
verified:
  docs: '2026-12-05'
  runtime: null
---
## 왜 필요한가요?

설치·업그레이드·제거 문제를 해결하려면 어떤 패키지가 무엇을 담는지 알아야 합니다.

## 핵심 원리

- docker-ce: dockerd (Engine)
- docker-ce-cli: docker 명령
- containerd.io: containerd + runc
- docker-buildx-plugin: docker buildx / BuildKit 클라이언트
- docker-compose-plugin: docker compose (v2, 플러그인)
- Ubuntu가 직접 만든 패키지는 이름이 다름: docker.io, containerd, runc, docker-buildx, docker-compose-v2
- 공식 패키지의 저장소: /etc/apt/sources.list.d/docker.sources (deb822), 키: /etc/apt/keyrings/docker.asc

## 직접 해 보기

```bash
dpkg -l | grep -E "docker|containerd"
apt-cache madison docker-ce | head -3
cat /etc/apt/sources.list.d/docker.sources
```

## 흔한 실수와 오해

- Ubuntu의 docker.io 패키지와 공식 docker-ce를 섞어 설치
- docker-compose(v1, 하이픈)와 docker compose(v2) 혼동
