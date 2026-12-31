---
id: compose-model
area: compose
title: Docker Compose 애플리케이션 모델
level: beginner
oneLiner: 여러 컨테이너·네트워크·볼륨을 YAML 하나로 선언하고 한 번에 실행합니다
scenes:
- scene-compose-up
labs:
- easy-15-compose
- easy-16-multi
- easy-17-redeploy
related:
- docker-dns
- volumes
refs:
- compose-overview
- compose-app-model
- compose-file
- compose-startup-order
- compose-env
- compose-watch
verified:
  docs: '2026-12-05'
  runtime: '2026-12-31'
---
## 왜 필요한가요?

docker run 명령을 여러 개 외우는 대신, 원하는 상태를 파일로 버전 관리하고 팀과 공유합니다.

## 핵심 원리

- services / networks / volumes / configs / secrets
- 프로젝트 이름: 폴더 이름 또는 name: (자원 이름 접두사)
- up: 원하는 상태와 실제 상태를 비교해 필요한 것만 재생성
- depends_on + condition: service_healthy 로 시작 순서
- .env 와 ${VAR:-기본값} 보간: 파일의 빈칸을 채울 뿐, 컨테이너에 저절로 들어가지 않음 (넣으려면 environment 또는 env_file)
- docker compose config 로 최종 결과 확인
- watch: 소스 변경 시 자동 동기화/재빌드

## 직접 해 보기

```bash
docker compose config
docker compose up -d --wait
docker compose ps
docker compose down
```

## 흔한 실수와 오해

- ports를 따옴표 없이 써서 YAML 해석 오류
- .env를 고치고 restart: 바뀌지 않음. 같은 컨테이너를 다시 켤 뿐이므로 up -d로 다시 만들어야 함
- down -v 로 데이터 볼륨까지 삭제
- depends_on만으로 DB 준비를 기다린다고 생각 (조건이 없으면 켜진 것까지만 기다림)
