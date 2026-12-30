---
id: multi-stage
area: build
title: Multi-stage Build
level: intermediate
oneLiner: 빌드 단계와 실행 단계를 나눠, 최종 이미지에는 결과물만 담습니다
scenes:
- scene-multistage
labs:
- easy-13-multistage
related:
- build-cache
- dockerfile
refs:
- build-multi-stage
verified:
  docs: '2026-12-05'
  runtime: '2026-12-31'
---
## 왜 필요한가요?

컴파일러·빌드 도구가 빠진 작은 이미지는 다운로드가 빠르고 공격 표면이 작습니다.

## 핵심 원리

- FROM … AS build 로 단계 이름 지정
- COPY --from=build 로 필요한 파일만 복사
- --target 으로 특정 단계까지만 빌드 (테스트용)
- 최종 베이스: alpine, distroless, scratch 등

## 직접 해 보기

```bash
docker build -t dac-app:1.1 .
docker images dac-app
```

## 흔한 실수와 오해

- 최종 단계에 불필요한 빌드 도구 남김
