---
id: build-cache
area: build
title: 빌드 캐시와 무효화
level: intermediate
oneLiner: 입력이 같은 단계는 다시 실행하지 않고 이전 결과를 재사용합니다
scenes:
- scene-build-cache
labs:
- easy-12-cache
related:
- dockerfile
- multi-stage
refs:
- build-cache-invalidation
- build-cache-optimize
- build-cache
- cli-buildx-prune
verified:
  docs: '2026-12-05'
  runtime: '2026-12-31'
---
## 왜 필요한가요?

바뀌지 않은 단계를 다시 하지 않으므로 빌드 시간이 크게 줄어듭니다.

## 핵심 원리

- 단계의 입력에는 명령, 이전 결과, COPY 대상의 내용과 파일 모드 등이 포함됩니다. 수정 시각만 바뀌는 경우는 따로 실험하세요.
- 변경된 결과에 의존하는 단계를 확인하세요. 독립 스테이지나 이미 저장된 다른 캐시의 적중 여부는 로그에서 구분합니다.
- 자주 바뀌는 것(소스)을 뒤에, 덜 바뀌는 것(의존성)을 앞에
- RUN --mount=type=cache 로 패키지 캐시 재사용
- docker buildx du / prune 으로 캐시 관리

- 이미지 ID가 달라졌다고 캐시를 안 쓴 것이 아님. 빌드 출처 정보(provenance)에 빌드 시각이 들어가 모두 CACHED여도 ID가 달라질 수 있음. 로그의 CACHED로 확인

## 직접 해 보기

```bash
docker build -t a .   # 두 번 실행: CACHED 확인
docker buildx du
```

## 흔한 실수와 오해

- apt-get update 와 install 을 다른 RUN으로 나눠 오래된 목록 캐시 사용
