---
id: container-lifecycle
area: operations
title: 컨테이너 생애주기
level: beginner
oneLiner: created → running ⇄ paused → exited → (removed)
scenes:
- scene-lifecycle
labs:
- easy-04-run
- easy-07-lifecycle
related:
- pid1-signals
- resource-limits
- exit-codes
refs:
- cli-container-run
- cli-container-stop
- cli-container-update
verified:
  docs: '2026-12-05'
  runtime: '2026-12-30'
---
## 왜 필요한가요?

컨테이너가 "왜 꺼졌는지", "왜 지울 수 없는지"를 상태로 설명할 수 있습니다.

## 핵심 원리

- run = create + start
- stop: SIGTERM → 유예 시간(기본 10초) → SIGKILL
- kill: 즉시 SIGKILL (또는 지정한 신호)
- pause: cgroup freezer로 정지 (프로세스는 메모리에 있음)
- exited 컨테이너도 이름·쓰기 레이어를 차지 — rm 해야 사라짐
- 재시작 정책: no, on-failure[:N], always, unless-stopped

## 직접 해 보기

```bash
docker run -d --name t nginx:alpine
docker stop t && docker ps -a --filter name=t
docker start t && docker rm -f t
```

## 흔한 실수와 오해

- 메인 프로세스가 끝나면 컨테이너도 끝난다는 사실을 모르고 -d 로 bash 실행
