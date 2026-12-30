---
id: resource-limits
area: operations
title: 자원 제한 (메모리·CPU)
level: intermediate
oneLiner: cgroups로 컨테이너가 쓸 수 있는 메모리, CPU, 프로세스 수를 제한합니다
scenes: []
labs:
- easy-18-troubleshoot
related:
- namespaces
- exit-codes
refs:
- cli-container-run
- cli-container-update
- resource-constraints
verified:
  docs: '2026-12-05'
  runtime: '2026-12-31'
---
## 왜 필요한가요?

한 컨테이너가 VM 전체 메모리를 먹어 다른 서비스까지 죽는 일을 막습니다.

## 핵심 원리

- --memory 256m: 넘으면 커널이 그 안의 프로세스 하나를 SIGKILL로 끝냄(OOM). 죽은 것이 PID 1이면 137. 자식이면 PID 1의 종료 코드가 남아 0일 수도 있음
- OOMKilled=true는 메모리 때문이라는 근거지만, 드물게 false로 남기도 하므로 제한값·이벤트와 함께 판단
- --memory만 주면 스왑까지 그 두 배를 쓸 수 있음. 스왑을 막으려면 --memory-swap을 같은 값으로
- --cpus 0.5: CPU 시간 절반 (100% = 코어 1개)
- --pids-limit: fork 폭탄 방지
- docker update 로 실행 중 변경 가능
- Compose: deploy.resources.limits

## 직접 해 보기

```bash
docker run -d --name lim --memory 64m --cpus 0.5 nginx:alpine
docker stats --no-stream lim
```

## 흔한 실수와 오해

- 제한 없이 운영 → 노드 전체 장애
- Exit 137이면 모두 OOM이라고 생각: docker kill이나 stop의 10초가 지나도 137. OOMKilled와 메모리 제한을 함께 확인
