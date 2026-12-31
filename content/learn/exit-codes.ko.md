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

- 프로세스가 끝났을 때 0은 성공 보고, 1은 흔한 오류 코드입니다. 실행 전의 0은 종료 결과가 아닙니다.
- docker run 자체의 오류라면 125는 실행 요청 실패, 126은 명령 실행 불가, 127은 명령을 찾지 못한 경우입니다.
- 신호로 끝나면 보통 128+N입니다. 137은 SIGKILL, 143은 SIGTERM, 139는 SIGSEGV를 의심합니다. 앱도 이 숫자를 반환할 수 있어 당시 명령과 로그를 함께 봅니다.

## 직접 해 보기

```bash
docker inspect -f '{{.State.ExitCode}} {{.State.OOMKilled}}' <name>
```

## 흔한 실수와 오해

- 137을 무조건 OOM으로 단정 (docker kill도 137이고, docker stop의 유예 시간이 지나도 137)
