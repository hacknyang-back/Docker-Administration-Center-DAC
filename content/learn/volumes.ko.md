---
id: volumes
area: storage
title: Volume · Bind Mount · tmpfs
level: beginner
oneLiner: 컨테이너가 사라져도 남아야 하는 데이터를 위한 세 가지 저장 방식
scenes:
- scene-volumes
labs:
- easy-08-volumes
related:
- writable-layer
- prune
refs:
- storage-volumes
- storage-bind-mounts
- storage-tmpfs
- storage-volumes-backup
- kernel-tmpfs
- cli-compose-down
verified:
  docs: '2026-12-05'
  runtime: '2026-12-31'
---
## 왜 필요한가요?

쓰기 레이어는 컨테이너와 함께 삭제됩니다. 데이터베이스, 업로드 파일은 반드시 볼륨에 두어야 합니다.

## 핵심 원리

- Named Volume: Docker가 관리 (기본 위치는 /var/lib/docker/volumes, `docker volume inspect`로 확인). 백업하고 옮기기 쉬움 — 데이터에 권장
- Bind Mount: 호스트 경로를 그대로 연결, 개발 중 소스 공유에 편리
- tmpfs: 메모리에 두고 컨테이너가 멈추면 사라짐 (캐시, 임시 파일). 메모리가 모자라면 스왑, 곧 디스크에 적힐 수 있음
- 빈 볼륨을 내용이 있는 경로에 연결하면 이미지 내용이 볼륨으로 복사됨 (bind는 가림)
- 백업: 임시 컨테이너로 tar. 새 볼륨에 되살려 SHA-256이 같은지까지 확인. 돌고 있는 DB의 파일 복사는 보장이 없으므로 DB의 백업 도구를 쓰거나 멈추고 복사

## 직접 해 보기

```bash
docker volume create dac-data
docker run --rm -v dac-data:/data busybox sh -c "echo hi > /data/a"
docker run --rm -v dac-data:/data busybox cat /data/a
```

## 흔한 실수와 오해

- -v 오타로 의도치 않은 익명 볼륨/디렉터리 생성
- docker compose down -v 로 DB 데이터 삭제
- docker rm -v 가 모든 볼륨을 지운다고 오해: 이름 없는 볼륨만 지우고 이름 있는 볼륨은 남김
