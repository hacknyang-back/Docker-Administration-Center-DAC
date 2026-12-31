---
id: labels
area: security
title: 라벨 (Labels)
level: beginner
oneLiner: Docker 객체에 붙이는 key=value 메타데이터 — 검색·정리·자동화의 기준
scenes: []
labs:
- easy-19-cleanup
related:
- prune
refs:
- labels
- cli-filter
verified:
  docs: '2026-12-05'
  runtime: '2026-12-30'
---
## 왜 필요한가요?

DAC는 실습 자원에 com.hacknyang.dac.* 라벨을 붙여, 사용자의 다른 자원을 건드리지 않고 정리합니다.

## 핵심 원리

- --label key=value (컨테이너, 이미지, 볼륨, 네트워크)
- Dockerfile LABEL, Compose labels
- 필터: docker ps --filter label=key=value
- Compose도 com.docker.compose.* 라벨로 자기 자원을 추적

## 직접 해 보기

```bash
docker ps -a --filter label=com.hacknyang.dac.managed=true
docker inspect -f "{{json .Config.Labels}}" dac-web
```

## 흔한 실수와 오해

- 라벨 없이 만든 실습 자원을 이름으로 하나씩 찾아 지우기
