---
id: build-checks
area: build
title: Build Checks
level: beginner
oneLiner: 빌드 전에 Dockerfile의 흔한 실수를 찾아 주는 BuildKit 검사
scenes: []
labs:
- easy-10-dockerfile
related:
- dockerfile
refs:
- build-checks
- build-checks-reference
verified:
  docs: '2026-12-05'
  runtime: '2026-12-31'
---
## 왜 필요한가요?

실행해 봐야 알 수 있던 실수(JSON 형식 CMD, 대소문자 불일치 등)를 미리 잡습니다.

## 핵심 원리

- docker build --check . 로 검사만 수행
- 예: JSONArgsRecommended, FromAsCasing, UndefinedVar, SecretsUsedInArgOrEnv
- # check=skip=규칙 또는 # check=error=true 지시문

## 직접 해 보기

```bash
docker build --check .
```

## 흔한 실수와 오해

- 경고를 무시하고 shell 형식 CMD 사용
