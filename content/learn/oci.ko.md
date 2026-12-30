---
id: oci
area: basics
title: OCI 표준과 이미지 형식
level: intermediate
oneLiner: 이미지와 런타임의 규격을 정한 개방형 표준 — 그래서 Docker 이미지를 다른 도구도 실행할 수 있습니다
scenes: []
labs: []
related:
- tag-digest
- multi-platform
- containerd-store
refs:
- oci-image-spec
- oci-runtime-spec
- oci-distribution-spec
- containerd-store
verified:
  docs: '2026-12-05'
  runtime: '2026-12-30'
---
## 왜 필요한가요?

Docker가 만든 이미지를 Kubernetes(containerd)나 Podman도 그대로 씁니다. 공통 규격(OCI Image/Runtime/Distribution Spec)이 있기 때문입니다.

## 핵심 원리

- Image Spec: 매니페스트, 설정(JSON), 레이어(tar) 구조
- Runtime Spec: runc 같은 런타임이 config.json으로 컨테이너를 만드는 방법
- Distribution Spec: 레지스트리 API (/v2/…)
- Engine 29를 새로 설치하면 기본인 containerd image store는 받은 매니페스트와 레이어를 그 형식대로 저장합니다.

## 직접 해 보기

```bash
docker buildx imagetools inspect nginx:alpine
```

## 흔한 실수와 오해

- "Docker 이미지"와 "OCI 이미지"를 다른 것으로 생각하기
