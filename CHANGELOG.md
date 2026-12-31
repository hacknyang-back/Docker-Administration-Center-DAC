# Changelog

형식: [Keep a Changelog](https://keepachangelog.com/ko/1.1.0/) · 버전: SemVer

## [0.5.0] - 2026-12-31

**정규 과정** 17개 단원을 넣은 버전입니다. 어떻게 만들고 결과를 확인했는지는 [정규 과정을 어떻게 만들고 확인했나](docs/COURSE.md), 고친 설명의 전과 후는 [개발 기록](docs/DEVELOPMENT_LOG.md), 실행한 검사는 [TEST_REPORT §23](docs/TEST_REPORT.md)에 있습니다.

### 업데이트할 때 알아 둘 것
- 데이터베이스, 접속 토큰, 디자인 설정, root 도우미는 바뀌지 않습니다. 도우미를 다시 설치하지 않아도 됩니다.
- Easy Center에서 이미 끝낸 단계는 그대로 "완료"입니다. 새로 생긴 "학습 목표"는 "확인 필요"로 보일 수 있습니다. 실습의 단추를 차례로 누르면 확인됩니다.
- 라이브러리의 약점을 고쳤으므로 업데이트를 권합니다(아래 Security).

### Added
- **Learning Center → 정규 과정**: 컨테이너 이론 4, 도커 기술 6, 운영·구조·보안 7. 단원마다 그림, 명령과 **실제로 나온 결과**, 해 보기와 정답, 근거 문서가 있습니다. 17단원에는 종합 과제와 면접 질문 17개가 있습니다.
- 그림을 화면 가득 크게 보는 단추. 큰 글자, 앞뒤 이동, 키보드(← → Space Home End, Esc)로 강의실에서 쓸 수 있습니다.
- Easy Center가 "환경 준비됨 / 작업 완료 / 학습 목표 확인됨 / 확인 필요"를 나눠 보여 줍니다. 08·09·12·16·17·18단계에 배운 것을 읽어서 확인하는 조건을 더했습니다.
- Easy 08에 "지우고, 새 컨테이너로 다시 읽기"를, 09에 "다른 컨테이너에서 접속하기"를 더했습니다.
- `npm run course:results`: 정규 과정의 결과를 실제 Engine에서 다시 재는 명령.

### Security
- WebSocket 라이브러리 `ws`(높음)와 `minimatch`(보통)에 공개된 약점. 고친 판으로 올렸습니다. DAC의 WebSocket은 로그인한 뒤에만 열립니다.

### Fixed
- 학습 모듈과 Easy Center의 틀리거나 모자란 설명 21곳. 예: 메모리를 넘으면 늘 137이라는 것, 같은 Dockerfile이면 늘 같은 이미지라는 것, Engine 29에서 실패하는 명령.
- Engine 29의 "failed to connect to the docker API" 오류를 트러블슈팅이 찾지 못하던 문제.
- Easy Center를 메뉴로 열면 단계가 끝나는 순간 다음 단계로 넘어가 버리던 문제.

## [0.4.1] - 2026-12-30

수업을 순서대로 미리 해 보고([리허설 기록](docs/CLASS_REHEARSAL.md)) 찾은 문제를 고친 버전입니다. 새 기능은 없습니다. 무엇이 문제였고 어떻게 찾아 고쳤는지는 [개발 기록](docs/DEVELOPMENT_LOG.md), 실행한 검사는 [TEST_REPORT §22](docs/TEST_REPORT.md)에 있습니다.

### 업데이트할 때 알아 둘 것
- **비밀번호 없는 helper를 설치했다면 `sudo ./privileged/setup-helper.sh`를 다시 실행하세요.** helper가 바뀌었습니다. 다시 설치하기 전에는 관리자 작업에 비밀번호를 묻습니다.
- 엔진 관리의 docker **stop**은 이제 `docker.socket`도 함께 멈춥니다. **start**를 누르면 둘 다 켜집니다.
- `install.sh`는 DAC 폴더의 파일을 다른 사용자나 그룹이 바꿀 수 있으면 그 쓰기 권한을 뺍니다. 권한을 더하지는 않습니다.
- 이미 저장된 작업 기록은 바뀌지 않습니다. 비밀번호에 `@`가 든 주소를 v0.4.0 이하에서 썼다면 그 기록에는 비밀번호의 일부가 남아 있을 수 있습니다. 걱정되면 그 비밀번호를 바꾸세요.

### Security
- 주소 속 비밀번호에 `@`가 그대로 들어 있으면 `@` 뒤쪽이 작업 기록에 남던 문제. 이제 호스트 이름 앞의 마지막 `@`까지 가립니다.

### Fixed
- **할 일을 마치고 정상 종료(코드 0)하는 컨테이너가 `--wait` 때문에 "실패"로 나오던 문제.** `hello-world` 템플릿이 그랬습니다. 0이 아닌 종료와 unhealthy는 그대로 실패입니다.
- 켜지자마자 꺼져 계속 다시 시작하는 컨테이너가 `--wait`에서 "성공"으로 나오던 문제. Compose 자신은 이것을 성공으로 알립니다.
- 대시보드, 모니터링, 빌드 캐시의 "회수 가능" 용량이 틀리던 문제. 여러 이미지가 함께 쓰는 부분을 여러 번 셌습니다. 이제 `docker system df`와 같은 값, 같은 단위이고, 알 수 없으면 "확인 불가"입니다.
- 볼륨 복원과 도커 중지 단추가 "삭제 실행"이던 문제. 단추의 이름이 하는 일과 같습니다. `down`과 실습 정리는 어떤 볼륨이 남고 어떤 볼륨이 지워지는지도 알립니다.
- 작업 로그 창이 탭과 버튼을 가리던 문제. 화면 아래쪽에 자리를 따로 차지합니다.
- Compose나 Buildx가 없을 때 알기 어려운 영어 오류만 나오던 문제. 무엇이 없고 어떤 명령으로 설치하는지 알려 줍니다.
- 기본 그룹이 docker인 터미널(`newgrp docker`)에서 받으면 관리자 작업이 거절되던 문제. 설치할 때 권한을 바로잡고, 거절할 때는 까닭과 해결 명령을 함께 보여 줍니다. 검사는 그대로입니다.
- 도커를 중지해도 1초 안에 다시 켜지던 문제.
- `live-restore`를 처음 켤 때 "컨테이너는 계속 실행됩니다"라고 잘못 알리던 문제. 그때의 재시작에서는 멈춥니다.
- `daemon.json`을 적용한 직후 다시 바꾸면 앞에서 적용한 설정이 조용히 사라지던 문제.
- `daemon.json`을 1분 안에 여러 번 적용하면 맞는 설정도 "재시작 실패"로 되돌려지던 문제.
- 관리자 작업이 실패하면 "exit 3"만 나오던 문제. 까닭을 함께 보여 줍니다.
- 끝난 빌드에 "실행 중"인 단계가 남던 문제.
- 대시보드의 "자원 정리"가 정리 화면이 아니라 `daemon.json` 화면을 열던 문제.
- 작업이 실패하면 "일부 정보를 새로 읽지 못했습니다"라는 관계없는 안내가 함께 나오던 문제.
- `down`의 확인 창이 두 번 뜨던 문제. 실행 중인 컨테이너를 지울 때는 바로 꺼진다고 알리고, 볼륨 복원에는 볼륨을 먼저 고르라고 알립니다.
- 설치 직후 새로 고침하면 docker 그룹 적용 안내가 사라지던 문제.

## [0.4.0] - 2026-12-26

보안 점검, 네 가지 디자인, 새 마스코트입니다. 약점마다 어떻게 찾고 고쳤는지는 [고친 약점으로 배우기](docs/SECURITY_LESSONS.md), 실행한 검사는 [TEST_REPORT §19~§21](docs/TEST_REPORT.md)에 있습니다. Ubuntu 22.04 가상 머신과 실제 sudo로도 확인했습니다. Firefox와 레지스트리 로그인은 확인하지 않았습니다([남은 확인](docs/TO_VERIFY.md)).

### 업데이트할 때 알아 둘 것
- **비밀번호 없는 helper를 설치했다면 `sudo ./privileged/setup-helper.sh`를 다시 실행하세요.** helper가 바뀌었고, 다시 설치하기 전에는 관리자 작업에 비밀번호를 묻습니다.
- **Compose는 화면에 보이는 파일만 실행합니다.** `.env`의 `COMPOSE_FILE`에 인터넷 주소나 작업 폴더 밖의 파일을 적었거나, 폴더에 Compose 파일이 없어 윗 폴더의 것을 쓰던 프로젝트는 이유를 말하고 실행하지 않습니다. 터미널의 `docker compose`는 그대로입니다.
- 1 MB보다 큰 Compose 파일과 Dockerfile은 실행하지 않습니다. UTF-8이 아닌 파일은 편집기에서 저장하지 않습니다.
- 로그아웃하면 열어 둔 터미널에서 실행 중이던 프로그램도 멈춥니다. 탭을 닫으면 입력을 기다리던 셸이 끝납니다.
- Docker 데이터 삭제는 Engine이 켜져 있으면 실행하지 않습니다.
- 비밀번호 방식의 관리자 작업은 DAC 폴더와 그 위의 폴더를 다른 계정이 바꿀 수 있으면 실행하지 않고, 어느 폴더인지 알려 줍니다. 자기 홈에 설치했다면 달라지지 않습니다.
- 처음 켜면 디자인은 지금까지와 가장 가까운 **클래식**입니다. 밝기, 언어, 접어 둔 메뉴는 그대로 이어집니다. 데이터베이스와 접속 토큰은 바뀌지 않습니다.

### Added
- **HackNyang Shared Foundation 1.3.0의 네 가지 디자인**: 클래식, Ember, 아레나, 한 화면. 각각 라이트·다크가 있고 상단의 디자인 버튼이나 설정에서 고릅니다. 메뉴 22개와 주소, Ctrl+K는 그대로입니다. [적용 기록](docs/verification/HSF_DESIGN.md)
- Compose 검사가 모든 네트워크에 열리는 포트, 호스트 시스템 폴더와 `docker.sock` 마운트, 호스트 네임스페이스, 강한 capability, 인터넷 주소의 `include`·`extends`를 경고합니다.
- `npm run contrast`: 여덟 화면(디자인 넷 × 밝기 둘)의 글자 대비를 잽니다.
- 라이선스를 정했습니다: [Apache License 2.0](LICENSE). 함께 든 부품의 라이선스는 [NOTICE](NOTICE)에 있습니다.
- 개발용: 버전 태그를 올리기 전에 기록, 시험, 보안 점검이 있는지 묻는 발행 문(`memory/`, [HackNyang Dev Kit](https://github.com/hacknyang-back/HackNyang-Dev-Kit)). DAC가 실행하는 코드가 아닙니다.

### Security
- 작업 폴더의 FIFO·장치·큰 파일, `.dockerignore`의 별표, 긴 로그가 DAC를 멈출 수 있던 문제.
- 이미지의 라벨이 시스템 폴더를 편집기에 열어 줄 수 있던 문제.
- `.env`나 윗 폴더 때문에 화면에 보이는 것과 다른 Compose 파일이 실행될 수 있던 문제.
- 컨테이너가 만든 링크를 구성도와 템플릿 복사가 따라가던 문제.
- 빌드 인자의 비밀 값이 프로세스 목록, 작업 기록, 프로젝트 폴더에 남던 문제. 가리지 못하던 표기(`SMTP_PASS=`, `--password 값`, `redis://:값@`)도 가립니다.
- 볼륨 백업을 다른 계정이 읽을 수 있던 문제.
- 닫거나 로그아웃한 터미널의 셸이 컨테이너에 남던 문제.
- root helper: `~/.docker` 대신 놓인 링크를 따라가던 문제, 켜져 있는 Engine의 데이터를 지우던 문제, `daemon.json`의 권한이 풀리던 문제, 다른 계정이 바꿀 수 있는 helper를 sudo로 실행하던 문제.

### Changed
- 마스코트 독을 홈페이지 카드의 그림으로 바꾸었습니다(메뉴, 안내, 접속 창, 정보, 브라우저 탭, 바탕 화면 아이콘). 책상에 앉은 모습과 하늘색 테두리까지 같습니다. [출처](docs/verification/DOCK_DESIGN.md)
- 확인 창과 작업 기록의 명령에 빠져 있던 `sh -c`, 프로젝트 폴더, 백업 위치를 적습니다. 보이지 않는 문자는 풀어 씁니다.
- 보안 점검표는 읽지 못한 값을 안전으로 쓰지 않고 `모름`으로 표시합니다.
- DAC가 만드는 이미지의 라벨은 `com.hacknyang.dac.managed` 대신 `com.hacknyang.dac.built`입니다. 실습 정리는 터미널에서 직접 만든 컨테이너를 남기고 이름을 알려 줍니다.
- `.dockerignore` 미리보기가 Docker의 규칙(`**/`, `!예외`, `<Dockerfile>.dockerignore`)을 따릅니다.
- 여러 개를 고른 일괄 작업은 지금 보이는 행에만 적용합니다.

### Fixed
- UTF-8이 아닌 파일을 저장하면 내용이 깨지던 문제.
- 이상한 값 하나로 화면 전체가 하얗게 되던 문제. 그 화면만 오류를 보여 주고 메뉴는 남습니다.
- 붙여 넣은 `docker run`에서 모르는 옵션이 조용히 빠지던 문제. 옮기지 못한 옵션을 모두 보여 줍니다.
- 잘못된 포트를 저장하면 DAC를 다시 켤 수 없던 문제.
- `docker` 명령이 없는 PC에서 작업이 실패하는 바로 그 순간에 취소하면 멈춤 신호가 엉뚱한 곳(DAC 자신)으로 갈 수 있던 문제.
- 문서의 내려받기·복제 주소가 옛 저장소 이름이던 것.
- 새 Ubuntu 22.04 **서버**에서 설치가 멈추고 "node:sqlite가 없습니다"라고 잘못 알리던 문제. 지금의 LTS인 Node.js 26에는 `libatomic1`이 필요합니다. 설치 안내에 넣었고, 없으면 설치기가 무엇을 설치할지 말합니다.

## [0.3.3] - 2026-12-23

> **보안·안정화 업데이트입니다. v0.3.2 이하 사용자는 v0.3.3으로 업데이트하세요.** v0.3.2에서 이미 토큰을 바꿨다면 다시 바꿀 필요는 없습니다. v0.3.1 이하에서 바로 올린다면 접속 토큰을 한 번 바꾸세요([방법](docs/STUDENT_INSTALL_KO.md#관리자-토큰-재설정)).

실제 Docker Engine 29.10.1(클라우드의 Ubuntu 24.04)과 Chromium에서 확인했습니다. Ubuntu 22.04 VM, Firefox, 실제 sudo는 확인하지 않았습니다. 결과: `docs/TEST_REPORT.md` §18, 남은 확인: `docs/TO_VERIFY.md`.

### Security
- **출력이 아주 많은 컨테이너나 명령 때문에 DAC가 메모리를 계속 쓰거나 멈출 수 있던 문제 (중간, v0.2.0~v0.3.2).** 이제 작업 로그와 명령 결과를 정해진 크기까지만 보관합니다. 화면이 받지 못하는 실시간 로그와 터미널 출력도 메모리에 쌓지 않고 기다립니다.
- 여러 조각으로 나뉘어 도착한 비밀 값의 일부가 작업 기록에 남을 수 있던 문제(낮음, v0.2.0~v0.3.2). 이미 저장된 기록은 바뀌지 않습니다.

### Changed
- 작업 로그와 `exec`·전경 실행 결과가 약 40만 자를 넘으면 처음 일부와 끝의 대부분을 남기고 가운데를 뺍니다. 뺀 자리에 `[DAC] ⋯ N자 생략` 줄이 들어가고 화면에도 안내가 나옵니다. 오류 이유와 마지막 출력은 항상 남습니다. 전에는 앞부분이 안내 없이 사라졌습니다.
- 빌드 단계 목록은 로그가 잘려 알 수 없는 결과를 `실행 중`이나 `0`으로 쓰지 않고 `결과 생략`으로 표시합니다.
- 64 MB를 넘는 조회 결과는 일부만 보여 주지 않고 오류로 알립니다.
- 줄바꿈 없이 멈춘 출력은 최대 1초 늦게 보일 수 있습니다.

### Fixed
- 작업이 끝난 직후에 다시 연결된 화면이 계속 `실행 중`으로 보이던 문제.
- 터미널(`-t`)을 켠 전경 실행에서 아주 짧은 출력(예: `hi`)이 비어 보이던 문제.

## [0.3.2] - 2026-12-23

> **보안 업데이트입니다. v0.3.1 이하 사용자는 모두 v0.3.2로 업데이트하고, 업데이트한 뒤 접속 토큰을 한 번 바꾸세요**([방법](docs/STUDENT_INSTALL_KO.md#관리자-토큰-재설정)).

자동 검사와 가짜 Engine으로 확인했습니다. **실제 Docker Engine과 브라우저에서는 아직 검증하지 않았습니다.** 결과: `docs/TEST_REPORT.md` §17, 남은 확인: `docs/TO_VERIFY.md`.

### Security
- **접속 토큰이 프로세스 목록에 보이던 문제 (높음, v0.2.0~v0.3.1).** `run.sh`가 브라우저를 열 때 토큰이 든 주소를 프로그램 인자로 넘겨, 같은 컴퓨터의 다른 사용자가 `ps`로 볼 수 있었습니다. 이제 본인만 읽을 수 있는 임시 파일로 열고, 그 안에는 한 번만 쓰는 60초짜리 코드만 들어갑니다. 화면이 없는 SSH 실행과 `--no-browser`는 해당하지 않습니다.
- **이미지 라벨에 적힌 원격 Compose 파일이 실행될 수 있던 문제 (중간).** 이제 프로젝트 폴더 안에 실제로 있는 파일만 씁니다. `//`나 `/.`처럼 적은 루트 폴더와 홈의 상위 폴더도 프로젝트로 받지 않습니다.
- **라벨이나 네트워크 별칭이 정규식으로 쓰이던 문제 (중간).** 특수한 값 하나로 구성도가 깨지거나 서버가 멈출 수 있었습니다.
- 작업 기록에 비밀 값의 일부가 남던 문제(낮음). 값에 공백, 쉼표, 따옴표가 있거나 이름이 `*_PWD`, `*_PASSPHRASE`인 경우입니다. 이미 저장된 기록은 바뀌지 않습니다.
- 복사용 명령에 라벨 값이 따옴표 없이 들어가던 문제(낮음).
- 학습 화면의 `lang` 값으로 다른 `.md` 파일을 읽을 수 있던 문제(낮음).

### Changed
- `-f`로 프로젝트 폴더 밖의 Compose 파일을 함께 쓰던 프로젝트는 DAC에서 400 오류로 거절됩니다. 터미널의 `docker compose`는 그대로 쓸 수 있습니다.
- 브라우저를 열 때 작업 폴더에 `dac-login-*.html`이 잠깐 생기고 60초 뒤나 DAC를 끌 때 지워집니다.

## [0.3.1] - 2026-12-20

> **보안 업데이트입니다. v0.2.0·v0.2.1·v0.3.0 사용자는 모두 v0.3.1로 업데이트하세요.** 이전 버전에는 토큰 없이 DAC API와 웹 터미널에 접근할 수 있는 로그인 우회가 있습니다.

**보안·안정화 릴리스.** 자동 검사와 가짜 Engine으로 확인했습니다. **실제 Docker Engine에서는 아직 검증하지 않았습니다.** 상세: `docs/TEST_REPORT.md` §13~§16, 남은 검증: `docs/verification/V031_INTEGRATION_PLAN.md`.

> **업데이트 뒤 한 번 다시 접속해야 합니다.** 접속 토큰이 새로 바뀌므로 DAC를 실행한 터미널의 새 접속 주소를 여세요. 이전 주소를 저장한 즐겨찾기는 쓸 수 없습니다.

### Security
- **로그인 우회 (치명적, v0.2.0~v0.3.0).** 주소 일부를 다른 방식으로 표기하면 토큰 없이 모든 API와 WebSocket(웹 터미널 포함)이 열렸습니다. 이제 주소의 글자가 아니라 실제로 연결되는 경로를 기준으로 검사합니다.
- 로그인 쿠키에 담긴 마스터 토큰이 같은 127.0.0.1의 다른 포트(실습 컨테이너)로 전송되던 문제. 쿠키를 없애고 포트별로 분리되는 브라우저 세션 키를 씁니다. 이전 토큰은 첫 실행 때 한 번 바꿉니다. 토큰 파일과 `Authorization: Bearer`를 쓰는 스크립트는 그대로 동작합니다.
- 설정 화면의 로그아웃, 모든 브라우저에서 로그아웃. 30일 동안 쓰지 않은 세션은 만료됩니다.

### Fixed
- Compose·Dockerfile·`.env`·`daemon.json` 편집기에서 빠르게 입력하면 글자가 사라지던 문제(특히 Firefox, v0.3.0에도 있음).
- Node 기본값 때문에 5초 동안 조용한 Engine 요청이 끊기던 문제. 중지·재시작·pull·exec·실시간 로그·이벤트가 끊기지 않습니다. 시간 제한은 조회에만 작업 종류별로 둡니다.
- 종료 코드를 모르거나 출력이 끊긴 `exec`를 성공(0)으로 기록하던 문제. 중간에 끊긴 응답은 오류로 처리합니다.
- 2분을 넘는 볼륨 백업·복원이 실패로 끝나고, 복원은 보조 컨테이너가 도중에 강제 삭제되던 문제. 10분을 넘는 전경 실행도 끝까지 기다리고 취소할 수 있습니다.
- 느린 Engine을 "중지"로 표시하던 문제. `응답 지연` 상태를 따로 두고 보던 화면을 유지합니다.
- 조회 실패를 `0`·`없음`·`꺼짐`·`미실행`·`변경 없음`으로 표시하던 화면들. 마지막 갱신에 실패하면 화면 위에 안내와 값의 나이를 표시합니다.
- 로그·통계·이벤트 연결이 끊겨도 표시가 없던 문제. 끊김과 종료를 구분하고 자동으로 다시 연결합니다.
- 포트 확인에 실패하면 모든 포트를 비어 있다고 답하던 문제, 멈춘 systemd 서비스를 `unknown`으로 표시하던 문제.
- DAC 서버가 응답하지 않아도 "Engine 실행 중"이 남던 문제.
- 취소를 누르면 실제로는 계속 실행 중이거나 이미 끝난 작업까지 "취소됨"으로 기록하던 문제. 프로세스가 끝난 뒤에 결과를 확정하고, 끝까지 완료된 작업은 성공으로, DAC가 결과를 모르는 작업은 "결과 미확인"으로 표시합니다.
- 같은 템플릿을 두 폴더에 복사하면 Compose 프로젝트·볼륨·빌드 이미지를 함께 쓰던 문제. 다른 이름의 복사본은 독립 프로젝트가 되고 포트도 옮길 수 있습니다. 기본 이름의 복사본은 종전과 같고, 이미 만든 복사본은 고치지 않고 안내만 합니다.
- 빌드 API가 프로젝트 폴더 밖의 컨텍스트·Dockerfile을 받던 문제(R6).
- 설치된 root helper가 예전 버전이거나 바뀌었어도 그대로 쓰던 문제. 소유자·권한·SHA-256이 맞을 때만 쓰고, 아니면 비밀번호 방식으로 돌아가며 이유를 표시합니다.
- `setup-helper.sh`가 sudoers 검사에 실패해도 "설치됨"을 출력하던 문제.
- 컨테이너가 많으면 토폴로지 글자가 1px 아래로 줄어들던 문제. 원래 크기로 그리고 좌우로 스크롤하며, Compose 밖 컨테이너는 화면 폭에 맞게 여러 줄로 놓습니다. 컨테이너는 키보드로도 열 수 있습니다.
- 좁은 화면에서 컨테이너 목록의 중지·삭제 버튼이 가려지던 문제, 다크 테마 구성도에서 글자가 보이지 않던 문제.

### Added
- `npm run e2e:faults`: 느림·실패·끊김을 주입하는 화면 회귀 검사.
- `npm run e2e:layout`: 토폴로지 글자 크기, 표 버튼 위치, 구성도 글자 대비 검사.
- 터미널의 Context가 원격 Engine이면 Context 화면에 DAC와 다른 Engine을 본다고 경고합니다.
- `npm run e2e:session`: 실제 브라우저의 로그인·자격 증명 격리 검사. `scripts/vm-verify.sh`: 실습 VM의 통합 검증.
- 작업을 취소하기 전에 무엇이 멈추고 무엇이 계속되는지 확인 창으로 알립니다.

### Changed
- root 작업은 취소할 수 없습니다(일반 사용자는 root 프로세스를 멈출 수 없음). 버튼 대신 이유를 표시합니다.
- 단위 테스트가 사용자의 `~/.local/share/dac`, `~/dac-workspace`에 파일을 만들지 않습니다.
- 문서의 대표 색상을 실제 제품 색상 `#0CBBCE`로 맞췄습니다.

## [0.3.0] - 2026-12-12

- HackNyang Design System 1.0.0의 테마 토큰, 카드 헤더, 단축키 표시와 표 선택 표시를 DAC에 통합했습니다.
- Dock은 브랜드 시트의 168×135 참고본에서 복원한 임시 이미지입니다. 제품 정보, 사이드바, 교육 안내에 적용했고 작은 파비콘은 기존 자산을 유지합니다.
- 한·영 정보 화면, 라이트·다크 대비, 키보드 선택 및 모바일 표 표시를 개선했습니다. 기존 Docker 관리 API·SQLite 형식을 유지합니다.
- 설치 스크립트가 작업 폴더와 데스크톱 등록 경로에 각각 `DAC_WORKSPACE`, `XDG_DATA_HOME`을 반영합니다. 기본 경로는 종전과 같습니다.
- 실제 Engine 화면 12장과 [검증 범위](docs/verification/DOCK_DESIGN.md)를 공개합니다.

## [0.2.1] - 2026-12-10

**교육 그림 정확성 수정 릴리스 (STEP 07-A).** 새 기능 없이 교육 그림·애니메이션·설명의 기술 오류를 고치고, 보안 검증 화면이 검증 커밋과 릴리스의 무결성 정보를 나눠 보여 주게 했습니다. v0.2.1 이후 개발을 멈추고 실제 강의에서 개선 요구를 모읍니다.

### Fixed — 교육 그림·애니메이션 기술 정확성 (STEP 07-A)
근거: OCI Image Spec(manifest·config), containerd content-flow, moby 소스(`daemon/monitor.go`, `daemon/containerd/image_pull.go`), Docker 문서(네트워크 DNS·포트 게시·ufw·저장소 드라이버·빌드 캐시·Compose 시작 순서·Ubuntu 설치), `dockerd --help`. 상세는 `docs/TEST_REPORT.md` §11.
- **이미지 Pull**: config(JSON)를 세 번째 파일시스템 레이어로 그린 오류. 매니페스트 → config 1개 + layers[] → content store(blob 원본) → snapshotter(레이어만 풀기)로 다시 그림. 레지스트리에서 받는 주체는 containerd가 아니라 dockerd(containerd 클라이언트)로 바로잡음(아키텍처 장면·명령 흐름 탭도 같이).
- **컨테이너 생애주기**: 재시작 정책은 `exited → restarting`이 아니라 `running → restarting → running`. 반대 방향 화살표 라벨이 겹쳐 읽히지 않던 문제(pause/unpause, stop/start).
- **이름 기반 DNS**: 내장 DNS가 답을 api로 보내는 것처럼 그린 화살표를 묻는 쪽(web)으로, 실제 통신은 bridge를 거치도록. 기본 bridge는 내장 DNS가 아니라 호스트 resolv.conf의 DNS 서버에 묻는다는 점을 반영.
- **포트 게시**: 같은 호스트의 127.0.0.1 연결은 docker-proxy(userland-proxy 기본값)가 중계하고, 외부 연결만 nat DNAT를 거치도록 분리.
- **Compose up**: 화살표 의미를 depends_on으로 통일, web이 api를 기다리는 근거(depends_on: api)와 "condition이 없으면 실행됨까지만 대기"를 명시, 가려지던 라벨.
- **레이어·빌드 캐시·멀티 스테이지**: 파일시스템을 바꾸는 명령이 레이어를 만든다(주로 RUN·COPY·ADD, 없는 디렉터리를 만드는 WORKDIR 등. CMD·ENV는 config만). CMD를 다시 실행되는 레이어로 표시하던 것 수정. 근거 없는 크기·시간 수치(1.1 GB, 50 MB, 30초+, 1초 내) 제거, 잘리던 팁 문장.
- **레지스트리**: `localhost:5000`은 다른 서버에서 그 서버 자신을 뜻하므로 실제 주소·TLS/insecure-registries가 필요함을 명시, push 순서(레이어 → config·매니페스트).
- 그 밖에: 명령 흐름(run)의 순서(네트워크 준비는 start 때), VM 장면의 "지금 VMware VM에서 실행 중" 단정·근거 없는 크기 문구, seccomp/AppArmor 역할, OOM 137 조건, Ubuntu docker.io를 "오래된"이 아닌 "비공식"으로.
- 실데이터 그림: 네트워크 상세가 host·none 네트워크에도 "내장 DNS 127.0.0.11"을 표시하던 문제, Compose 선언 구성도가 익명 볼륨을 bind mount로·tmpfs를 `undefined`로 표시하던 문제, 실제 구성 체인의 첫 칸 이름(CLI · DAC).
- 템플릿 요청 흐름: nginx-reverse-proxy(`a → b` 직렬이 아니라 경로별 a 또는 b), mysql(init 스크립트 → db → 데이터), local-registry(push는 dockerd가 수행). 카드 제목 "요청·데이터 흐름".
- Dockerfile Studio 지시사항 도움말에서 FROM을 "메타데이터"로 표시하던 배지.
- 표현 보완 4건: ① "RUN·COPY·ADD만 레이어" 단정을 "파일시스템을 바꾸는 명령(WORKDIR이 디렉터리를 만들 때 포함)"으로(이 호스트에서 `WORKDIR` 새 디렉터리가 8.19 kB 레이어를 만드는 것을 확인), Dockerfile Studio에 WORKDIR 표시 ② docker-proxy·DNAT 경로는 기본 설정(iptables 방화벽 백엔드, userland-proxy 사용)의 대표 동작임을 명시 ③ 기본 bridge에서 컨테이너 이름 자동 해석(서비스 검색)이 없는 것과 일반 도메인 이름 해석(호스트 resolv.conf 사본)을 구분 ④ 토폴로지의 TCP 확인은 포트 연결까지만 확인하고 앱 정상 동작은 아님을 명시(배지 `TCP 연결 성공`과 안내 문장).
- 장면 렌더러: 반대 방향 화살표를 나란히 그리는 `off`, 화살표 라벨을 박스 위에(배경 테두리) 표시. 장면 데이터 단위 테스트(`tests/unit/scenes.test.ts`, 참조 무결성 + 이번 오류 3건 회귀 방지).

### Security — 릴리스 무결성 표시
- 보안 검증 기록(검증 커밋 `b7f5d88`, 공통 10개 분야, `content/security/SHA256SUMS`)은 그대로 두고, 릴리스용 파일 목록 `content/security/RELEASE-SHA256SUMS`(222개)와 기록의 `release` 항목을 추가했습니다(`node scripts/security-record.ts release <version>`). 보안 검증 화면은 실행 중인 코드가 검증 기록과 같은지, 릴리스 파일과 같은지, 둘 다 다른지를 구분해 보여 주고, 릴리스에서 실행한 변경 범위 검사와 다시 실행하지 않은 검사를 따로 표시합니다.
- v0.2.1에서 실행한 검사: 변경 범위 확인(서버 쪽은 `apps/server/lib/assurance.ts`만 변경, 의존성 동일), `security-check` 73/73, npm audit 0건·서명 확인, 변경분 비밀값·위험 패턴 0건, 단위 테스트 53/53, 실제 Engine `e2e:real`(core·vim 제외) 30/30, 브라우저 재검증. 외부 스캐너 10개 분야는 다시 실행하지 않았습니다(결과는 `b7f5d88` 기준).

### Docs
- README·PROJECT_STATUS의 AI Agent Boarding 로드맵을 DAC 교육 제품 로드맵(STEP 07-A 완료, 07-B~10 Planned)으로 바꿨습니다.
- `docs/CLASSROOM_FEEDBACK.md`: 실제 강의에서 모을 개선 요구와 향후 검토 대상 6가지(현재 상태 포함). 이번 릴리스에서는 개발하지 않았습니다.
- `docs/TEST_REPORT.md` §11·§12, `docs/SECURITY_ASSURANCE_REPORT.md` §8.3, `docs/CONTENT_VERIFICATION.md` §6, `docs/KNOWN_ISSUES.md`.

## [0.2.0] - 2026-12-10

**안정 기준선 릴리스 (STEP 06).** 실제 Docker Engine 연동, UI/UX 개편, 기능 실증 감사(결함 36건 수정), 보안 검증(문제 15건 수정)을 묶은 첫 독립형 기준선입니다. 0.1.0 이후 실제 Docker Engine 29.10.1에서 실측하며 추가·수정했습니다 (`docs/TEST_REPORT.md` §4).

### Release
- 버전 0.2.0. 보안 검증 대상 커밋 `b7f5d88`과 비교하면 실행 코드 범위의 차이는 `package.json`·`package-lock.json`의 version 값뿐입니다. 보안 기록의 SHA-256 목록(`content/security/SHA256SUMS`, 파일 222개)은 v0.2.0 파일로 다시 만들었습니다.
- README: 실제 기능·아키텍처·네 가지 상태 구분·단계별 검증 성과·Security & Trust·개발 진행도. 스크린샷을 실제 Engine에서 찍은 새 UI 캡처로 바꾸고, 0.1.0의 가짜 Engine 캡처 26장을 지웠습니다.
- GitHub Release에 소스 압축 파일, 파일별 SHA-256 목록, `SHA256SUMS`를 첨부합니다. 서명 체계가 없어 태그와 릴리스 파일은 서명하지 않았습니다(SHA-256은 무결성 확인용이며 배포자 증명이 아님).

### Security — 보안 검증 (2026-12-10, `docs/SECURITY_ASSURANCE_REPORT.md`)
- **보안 검증 화면**(기타 → 보안 검증, `#/trust`): 10개 분야의 도구·버전·결과·수정·미검증 부분, DAC 특화 검사, 발견·보완 이력, 남은 위험. `content/security/assurance.json` 한 곳에서 화면과 `docs/SECURITY_AND_TRUST.md`를 만듭니다. 실행 중인 코드의 SHA-256을 검증 기록과 대조해 코드가 바뀌면 경고합니다. 화면에서 스캐너를 실행하지 않습니다.
- CSP(`script-src 'self'`, `frame-ancestors 'none'` 등)와 nosniff·no-referrer·X-Frame-Options·COOP·CORP 헤더, API 응답 `no-store` (SEC-05).
- root helper: 상위 경로 표기로 daemon.json 경로 검사를 우회할 수 있던 문제(SEC-02), 버전 목록이 길면 제공된 버전도 거부하던 문제(SEC-01), 검사 뒤 파일을 바꿔치기할 수 있던 틈(SEC-15: 디스크립터 하나로 열어 호출자 소유인지 확인하고 root 소유 사본을 검증·설치).
- 작업 로그 마스킹 정규식의 처리 시간 폭증(SEC-03), 권한 자식 프로세스가 먼저 끝날 때 DAC가 종료되던 문제(SEC-04).
- 입력 검증: 프로토타입 작업 ID, CLI 옵션 형태의 이미지 참조·필터, 비로컬 HTTP 확인, 작업 기록 limit, 파일시스템 오류를 500 대신 400·403·404로 (SEC-06·07·08·11·12·14).
- 데이터 폴더를 시작할 때 0700으로(SEC-09), 토큰 상수 시간 비교(SEC-10), install.sh의 nvm 설치 스크립트 SHA-256 확인(SEC-13).
- 검사 도구: `tests/e2e/security-check.ts`(73개), `tests/e2e/helper-root-check.sh`(컨테이너 실제 root 27개), `tests/unit/security.test.ts`, `scripts/security-scan.sh`, `scripts/security-record.ts`.

### Added
- **실제 토폴로지** (아키텍처 → 실제 구성, Compose Studio 구성도): Engine에서 읽은 컨테이너를 Compose 프로젝트 경계로 묶고 서비스(레플리카)·네트워크·볼륨/bind mount·실제 포트를 표시. Docker 이벤트로 자동 갱신(scale·stop 반영). DAC 밖에서 만든 자원 포함.
- 통신 **설정 근거**(환경 변수 키·bind mount 설정 파일·명령)와 **TCP 확인**(`network.test` kind=tcp, 원본 컨테이너의 네트워크 네임스페이스에서 `nc -z`)을 구분 표시.
- Compose Studio가 터미널에서 띄운 프로젝트(Engine이 아는 working_dir)의 실제 파일을 열고 compose 명령을 그 폴더에서 실행.
- Studio 파일 충돌 방지: 해시 기반 저장(409), 깨끗한 편집기는 외부 변경 자동 반영, 편집 중이면 충돌 안내·차이 보기.
- `npm run e2e:real` 실제 Engine 실측 스크립트.

### Fixed — 기능 실증 감사 (2026-12-10, `docs/verification/`)
실제 Engine에서 기능 102개를 감사해 결함 36건을 수정했습니다. 수정 내용은 기존 기능의 동작 교정이고, 새 기능은 없습니다.
- **보안**:
  - 워크스페이스 안 심볼릭 링크(대상이 아직 없는 링크 포함)로 밖의 파일을 읽고 쓸 수 있던 문제
  - 볼륨 백업·복원·내용 보기가 호스트 경로를 root 컨테이너에 마운트하던 문제
  - 설정 API로 바인딩 주소를 바꿀 수 있던 문제
  - HTTP 확인이 다른 호스트로의 리디렉션을 따라가던 문제
  - daemon.json 임시 파일을 O_EXCL로 생성
  - 작업 기록 마스킹 확대
  - Inspect 탭의 비밀 환경 변수 가림
- **실패가 성공으로 기록되던 경로**:
  - Engine 스트림 오류(pull/push)
  - `build --check`, `compose config`, 통신 테스트의 비정상 종료
  - 실습 정리의 일부 실패
  - 포그라운드 `docker run`(설치 센터 hello-world)
  - 설치 후 daemon 오류
  - 시스템 정리의 빌드 캐시 오류
  - Engine 중단 시 Easy "없음" 판정
- **GUI = CLI = 실제 상태**:
  - 재시작 정책 `no` 변경
  - `docker login` 인증 정보로 push/pull
  - 원격 Context에서 CLI·API Engine 불일치
  - cap 이름·실습 라벨의 CLI 미리보기
  - 정리 미리보기 = 실제 대상
  - Context 1개 목록
  - CLI 조회 실패 표시
  - Engine 경고 표시
  - 소켓 권한 오류의 원인 안내
- **안정성**:
  - DAC 재시작 시 빌드 자식 프로세스 종료
  - Engine 연결이 끊긴 뒤 이벤트 피드 재연결
  - exec 소켓 오류로 인한 종료 방지
  - 실패한 백업 파일 정리
- **템플릿**: java-tomcat·wordpress healthcheck, node-app 빌드, mariadb secret 파일 생성, hello-world README
- **트러블슈팅**: containerd 저장소 오류 문구, 인증 거부 매칭

### Added
- `npm run e2e:functional`(`tests/e2e/functional-audit.ts`): 실제 Engine 기능 감사 248개 검사. UI와 같은 경로로 실행하고 docker CLI로 따로 확인합니다.
- `tests/unit/remediation.test.ts`: 결함 회귀 테스트

### Changed — UI/UX 고도화 (기능 추가 없음, `docs/ui/README.md`)
- 앱 셸: 네이비 사이드바, Engine 상태 우선 상단 표시줄, 모바일(≤760px) 내비게이션 서랍, 화면 로딩 스켈레톤, 아이콘·닫기 버튼이 있는 알림.
- 상태 색 체계 통일(ok/warn/err/info, 글자·아이콘 병기), 카드·KPI·표·탭·입력·대화상자 스타일 정리, 다크 모드용 그림 토큰.
- 대시보드 정보 순서: Docker Engine → 호스트. Easy 다음 실습은 머리말 버튼으로.
- 컨테이너·이미지·볼륨·작업 기록 목록: 검색, 개수가 붙은 필터 칩, 페이지 이동, 결과 없음 상태. 모바일에서는 카드 행.
- en 모드: 화면 제목·설명, 상단 상태, 공용 컴포넌트, 확인 창, 대시보드, 주요 목록 번역.

### Fixed
- 말풍선(CatTip) 안 버튼 아이콘이 40px로 커지던 CSS 문제. 대시보드 CPU 그래프가 처음 2초 동안 비어 있던 문제.
- 420px: 글자 단위 줄바꿈, 넘침, 가로 스크롤(설치 비교표, 토폴로지 통신표, 표 전반). 네트워크 구성도 점선이 컨테이너 상자 글자를 가로지르던 문제.
- 모든 빌드가 Buildx 0.39에서 실패하던 문제 (`BUILDX_NO_DEFAULT_ATTESTATIONS` 빈 값).
- 웹 터미널: UTF-8 청크 경계 깨짐(바이너리 프레임), `TERM` 미설정으로 vi/vim 등 전체 화면 프로그램 문제, 연결 직후 크기 동기화.
- 임시 포트가 빈 값으로 보이던 문제(실제 바인딩 사용), Compose 프로젝트 목록 줄바꿈, 아키텍처 실제 구성 탭 첫 렌더 오류.

## [0.1.0] - 2026-12-05

첫 기능 완성 버전 (M0–M7). 실제 Docker 설치 환경 실측은 사용자 작업 대기 중 — `docs/USER_ACTIONS.md` #2·#3.

### Added
- **M0 기반**: Fastify 서버(127.0.0.1, 토큰 쿠키, Host/Origin 검사), Engine API 어댑터(Unix socket, 버전 협상), Action Registry, Job Runner(SQLite, 로그 스트림, 취소), Privileged Helper(고정 작업 ID), 브랜드 토큰·로고, 한/영 i18n, 라이트/다크 테마, `install.sh`·`run.sh`
- **M1 설치 센터**: 사전 점검, 공식 APT 저장소 설치 작업(단계별 진행), 설치 후 작업(docker 그룹, `sg docker` 재실행), 서비스 관리, 단계별 제거
- **M2 운영**: 컨테이너(실행 대화상자·CLI 붙여넣기 파싱·Compose 변환, 로그, exec 터미널, stats, 파일 변경, top), 이미지(레이어·히스토리·매니페스트, pull 진행), 네트워크(구성도, 연결 테스트), 볼륨(탐색, 백업/복원, 영속성 실습)
- **M3 개발 도구**: Dockerfile Studio(CodeMirror, 17개 Build Checks 로컬 검사, Visual Builder, 빌드 컨텍스트 미리보기), Build Center(단계·CACHED 분석, 빌드 비교, 캐시·builder)
- **M4 Compose**: Compose Studio(편집·검증·up/down 옵션, 구성도, 선언 vs 실행·config-hash 비교, 주석 보존 서비스 추가), 프로젝트 템플릿 15종(복사, 포트 충돌 안내, 동작 검증)
- **M5 교육**: Easy Center 20단계(자동 준비·검증·초기화·퀴즈·직접 입력 모드), Learning Center 39모듈·학습 지도·용어집, 개념 애니메이션 15장면, 트러블슈팅 23항목(오류 메시지 매칭), Architecture(개념/실제/흐름)
- **M6 운영·보안**: Engine & 보안(daemon.json diff·검증·백업·적용·복원, 로깅, 컨테이너 보안 점검표, 방화벽 정보, Context, 정리 미리보기·실습 자원만 정리), Monitoring(컨테이너·Compose 프로젝트 자원, 이벤트 타임라인, 디스크), Registry(Hub 태그·로컬 레지스트리·로그인), Terminal(컨테이너 셸, 다중 로그, CLI 가이드, `--format`/`--filter` 실습), History
- **검증 도구**: 가짜 Engine(`tests/fixtures/fake-engine.ts`, `npm run mock`), 전 화면 감사(`tests/e2e/audit.ts`), 레퍼런스 URL 검사, 단위 테스트

### Security
- 작업 로그 비밀 마스킹이 JSON 키 형태(`"token":"…"`)도 처리
- 토큰 파일을 처음부터 0600으로 생성

[0.3.1]: https://github.com/hacknyang-back/Docker-Administration-Center-DAC/compare/v0.3.0...v0.3.1
[0.2.1]: https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.2.1
[0.2.0]: https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.2.0
