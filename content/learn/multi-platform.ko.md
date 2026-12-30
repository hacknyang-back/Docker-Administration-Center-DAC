---
id: multi-platform
area: images
title: 이미지 인덱스와 멀티 플랫폼
level: intermediate
oneLiner: 하나의 태그가 amd64, arm64 등 여러 플랫폼용 이미지를 가리킬 수 있습니다
scenes: []
labs: []
related:
- tag-digest
- oci
refs:
- build-multi-platform
verified:
  docs: '2026-12-05'
  runtime: '2026-12-30'
---
## 왜 필요한가요?

Apple Silicon Mac에서 만든 이미지가 이 VM(amd64)에서 exec format error 를 내는 이유입니다.

## 핵심 원리

- 이미지 인덱스(manifest list) → 플랫폼별 매니페스트
- pull 시 Engine이 자기 플랫폼을 골라 받음
- attestation(SBOM/provenance)도 인덱스에 함께 들어감
- buildx build --platform linux/amd64,linux/arm64 로 동시 빌드

## 직접 해 보기

```bash
docker buildx imagetools inspect nginx:alpine
uname -m
```

## 흔한 실수와 오해

- --platform 을 지정하지 않고 다른 아키텍처에서 빌드한 이미지를 배포
