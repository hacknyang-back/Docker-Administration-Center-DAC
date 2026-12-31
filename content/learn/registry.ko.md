---
id: registry
area: images
title: Registry와 Docker Hub
level: beginner
oneLiner: 이미지를 저장하고 나눠 주는 서버 — Docker Hub는 그중 가장 큰 공개 레지스트리
scenes:
- scene-registry
labs:
- easy-14-registry
related:
- tag-digest
refs:
- trusted-content
- registry-deploy
- hub-overview
- hub-usage
- registry-image
verified:
  docs: '2026-12-05'
  runtime: '2026-12-31'
---
## 왜 필요한가요?

팀이나 서버로 이미지를 옮기는 표준 방법이 push/pull 입니다. Hub 사용 제한도 알아야 수업 중 갑자기 막히지 않습니다.

## 핵심 원리

- Official Images: docker.io/library/* (Docker가 관리)
- Hub 비인증 pull: IP(IPv4 또는 IPv6 /64)당 6시간 100회, Personal 로그인 200회 (2026-12-31 확인, 바뀔 수 있음)
- 로컬 실습 레지스트리: registry:2 이미지로 localhost:5000
- 이 컴퓨터 자신(localhost, 127.0.0.0/8)의 레지스트리는 HTTP 허용, 그 외는 HTTPS 필요(insecure-registries 설정 예외)
- 로그인 정보: ~/.docker/config.json (따로 정하지 않으면 base64로 적혀 있을 뿐 암호화된 것이 아님. credential helper 권장)

## 직접 해 보기

```bash
docker run -d -p 127.0.0.1:5000:5000 --name dac-registry registry:2
docker tag dac-app:1.1 localhost:5000/dac-app:1.1
docker push localhost:5000/dac-app:1.1
curl http://127.0.0.1:5000/v2/_catalog
```

## 흔한 실수와 오해

- 비밀번호로 docker login (Access Token 권장)
- 내 namespace가 아닌 이름으로 push
