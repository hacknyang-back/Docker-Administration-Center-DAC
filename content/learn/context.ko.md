---
id: context
area: architecture
title: Docker Context
level: intermediate
oneLiner: docker CLI가 어느 Engine에 연결할지 이름으로 저장한 설정
scenes: []
labs: []
related:
- rootless
- engine-api
refs:
- context
verified:
  docs: '2026-12-05'
  runtime: '2026-12-30'
---
## 왜 필요한가요?

같은 CLI로 로컬, 원격 서버(ssh://), Rootless Engine을 바꿔 가며 쓸 수 있습니다. "왜 내 컨테이너가 안 보이지?"의 숨은 원인이 되기도 합니다.

## 핵심 원리

- docker context ls / use <name>
- CLI에서 DOCKER_CONTEXT는 DOCKER_HOST보다, DOCKER_HOST는 context use로 저장한 선택보다 우선합니다.
- Rootless 설치 시 rootless context가 추가됨
- DAC는 로컬 Unix 소켓에 연결합니다. 별도로 지정한 DAC_DOCKER_SOCK이나 서버와 터미널의 환경 변수가 다르면 CLI와 가리키는 곳이 다를 수 있습니다. 원격 context나 찾을 수 없는 대상에서는 이전 소켓으로 작업하지 않습니다.

## 직접 해 보기

```bash
docker context ls
docker context create remote --docker host=ssh://user@server
```

## 흔한 실수와 오해

- DOCKER_HOST가 남아 있어 context use가 무시됨
