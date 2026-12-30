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
- DOCKER_HOST 환경 변수가 있으면 context보다 우선
- Rootless 설치 시 rootless context가 추가됨
- DAC는 현재 context의 엔드포인트를 따라갑니다

## 직접 해 보기

```bash
docker context ls
docker context create remote --docker host=ssh://user@server
```

## 흔한 실수와 오해

- DOCKER_HOST가 남아 있어 context use가 무시됨
