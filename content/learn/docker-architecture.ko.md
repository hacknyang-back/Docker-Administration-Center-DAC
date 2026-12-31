---
id: docker-architecture
area: architecture
title: Docker 아키텍처
level: beginner
oneLiner: docker 명령 → REST API → dockerd → containerd → runc → 프로세스
scenes:
- scene-architecture
labs:
- easy-02-architecture
related:
- docker-daemon
- engine-api
- install-structure
refs:
- live-restore
- engine-overview
- engine-api
verified:
  docs: '2026-12-05'
  runtime: '2026-12-30'
---
## 왜 필요한가요?

오류 메시지가 어느 계층에서 왔는지 알면 원인을 빨리 찾습니다. "Cannot connect to the Docker daemon"이나 "failed to connect to the docker API"(Engine 29)는 CLI↔dockerd 사이, "OCI runtime create failed"는 runc 단계입니다.

## 핵심 원리

- **docker CLI**: 명령을 Engine API(HTTP) 요청으로 바꿔 /var/run/docker.sock 으로 보냄
- **dockerd**: API 서버. 이미지·네트워크·볼륨을 관리하고 컨테이너 실행은 containerd에 위임
- **containerd**: 컨테이너 생명주기와 이미지 스냅샷 관리
- **containerd-shim + runc**: namespaces·cgroups를 설정하고 실제 프로세스를 실행한 뒤 runc는 종료
- DAC도 CLI와 똑같이 소켓으로 Engine API를 호출합니다.

## 직접 해 보기

```bash
docker version          # Client / Server 구분
curl --unix-socket /var/run/docker.sock http://localhost/version
```

## 흔한 실수와 오해

- dockerd를 멈춰도 컨테이너는 그대로일 것이라고 생각하기. 기본 설정에서는 함께 멈추고, `live-restore`를 켜야 계속 돕니다
