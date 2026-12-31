# 콘텐츠 검증 결과 (CONTENT_VERIFICATION)

검증일: 2026-12-05 · 기준: Docker 공식 문서(docs.docker.com), Docker Hub 공식 이미지

## 1. 레퍼런스 URL

| 항목 | 결과 |
|---|---|
| `content/references.yaml` | 120개 항목, 고유 URL 115개, 모두 `checkedAt: 2026-12-05`, `status: stable` |
| 실제 접속 확인 | `npm run check-references` → **115/115 OK** (2xx 또는 같은 문서로의 리다이렉트) |
| 리다이렉트 | `engine/release-notes/` → `engine/release-notes/29/` (최신 주 버전 페이지로 이동, 정상) |
| 참조 무결성 | 코드·콘텐츠·템플릿의 모든 `refs:` ID가 references.yaml에 존재 (같은 스크립트가 검사) |
| URL 추측 | 없음 — 화면의 모든 공식 문서 링크는 references.yaml에서만 생성 |

## 2. 데이터형 콘텐츠

| 파일 | 개수 | 출처 / 확인 방법 |
|---|---|---|
| `build-checks.yaml` | 21 규칙 | Build checks 레퍼런스 목록과 일치. `InvalidDefinitionDescription`은 experimental 표시 |
| `dockerfile-instructions.yaml` | 18 지시어 | Dockerfile reference 목차 |
| `compose-keys.yaml` | 27 키 | Compose file reference (services / top-level) |
| `daemon-options.yaml` | 13 키 | dockerd 레퍼런스 "Daemon configuration file" |
| `glossary.yaml` | 25 용어 | 부록 B 표기 원칙 |
| `troubleshooting/*.yaml` | 23 항목 | 요구사항 18.3 표 영역 전체. 각 항목에 공식 문서 refs |
| `learn/*.ko.md` | 39 모듈 | 각 모듈 front matter `refs` + `verified` |
| `easy/*.yaml` | 20 단계 | 각 단계 refs, 검증 조건(verify), 퀴즈 |

수치가 들어간 정책 문구 (화면 표시값):
- Docker Hub pull 제한: 비인증 IP당 6시간 100회, Personal 로그인 200회 — Docker Hub usage 문서 기준.
- 로그 기본 드라이버 `json-file`, `log-opts` 값은 문자열 — logging 문서 기준 (서버 검증 로직도 같은 규칙).

## 3. 프로젝트 템플릿 이미지 태그

Docker Hub API(`/v2/repositories/library/<name>/tags/<tag>`)로 2026-12-05 확인 — **14개 모두 200 OK**:

`busybox:stable` `eclipse-temurin:21-jdk` `hello-world:latest` `httpd:2.4-alpine` `mariadb:11` `mysql:8.4` `nginx:alpine` `node:22-alpine` `postgres:17-alpine` `python:3.13-slim` `redis:7-alpine` `registry:2` `tomcat:11.0-jre21` `wordpress:6`

태그가 사라지면 템플릿 화면의 Registry → 태그 둘러보기로 현재 태그를 확인하고 `templates/<id>/`를 갱신합니다.

## 4. 재검증 방법

```bash
npm run check-references            # URL 실접속 + ID 무결성
python3 scripts/gen-reference-mapping.py   # docs/REFERENCE_MAPPING.md 재생성
```

## 5. 남은 한계

- 콘텐츠 문장의 정확성은 작성 시 공식 문서와 대조했으나, 문서 개정 시 자동 감지는 URL 생존 여부까지만 합니다.
- 영어(en) UI 문자열은 있으나 학습 모듈 본문은 한국어(ko)만 제공합니다.

## 6. 그림·애니메이션 기술 정확성 (2026-12-10, STEP 07-A, v0.2.1)

링크가 있다는 것만으로 검증을 끝내지 않고, 그림의 구성 요소·화살표 방향·단계 순서·설명 문장을 Docker 공식 문서, Compose Specification, OCI Image Spec, containerd·BuildKit 문서, moby 소스와 대조했습니다. 대상은 개념 애니메이션 15개, 명령 흐름 3개, 템플릿 흐름 15개, 실데이터 그림 7개입니다. 수정 내용, 근거, 브라우저 재검증, 미검증 항목은 `docs/TEST_REPORT.md` §11(1차 검토)·§12(표현 보완과 v0.2.1 릴리스)에 있습니다. 강의에서 나오는 개선 요구는 `docs/CLASSROOM_FEEDBACK.md`에 모읍니다.

## 7. 정규 과정과 모듈의 재확인 (2026-12-31, v0.5.0)

| 항목 | 결과 |
|---|---|
| 레퍼런스 | 고유 주소 182개를 실제로 열어 모두 정상. 새 문서로 합쳐진 주소 하나는 다시 읽고 고침 |
| 정규 과정 | 단원 17개의 명령 281개를 실제 Engine에서 실측. 화면은 저장된 결과만 보여 줌. [방법](COURSE.md) |
| 학습 모듈 | 39개를 모두 읽음. 결과로 확인한 모듈에만 `verified.runtime` 날짜를 넣음. 해 보지 않은 `rootless`, `prune` 등은 비워 둠 |
| 고친 설명 | 전과 후를 [개발 기록](DEVELOPMENT_LOG.md)에 적음 |

글을 고치면 `npm test`가 단원의 모양, 빠진 결과, 설명 없는 명령, 끊긴 링크를 찾습니다. 문장의 뜻까지는 찾지 못하므로 사람이 다시 읽어야 합니다.
