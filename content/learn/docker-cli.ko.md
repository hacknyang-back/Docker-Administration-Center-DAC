---
id: docker-cli
area: architecture
title: docker CLI 구조와 출력 서식
level: beginner
oneLiner: docker <대상> <동작> [옵션] — 관리 명령 구조와 --format 으로 원하는 값만 뽑기
scenes: []
labs: []
related:
- engine-api
- labels
refs:
- cli-reference
- cli-format
- cli-filter
verified:
  docs: '2026-12-05'
  runtime: '2026-12-30'
---
## 왜 필요한가요?

GUI로 익힌 작업을 CLI로 옮길 수 있어야 실제 서버에서 일할 수 있습니다. DAC의 모든 버튼은 해당 CLI를 보여 줍니다.

## 핵심 원리

- 관리 명령: docker container|image|network|volume|system …
- 짧은 별칭: docker ps = docker container ls
- --filter 로 조건, --format 으로 Go 템플릿 출력
- docker inspect -f "{{.State.Status}}"
- CLI 플러그인: buildx, compose

## 직접 해 보기

```bash
docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' dac-web
```

## 흔한 실수와 오해

- 인터넷의 옛 예제에 나오는 `{{.NetworkSettings.IPAddress}}`를 그대로 쓰기. Engine 29에는 이 칸이 없어 오류가 나고, 네트워크마다 있는 IP를 봐야 합니다
- 옛 형식(docker rm)과 새 형식(docker container rm)이 다르다고 생각
