# CLAUDE.md — DAC 작업 규칙

제품: DAC / Docker Engine 관리 웹 root 도우미 Compose / Ubuntu 22.04, 로컬 웹, root 권한
현황: NEXT.md

요구사항 원본: `docs/REQUIREMENTS.md` (v2.0). 진행 상태: `PROJECT_STATUS.md`. 사람이 할 일: `docs/USER_ACTIONS.md`.

## 제품 원칙 (추가 개발의 기준)

DAC는 교육용 시뮬레이터가 아니라 **실제 Docker Engine을 설치·관리·운영하는 GUI**이고, 실제 환경의 구조와 변화를 시각화하는 것이 핵심입니다.

- **실제 Docker 상태 = CLI 결과 = DAC GUI = 시각화 결과.** 화면의 값은 Engine API/CLI에서 읽은 것만.
- DAC 밖(터미널의 `docker run`·`docker compose`)에서 만든 자원도 자동 발견·표시. 라벨이 없어도 보여야 함.
- 토폴로지는 세 종류를 구분: **Docker 사실**(inspect의 네트워크·마운트·포트) / **설정 근거**(환경 변수 키·bind mount 파일·명령, 미검증) / **검증된 통신**(TCP 확인 성공 — 포트 연결까지만, 앱 정상 동작 확인 아님). 개념도는 `ConceptBadge`.
- Studio는 실제 파일을 열고, 외부 변경과 충돌하면 자동으로 덮어쓰지 않음(`PUT /files`의 `base` 해시, 409).
- 교재 실습을 에뮬레이터·새 메뉴로 복제하지 않음. Learning/Easy/설치 센터·레퍼런스는 유지하되, 실제 관리 기능과 상태 시각화의 정확성이 우선.
- 테스트 결과는 실측/가짜 Engine/미검증을 구분해 `docs/TEST_REPORT.md`에 기록.

## 구조

```
apps/server/        Fastify 5 (Node 26이 .ts를 직접 실행 — import 경로에 .ts, 지울 수 있는 타입 문법만)
  main.ts           127.0.0.1 바인딩, 토큰 또는 세션 키, Host/Origin 검사
  actions.ts        Action Registry 핸들러 (ID → Engine API / docker CLI / helper)
  adapters/         docker.ts (Unix socket, API 버전 협상), system.ts
  lib/              jobs(작업 실행·마스킹), privileged(sudo -S / helper), verify(검증 조건), content, store(SQLite),
                    topology(Compose 경계·네트워크·마운트·포트 + 통신 근거)
  routes/           api.ts (/api/*), ws.ts (/ws/logs|stats|events|exec|jobs)
apps/web/src/       React 19 + Vite 8. pages/*.tsx = 메뉴 1개, components/ = 공용
packages/actions/   registry.ts — 모든 작업의 메타데이터(제목, CLI, API, 위험도, 권한, refs, learn)
packages/lint/      dockerfile / compose / buildlog / diff (순수 함수, 단위 테스트 대상)
packages/visual/    개념 애니메이션 장면 데이터
privileged/         dac-helper.sh (고정 작업 ID만), setup-helper.sh
content/            references.yaml(유일한 URL 출처), learn/*.md, easy/*.yaml, troubleshooting/*.yaml, …
templates/<id>/     프로젝트 템플릿 15종 (template.yaml + 파일)
tests/unit          Vitest · tests/e2e/audit.ts 전 화면 감사 · tests/fixtures/fake-engine.ts
```

## 명령

| 목적 | 명령 |
|---|---|
| 개발 | `npm run dev` |
| 빌드 | `npm run build` |
| 단위 테스트 | `npm test` |
| 타입 | `npm run typecheck` |
| 레퍼런스 URL 검증 | `npm run check-references` (`--offline`: ID만) |
| 정규 과정의 결과 재기 (실제 Engine) | `npm run course:results -- make 02 06` / `check` (이름은 `dacedu-`, 12·14·17은 템플릿과 Easy의 `tpl-3tier`·`dac-3tier`도 씀. 적어 둔 ID만 지움. 14는 작은 arm64 busybox를 받음. 도는 동안 같은 Engine에서 Easy 16·3-Tier 템플릿·빌드를 하지 않음) |
| Docker 없이 실행 | `npm run mock` → 127.0.0.1:7481 |
| 화면 감사 | `npm run e2e:mock -- --routes dashboard,containers --widths 1440 --themes light,dark --langs ko,en` |
| 장애 화면 검사 (가짜 Engine) | `npm run build && npm run e2e:faults` (느림·실패·끊김·응답 없음을 주입. `--only first,later,logs,slow,hang,gone`과 `--port`로 나눠 동시 실행 가능) |
| 배치·대비 검사 (가짜 Engine) | `npm run build && npm run e2e:layout` (토폴로지 글자 크기, 표 버튼, 구성도 대비. `--only topology,buttons,contrast`와 `--port`로 나눠 실행) |
| 로그인·자격 증명 격리 (실제 브라우저, 가짜 Engine) | `npm run build && npm run e2e:session` (Firefox는 `npx playwright install firefox`) |
| 실습 VM 통합 검증 | `scripts/vm-verify.sh` (빈 Engine에서만. 계획: `docs/verification/V031_INTEGRATION_PLAN.md`) |
| 실제 Engine 실측 | `npm run e2e:real -- --base http://127.0.0.1:8002` (CLI로 3-Tier를 띄워 발견·토폴로지·파일 충돌·PTY vim 검증 후 정리) |
| 실제 Engine 기능 감사 | `npm run e2e:functional -- --base http://127.0.0.1:8012 [--only containers,images]` (별도 DATA_DIR·워크스페이스·`DOCKER_CONFIG`의 DAC 대상, 248개 검사, 결과는 `docs/verification/`) |
| 매핑 문서 재생성 | `python3 scripts/gen-reference-mapping.py` |

콘텐츠(content/)는 DAC_DEV 가 없으면 메모리에 캐시됩니다 → 바꾼 뒤 서버 재시작.

## 새 작업(Action) 추가

1. `packages/actions/registry.ts`에 `C({...})`(docker socket) 또는 `R({...})`(root) 추가: `id`, `title{ko,en}`, `cli(a)`, `api(a)`, `risk`, `refs`, `learn`.
2. `apps/server/actions.ts`에 같은 ID의 핸들러. 인자는 `need()`로 검증. root 작업은 `runHelper(id, arg, pw, …)`.
3. root 작업이면 `privileged/dac-helper.sh`의 `case`에도 같은 ID 추가 (인자는 고정 형식만).
4. 웹에서는 `runAction(id, args)` — 위험/root 작업은 확인 창이 자동으로 뜹니다.

## Engine 요청과 화면 상태

- 시간 제한은 `idleLimit()`(adapters/docker.ts)에서 작업 종류별로: 조회는 제한, 변경·스트림은 제한 없음(작업 취소로 끝냄). Node 기본값(5초)에 맡기지 않는다.
- 읽지 못한 값은 `0`·`없음`·`중지`로 쓰지 않는다. `useApi`의 `data === null`은 "모름"이고, 실패는 상단 안내(`readFailures`)와 `ErrorState`가 알린다.
- Engine을 쓸 수 있는지는 `engineUp(s)` 하나로 판단한다(`unresponsive` = 느림, 중지 아님).
- 출력 크기는 모른다고 본다. 명령·컨테이너의 출력은 `growRaw()`로 모으고 `clipRaw()`로 돌려준다(lib/mask.ts, 이미 가린 글자는 `grow`·`clip`). 통째로 읽어야 하는 값은 `READ_MAX`에서 오류로 끝낸다. 브라우저로 이어 보내는 스트림은 `relay()`를 쓴다(ws.ts). 잘린 로그로 센 수는 `leftOut()`을 확인하고 "모름"으로 둔다.
- 취소는 Engine 작업의 종료가 아니다. 새 작업은 `cancelInfo()`(registry.ts)에서 멈춤/일부 적용/대기만 종료/취소 불가 중 어느 것인지 확인한다. 프로세스가 끝나기 전에 결과를 기록하지 않는다.
- 구성도 색은 `--dg-*` 토큰만 쓴다(직접 쓴 밝은 색은 다크 테마에서 글자를 가린다).

## 콘텐츠 추가

- 레퍼런스: `content/references.yaml`에 id/title/url 추가 → `npm run check-references`.
- 학습 모듈: `content/learn/<id>.ko.md` (front matter: id, area, title, level, oneLiner, scenes, labs, related, refs).
- 트러블슈팅: `content/troubleshooting/*.yaml` (match 정규식, checks, fixes, refs).
- 템플릿: `templates/<id>/template.yaml` + 파일. 이미지 태그는 Docker Hub에서 존재 확인.

## 파일 쓰기

- Studio·편집기 저장은 `GET /files`의 `hash`를 `PUT /files`의 `base`로 돌려보냄. 새 파일은 `base` 없이(있으면 409). 덮어쓰기는 사용자가 고른 경우에만 `overwrite: true`.
- 경로는 `projectPath()`: 워크스페이스 또는 Engine이 아는 Compose 프로젝트의 working_dir 안만.
- 파일은 제자리 쓰기(`lib/files.ts`의 `writeInPlace`) — rename 방식은 단일 파일 bind mount를 끊음.

## 남이 쓴 것을 다룰 때

이미지 라벨, 받은 프로젝트의 파일, 컨테이너가 마운트한 폴더, 컨테이너의 출력은 남이 쓴 것이다. 이유와 예: `docs/SECURITY_LESSONS.md`.

- 파일은 `lib/files.ts`의 `readRegular`·`peek`·`writeInPlace`로만 읽고 쓴다(FIFO·장치·큰 파일·UTF-8이 아닌 파일).
- Compose 파일은 `composePlan()`이 정한 것을 `-f`로 넘긴다. 프로젝트 이름은 계산하지 않고 `projectName()`으로 Compose에게 묻는다.
- 남이 쓴 글자로 정규식을 만들지 않는다. 처리 시간은 입력 길이에 비례해야 한다.
- 비밀 값은 명령 인자로 넘기지 않는다. 기록하기 전에 `mask()`, 넘긴 값은 `hideValues()`.
- 지우는 작업은 라벨이 이미지에서 물려받은 것인지 확인한다.

## 디자인

- `apps/web/public/hn/`는 고치지 않는다(시험이 해시를 비교). DAC의 색은 `dac.brand.css`, 메뉴는 `lib/nav.ts`.
- 색은 `--hn-*`의 별명만 쓰고, 색을 바꾸면 `npm run contrast`를 돌린다(디자인 넷 × 밝기 둘).

## 금지 사항

- 웹에서 임의 호스트 셸/임의 root 명령 실행 기능을 만들지 않는다. root는 helper의 고정 작업 ID만.
- 인증에 쿠키를 쓰지 않는다(같은 127.0.0.1의 모든 포트로 전송됨). 웹의 API 호출은 `http()`, WebSocket은 `openWs()`만 쓴다. `/api` 주소를 `<a href>`·`<img src>`로 직접 열 수 없다.
- 로그인·권한 판단을 `req.url` 글자 비교만으로 하지 않는다(인코딩된 주소·절대 주소가 같은 핸들러에 닿음). `/api`·`/ws`의 모든 경로는 `main.ts`의 검사를 거치며 새 경로는 `security-check`가 자동으로 포함한다.
- sudo 비밀번호를 저장·로그·DB에 남기지 않는다 (작업 args에서 `password` 삭제, 로그는 `mask()`).
- 레퍼런스 URL을 추측하지 않는다 — `content/references.yaml`에 있고 검증된 것만.
- Docker/이미지 버전을 하드코딩하지 않는다 — Engine API 협상값, Docker Hub 조회값 사용.
- 0.0.0.0 바인딩 금지. 실습 포트도 기본 `127.0.0.1:`.
- 사용자 개인 정보(이메일 등)를 외부 요청에 넣지 않는다.
- 실습 자원에는 라벨 `com.hacknyang.dac.managed=true`(+ lab/step)를 붙인다.

## 발행 문 (HackNyang Dev Kit)

`memory/gate.sh`는 버전 태그를 올리기 전에 세 줄 기록, 시험, 보안 점검이 있는지 묻습니다([사용법](https://github.com/hacknyang-back/HackNyang-Dev-Kit)). 새로 받은 폴더에서는 한 번만 `git -c alias.gate='!sh memory/gate.sh' gate start`를 실행합니다.

1. `memory/LOG.md` 맨 위에 그 버전의 세 줄(정한 것, 덴 것, 다음 제품에게)을 쓰고, `node scripts/security-record.ts release <버전>`과 `report`를 돌리고, 코드를 커밋합니다.
2. `git gate test npm test`와 `git gate review …`를 실행합니다. 시험 줄과 점검 줄은 이 명령만 적습니다. 안 했으면 했다고 적지 않습니다.
3. 커밋하고 태그를 `git push origin v0.0.0`처럼 올린 뒤 릴리스를 만듭니다. `--no-verify`로 건너뛰거나 `gh release create`로 태그를 만들지 않습니다.

안 고친 약점, 집과 VM의 주소, 계정은 `memory/private/`에만 적습니다(Git에 올라가지 않습니다).
