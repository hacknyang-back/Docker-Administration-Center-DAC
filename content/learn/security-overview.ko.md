---
id: security-overview
area: security
title: Docker 보안 개요
level: intermediate
oneLiner: 데몬 접근 통제, 이미지 신뢰, 컨테이너 권한 최소화의 세 축
scenes: []
labs:
- easy-19-cleanup
related:
- docker-group
- rootless
- firewall
refs:
- security-docker-daemon
verified:
  docs: '2026-12-05'
  runtime: '2026-12-31'
---
## 왜 필요한가요?

컨테이너는 편리한 만큼 잘못 쓰면 호스트 전체를 내줄 수 있습니다.

## 핵심 원리

- docker 그룹 = root 권한 → 구성원 최소화
- 비 root USER, --read-only, --cap-drop ALL, no-new-privileges: 저마다 막는 것이 다르므로 함께 씀 (root로 두고 capability만 빼도 / 에는 쓸 수 있음)
- --privileged, docker.sock 마운트, 호스트 / 마운트는 매우 위험
- 공식/검증 이미지, digest 고정, 정기 업데이트
- 포트는 127.0.0.1 바인딩 기본, 방화벽 이해
- Rootless 모드 고려

## 직접 해 보기

```bash
docker info --format "{{json .SecurityOptions}}"
docker inspect -f "{{.HostConfig.Privileged}}" <name>
```

## 흔한 실수와 오해

- 편의를 위해 --privileged 사용
