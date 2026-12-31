---
id: storage-drivers
area: linux
title: Storage Driver와 OverlayFS
level: advanced
oneLiner: 여러 읽기 전용 레이어와 쓰기 레이어를 합쳐 하나의 파일시스템처럼 보여 주는 커널 기능
scenes:
- scene-layers
labs: []
related:
- image-layers
- writable-layer
- containerd-store
refs:
- storage-drivers
- containerd-store
verified:
  docs: '2026-12-05'
  runtime: '2026-12-30'
---
## 왜 필요한가요?

이미지 레이어와 Copy-on-Write가 실제로 어떻게 동작하는지 보여 줍니다.

## 핵심 원리

- lowerdir(이미지 레이어들) + upperdir(쓰기 레이어) → merged
- Engine 29 신규 설치: containerd snapshotter의 overlayfs
- 예전 버전에서 업그레이드한 Engine은 overlay2 storage driver를 그대로 쓸 수 있음
- 같은 파일을 여러 레이어가 가지면 위쪽이 보임

## 직접 해 보기

```bash
docker info --format "{{.Driver}}"
mount | grep overlay | head -3
```

## 흔한 실수와 오해

- /var/lib/docker 안의 파일을 직접 수정
