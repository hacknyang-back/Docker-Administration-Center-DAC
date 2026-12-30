---
id: docker-daemon
area: architecture
title: Docker Daemon (dockerd)
level: beginner
oneLiner: systemd가 관리하는 Docker의 서버 프로세스
scenes:
- scene-architecture
labs: []
related:
- daemon-json
- docker-architecture
refs:
- daemon-config
- daemon-start
- daemon-troubleshoot
verified:
  docs: '2026-12-05'
  runtime: null
---
## 왜 필요한가요?

데몬이 꺼지면 모든 docker 명령이 실패합니다. 설정(daemon.json), 로그(journalctl), 서비스 상태를 볼 줄 알아야 합니다.

## 핵심 원리

- systemd 단위: docker.service, docker.socket (소켓 활성화)
- 설정 파일: /etc/docker/daemon.json
- 데이터: /var/lib/docker. 이미지는 저장 방식에 따라 여기나 /var/lib/containerd에 있음 (`docker info`의 Storage Driver와 driver-type으로 확인)
- 로그: journalctl -u docker

## 직접 해 보기

```bash
systemctl status docker
journalctl -u docker -n 30 --no-pager
sudo dockerd --validate --config-file /etc/docker/daemon.json
```

## 흔한 실수와 오해

- daemon.json과 systemd 플래그(-H)에 같은 옵션을 넣어 시작 실패
