---
id: containerd-store
area: architecture
title: containerd image store
level: advanced
oneLiner: Engine 29 신규 설치부터 이미지를 containerd snapshotter로 저장합니다
scenes: []
labs: []
related:
- storage-drivers
- image-layers
refs:
- oci-image-config
- containerd-store
verified:
  docs: '2026-12-05'
  runtime: '2026-12-30'
---
## 왜 필요한가요?

docker info 의 Storage Driver가 overlayfs(io.containerd.snapshotter.v1)로 보이는 이유이며, 멀티 플랫폼 이미지와 attestation을 로컬에 그대로 보관할 수 있게 됩니다.

## 핵심 원리

- 이전: graph driver(overlay2)가 /var/lib/docker 에 저장
- 이후: containerd가 /var/lib/containerd 에 콘텐츠와 스냅샷 저장
- 이 방식에서는 이미지 ID가 받은 다이제스트와 같게 보입니다. 이전 방식에서는 설정(config)의 SHA-256이라 달랐습니다. 이미지 ID를 만드는 법은 OCI 규격에 없습니다
- 업그레이드한 기존 설치는 설정에 따라 이전 방식을 유지할 수 있음

## 직접 해 보기

```bash
docker info --format "{{.Driver}} {{json .DriverStatus}}"
```

## 흔한 실수와 오해

- du /var/lib/docker 만 보고 이미지 용량을 판단
