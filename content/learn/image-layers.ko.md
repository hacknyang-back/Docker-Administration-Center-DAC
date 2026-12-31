---
id: image-layers
area: images
title: 이미지 레이어
level: beginner
oneLiner: 이미지는 변경분(레이어)을 차곡차곡 쌓은 읽기 전용 파일시스템입니다
scenes:
- scene-layers
- scene-pull
labs:
- easy-03-pull
- easy-12-cache
related:
- writable-layer
- build-cache
- storage-drivers
refs:
- storage-drivers
- build-cache
verified:
  docs: '2026-12-05'
  runtime: '2026-12-30'
---
## 왜 필요한가요?

레이어를 이해하면 빌드 캐시, 이미지 크기, pull 속도, 디스크 사용량을 모두 설명할 수 있습니다.

## 핵심 원리

- 파일시스템을 바꾸는 Dockerfile 명령이 레이어를 만든다 (주로 RUN/COPY/ADD, 없는 디렉터리를 만드는 WORKDIR 등). CMD·ENV·EXPOSE·LABEL은 설정(config)만 바꾼다
- 같은 레이어는 여러 이미지가 공유(디스크·다운로드 절약)
- 이전 레이어의 파일을 지워도 크기는 줄지 않는다 (위에 "삭제 표시"만 추가)
- overlayfs가 여러 레이어를 하나의 디렉터리처럼 합쳐 보여 준다

## 직접 해 보기

```bash
docker image history nginx:alpine
docker image inspect -f "{{json .RootFS.Layers}}" nginx:alpine
```

## 흔한 실수와 오해

- RUN apt-get install 후 다음 RUN에서 rm 해도 이미지가 작아질 거라 생각하기
