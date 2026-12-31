---
id: docker-group
area: architecture
title: docker 그룹과 소켓의 의미
level: beginner
oneLiner: docker 그룹 = docker.sock 에 쓸 수 있는 권한 = 사실상 root 권한
scenes: []
labs:
- easy-01-install
related:
- rootless
- security-overview
refs:
- linux-postinstall
- security-docker-daemon
verified:
  docs: '2026-12-05'
  runtime: '2026-12-31'
---
## 왜 필요한가요?

sudo 없이 docker를 쓰려고 그룹에 추가하지만, 그 의미를 알고 써야 합니다. 그룹 구성원은 호스트 / 를 마운트한 컨테이너를 띄워 무엇이든 할 수 있습니다.

## 핵심 원리

- /var/run/docker.sock 소유: root:docker, 권한 660
- usermod -aG docker $USER 후 **새 로그인 세션**부터 적용
- 바로 적용: newgrp docker 또는 sg docker -c "명령" (DAC의 "그룹 적용해서 다시 시작")
- 공용 환경에서는 Rootless 모드가 대안

## 직접 해 보기

```bash
ls -l /var/run/docker.sock
id -nG
getent group docker
```

## 흔한 실수와 오해

- 그룹 추가 직후 같은 터미널에서 permission denied → 재로그인 필요
- chmod 666 docker.sock 같은 위험한 해결책 쓰기
