---
id: namespaces
area: linux
title: Namespaces와 Cgroups
level: intermediate
oneLiner: namespaces는 "무엇이 보이는가", cgroups는 "얼마나 쓸 수 있는가"를 정합니다
scenes:
- scene-namespaces
labs:
- easy-06-terminal-logs
related:
- vm-vs-container
- resource-limits
- security-overview
refs:
- security-docker-daemon
verified:
  docs: '2026-12-05'
  runtime: '2026-12-30'
---
## 왜 필요한가요?

컨테이너 격리의 실체입니다. 컨테이너 안에서 PID 1, 다른 hostname, 다른 IP가 보이는 이유가 namespaces입니다.

## 핵심 원리

- pid: 프로세스 번호 공간 (안에서 PID 1)
- net: 네트워크 인터페이스·라우팅·포트
- mnt: 파일시스템 마운트
- uts: hostname
- ipc, user, cgroup namespace
- cgroups v2: memory, cpu, pids, io 제한 — Ubuntu 22.04 기본

## 직접 해 보기

```bash
docker run --rm alpine ps
docker container top dac-web     # 호스트에서 본 PID
docker inspect -f "{{.State.Pid}}" dac-web
```

## 흔한 실수와 오해

- 컨테이너 안의 root = 안전하다고 생각하기 (기본은 호스트 root와 같은 UID 0)
