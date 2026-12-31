---
id: engine-api
area: architecture
title: Engine API와 버전 협상
level: intermediate
oneLiner: Docker의 모든 기능은 HTTP REST API로 제공되며, 클라이언트와 서버가 API 버전을 맞춥니다
scenes: []
labs: []
related:
- docker-architecture
- context
refs:
- engine-api
verified:
  docs: '2026-12-05'
  runtime: '2026-12-30'
---
## 왜 필요한가요?

DAC, CLI, SDK는 모두 같은 API를 씁니다. 버전을 하드코딩하면 Engine이 업그레이드·다운그레이드될 때 깨집니다.

## 핵심 원리

- GET /version 으로 서버 ApiVersion, MinAPIVersion 확인
- 요청 경로에 /v1.xx/ 를 붙여 버전 고정
- DAC는 시작할 때 협상한 버전을 상단에 표시합니다
- 스트림 응답: logs(8바이트 헤더 다중화), pull/events(JSON 줄)

## 직접 해 보기

```bash
curl --unix-socket /var/run/docker.sock http://localhost/version | jq .ApiVersion
docker version --format "{{.Server.APIVersion}}"
```

## 흔한 실수와 오해

- 문서의 최신 API 버전을 그대로 하드코딩
