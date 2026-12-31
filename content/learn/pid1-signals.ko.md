---
id: pid1-signals
area: operations
title: PID 1과 신호 처리
level: intermediate
oneLiner: 컨테이너의 첫 프로세스(PID 1)가 신호를 제대로 받아야 정상 종료됩니다
scenes: []
labs:
- easy-07-lifecycle
related:
- container-lifecycle
- dockerfile
refs:
- man-pid-namespaces
- dockerfile-reference
- cli-container-run
verified:
  docs: '2026-12-05'
  runtime: '2026-12-30'
---
## 왜 필요한가요?

docker stop 이 10초씩 걸리거나 데이터가 깨진다면 PID 1이 SIGTERM을 무시하는 것일 수 있습니다.

## 핵심 원리

- CMD ["node","app.js"] (exec 형식) → node가 PID 1
- CMD node app.js (shell 형식) → /bin/sh -c 를 거쳐 실행. 셸이 PID 1로 남으면 신호가 앱에 전달되지 않음
- 셸이 남는지는 이미지의 /bin/sh에 따라 다름. 이 VM에서 재 보니 debian:bookworm-slim과 python:3.13-slim은 셸이 남고, busybox와 node:22-alpine은 명령이 하나일 때 앱으로 바뀌었음. 어느 쪽이든 exec 형식이면 확실함
- 컨테이너의 PID 1에게는 SIGTERM의 기본 동작(끝내기)이 적용되지 않음. 앱이 직접 처리하지 않으면 무시됨
- --init 은 작은 init(tini)을 PID 1로 넣어 신호 전달·좀비 회수

## 직접 해 보기

```bash
docker run -d --name s1 --init busybox sleep 1000
time docker stop s1
```

## 흔한 실수와 오해

- shell 형식 CMD로 graceful shutdown이 안 되는 것을 모름
