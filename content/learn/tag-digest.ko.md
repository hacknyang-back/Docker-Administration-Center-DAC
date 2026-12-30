---
id: tag-digest
area: images
title: Tag와 Digest
level: beginner
oneLiner: 태그는 움직이는 이름표, 다이제스트는 내용으로 계산한 고정 주소
scenes:
- scene-pull
- scene-registry
labs:
- easy-03-pull
- easy-14-registry
related:
- registry
- multi-platform
refs:
- cli-image-tag
- cli-image-pull
verified:
  docs: '2026-12-05'
  runtime: '2026-12-30'
---
## 왜 필요한가요?

nginx:latest 는 내일 다른 이미지를 가리킬 수 있습니다. 재현 가능한 배포에는 digest 고정이 필요합니다.

## 핵심 원리

- 이름 구조: [registry/][namespace/]repo[:tag][@sha256:digest]
- 생략 시: docker.io/library/…:latest
- digest는 매니페스트의 sha256 — 내용이 같으면 어디서나 같음
- docker tag 는 같은 Image ID에 이름만 추가

## 직접 해 보기

```bash
docker pull nginx:alpine
docker images --digests nginx
docker pull nginx@sha256:<digest>
```

## 흔한 실수와 오해

- latest = 최신 버전이라고 믿기 (그냥 기본 태그 이름)
