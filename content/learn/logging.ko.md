---
id: logging
area: operations
title: 로그와 로깅 드라이버
level: intermediate
oneLiner: 컨테이너의 stdout/stderr를 Docker가 모아 드라이버(json-file, local, journald…)에 저장합니다
scenes: []
labs:
- easy-06-terminal-logs
related:
- daemon-json
- prune
refs:
- logging-configure
- cli-container-logs
verified:
  docs: '2026-12-05'
  runtime: '2026-12-31'
---
## 왜 필요한가요?

로그 파일이 디스크를 가득 채우는 사고를 막고, 어디서 로그를 볼지 알 수 있습니다.

## 핵심 원리

- 앱은 파일이 아니라 stdout/stderr로 로그를 써야 docker logs 로 보임
- 기본 json-file은 회전 없음 → log-opts max-size, max-file 설정
- local 드라이버는 압축·회전 기본 제공

## 직접 해 보기

```bash
docker logs -f --tail 50 dac-web
docker info --format "{{.LoggingDriver}}"
```

## 흔한 실수와 오해

- 로그 회전 없이 장기 운영 → no space left on device
