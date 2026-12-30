---
id: network-isolation
area: network
title: 네트워크 격리
level: intermediate
oneLiner: 서로 다른 사용자 정의 네트워크의 컨테이너는 직접 통신할 수 없습니다
scenes:
- scene-bridge-dns
labs:
- easy-09-network
related:
- network-drivers
- docker-dns
refs:
- network-overview
verified:
  docs: '2026-12-05'
  runtime: '2026-12-30'
---
## 왜 필요한가요?

DB를 백엔드 네트워크에만 두면 웹 프런트에서 바로 접근할 수 없게 설계할 수 있습니다.

## 핵심 원리

- 컨테이너는 여러 네트워크에 동시에 연결 가능 (docker network connect)
- --internal 네트워크는 외부(인터넷) 통신 차단
- Compose: networks 로 front/back 분리

## 직접 해 보기

```bash
docker network create --internal back
docker network connect back dac-web
```

## 흔한 실수와 오해

- 모든 서비스를 한 네트워크에 두기
