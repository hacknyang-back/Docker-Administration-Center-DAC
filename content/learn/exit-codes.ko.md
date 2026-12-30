---
id: exit-codes
area: operations
title: Exit Code 해석
level: beginner
oneLiner: 종료 코드만 보고도 원인의 방향을 알 수 있습니다
scenes: []
labs:
- easy-18-troubleshoot
related:
- container-lifecycle
- resource-limits
refs:
- cli-container-run
verified:
  docs: '2026-12-05'
  runtime: '2026-12-30'
---
## 왜 필요한가요?

"컨테이너가 바로 꺼져요"의 첫 단서입니다.

## 핵심 원리

- 0 정상 종료 · 1 애플리케이션 오류
- 125 docker run 자체 실패 · 126 실행 권한 없음 · 127 명령 없음
- 128+N: 신호 N으로 종료 → 137 SIGKILL(OOM/kill), 143 SIGTERM, 139 SIGSEGV

## 직접 해 보기

```bash
docker inspect -f '{{.State.ExitCode}} {{.State.OOMKilled}}' <name>
```

## 흔한 실수와 오해

- 137을 무조건 OOM으로 단정 (docker kill도 137이고, docker stop의 유예 시간이 지나도 137)
