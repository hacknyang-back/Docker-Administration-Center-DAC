---
id: writable-layer
area: images
title: 컨테이너 쓰기 레이어와 Copy-on-Write
level: beginner
oneLiner: 컨테이너가 바꾼 파일은 이미지가 아니라 컨테이너 전용 얇은 레이어에 기록됩니다
scenes:
- scene-layers
labs:
- easy-06-terminal-logs
related:
- volumes
- image-layers
refs:
- storage-drivers
verified:
  docs: '2026-12-05'
  runtime: '2026-12-30'
---
## 왜 필요한가요?

컨테이너를 지우면 그 안의 변경이 사라지는 이유이자, 데이터는 볼륨에 둬야 하는 이유입니다.

## 핵심 원리

- 이미지 레이어는 읽기 전용, 맨 위에 컨테이너별 쓰기 레이어
- 파일을 처음 수정할 때 아래 레이어에서 복사해 와서 수정 (Copy-on-Write)
- docker container diff 로 변경 파일(A/C/D) 확인
- 쓰기 레이어는 성능이 낮으므로 DB 데이터는 볼륨에

## 직접 해 보기

```bash
docker container diff dac-web
docker ps -s     # SIZE: 쓰기 레이어 크기
```

## 흔한 실수와 오해

- docker commit 을 배포 방법으로 쓰기 (재현 불가능)
