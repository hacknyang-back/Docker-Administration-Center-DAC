---
id: dockerfile
area: build
title: Dockerfile
level: beginner
oneLiner: 이미지를 만드는 레시피 — 위에서부터 한 줄씩 실행되는 지시사항 목록
scenes:
- scene-layers
labs:
- easy-10-dockerfile
- easy-11-build
related:
- build-cache
- multi-stage
- build-checks
- pid1-signals
refs:
- build-secrets
- dockerfile-reference
- dockerfile-best-practices
- build-context
verified:
  docs: '2026-12-05'
  runtime: '2026-12-31'
---
## 왜 필요한가요?

이미지를 만드는 방법을 파일로 남겨 두면, 누구나 읽고 고치고 같은 방법으로 다시 만들 수 있습니다 (Infrastructure as Code).

다만 **같은 Dockerfile이라고 늘 같은 이미지가 나오지는 않습니다.** 베이스 태그가 다른 이미지로 옮겨 갈 수 있고, 패키지 저장소의 내용과 복사하는 파일도 달라집니다. 베이스를 `FROM nginx:alpine@sha256:…`처럼 다이제스트로 고정하고 패키지 버전을 적으면 차이가 줄어듭니다. 대신 보안 수정이 저절로 들어오지 않으므로 주기적으로 올려야 합니다.

## 핵심 원리

- FROM: 베이스 이미지 · WORKDIR: 작업 폴더
- 공개 예제 코드만 `COPY --chmod=0644`로 읽기 권한을 명시할 수 있습니다. USER를 바꿔도 기존 파일 주인은 유지됩니다. 시작 오류는 로그와 파일 모드를 대조합니다.
- COPY/ADD: 컨텍스트 → 이미지 · RUN: 빌드 중 명령 실행
- ENV/ARG: 환경 변수 / 빌드 인자
- EXPOSE: 문서화 · USER: 실행 사용자
- CMD/ENTRYPOINT: 시작 명령 (exec 형식 권장)
- HEALTHCHECK: 상태 검사
- 빌드 컨텍스트와 .dockerignore

## 직접 해 보기

```bash
docker build -t dac-app:1.0 .
docker build --check .
```

## 흔한 실수와 오해

- COPY . . 를 맨 앞에 둬서 캐시가 매번 깨짐
- 비밀번호를 ENV/ARG로 이미지에 남김 (build secrets 사용)
