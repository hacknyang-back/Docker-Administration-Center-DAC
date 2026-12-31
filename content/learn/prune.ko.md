---
id: prune
area: security
title: 자원 정리 (prune)
level: beginner
oneLiner: 쓰지 않는 컨테이너·이미지·네트워크·볼륨·빌드 캐시를 정리해 디스크를 회수합니다
scenes: []
labs:
- easy-19-cleanup
related:
- labels
- volumes
refs:
- prune
- cli-system-prune
- cli-system-df
verified:
  docs: '2026-12-05'
  runtime: null
---
## 왜 필요한가요?

실습을 반복하면 수 GB가 금방 쌓입니다. 무엇이 지워지는지 알고 정리해야 데이터를 잃지 않습니다.

## 핵심 원리

- docker system df -v 로 먼저 확인 (RECLAIMABLE)
- container prune: 중지된 컨테이너
- image prune: dangling만 / -a: 사용 안 하는 모든 이미지
- volume prune: 기본 익명 볼륨만 / --all: 이름 있는 볼륨도
- system prune: 볼륨 제외 (--volumes 를 붙이면 이름 없는 볼륨까지)
- 라벨 필터: --filter label=com.hacknyang.dac.managed=true

## 직접 해 보기

```bash
docker system df
docker system prune --filter label=com.hacknyang.dac.managed=true
```

## 흔한 실수와 오해

- system prune -a --volumes 를 습관적으로 실행
