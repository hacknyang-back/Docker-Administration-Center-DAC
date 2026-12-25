# v0.3.1 통합 검증 계획 (실제 Docker Engine)

작성 2026-12-20. 대상: 릴리스 v0.3.1. VM 준비부터의 순서는 [NEXT.md](../../NEXT.md).
**v0.3.1은 이 검증보다 먼저 릴리스했습니다. 아래 개선은 모두 가짜 Engine으로만 확인했습니다. 이 계획을 실행하기 전에는 실제 환경에서 확인된 것이 없습니다.**

## 1. 지금까지의 개선

| 구분 | 개선 | 근거 | 실제 환경에서 확인할 곳 |
|---|---|---|---|
| 1단계 | 5초 넘는 중지·pull·로그·백업이 끊기거나 실패로 기록되던 문제 | [§13](../TEST_REPORT.md) | B, C1~8 |
| 1단계 | 느린 Engine을 "중지"로, 읽지 못한 값을 `0`·`없음`으로 표시하던 문제 | §13 | C9~11 |
| 2단계 | 취소와 실제 종료의 구분, "결과 미확인" | §14.1 | B, D4~9 |
| 2단계 | 템플릿 복사본의 프로젝트·볼륨·이미지 분리 | §14 | B, D1~3 |
| 2단계 | root helper 소유자·권한·SHA-256 확인 | §14 | E |
| 2단계 | 토폴로지 글자 크기, 작업 버튼, 다크 테마 대비 | §14 | B(screens), F |
| 2단계 | 빌드 컨텍스트를 프로젝트 안으로 제한 (R6) | [위험 검토](RISK_REVIEW_V031.md) | D10 |
| 추가 | 편집기에서 빠르게 친 글자가 사라지던 문제 (v0.3.0에도 있음) | §15.3 | A(session), G5 |
| 보안 | 로그인 우회 수정 (v0.2.0~v0.3.0) | §16 | B(security), G8 |
| R4 | 쿠키를 없애고 브라우저별 세션 키 사용, 로그아웃·만료 | §15 | B(security), G |

## 2. 준비

- **운영 자원이 없는** Ubuntu 22.04 이상 실습 VM. 여유 공간 20 GB 이상, 인터넷 연결.
- Docker Engine·Compose·Buildx, 현재 사용자가 `docker` 그룹, Node.js 22.18 이상.
- 브라우저 검사용 시스템 라이브러리(sudo 필요, 새 VM에서 한 번): `npm ci` 뒤 `sudo env "PATH=$PATH" npx playwright install-deps chromium firefox`. 없으면 `browser` 항목이 실패로 기록됩니다.
- **스냅샷 2개**: Docker 설치 전(E6용), 설치 후(B 시작 전).

릴리스 파일을 받아 무결성을 확인하고 풉니다.

```bash
mkdir -p ~/dac-release && cd ~/dac-release
for f in dac-dock-v0.3.1-source.tar.gz dac-dock-v0.3.1-files.sha256 SHA256SUMS; do curl -fLO https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/download/v0.3.1/$f; done
sha256sum -c SHA256SUMS && tar -xzf dac-dock-v0.3.1-source.tar.gz && cd dac-dock-0.3.1
```

## 3. 자동 검증 (A·B)

```bash
scripts/vm-verify.sh            # 전체. 나눠서: --only auto  /  --only fake  /  --only real
```

- 별도 DAC(포트 8012)와 별도 데이터·작업·Docker 설정 폴더를 씁니다. sudo를 쓰지 않고 Docker 서비스를 멈추지 않습니다.
- 이미 컨테이너·볼륨·네트워크·이미지가 있는 Engine에서는 실행을 거부합니다.
- 결과는 `~/dac-verify-<시각>/summary.tsv`에 **REAL / FAKE / AUTO**로 나뉘어 기록됩니다. 종료 코드 0만 통과이고, 실행하지 못한 검사는 통과로 세지 않습니다.

| 단계 | 내용 | 합격 기준 |
|---|---|---|
| A. AUTO·FAKE | 설치, 빌드, 타입, 단위, 장애·배치·세션 화면 | 모두 통과 |
| B. REAL | `security-check`, `e2e:real`, `e2e:functional`, 화면 감사, 검사 전후 자원 비교 | 모두 통과, `leftovers` 차이 없음 |

`e2e:functional`의 새 검사(12초 중지, 대기만 종료, 복사본 2개)는 여기서 처음 실행됩니다. 실패하면 제품 결함과 검사 오류를 먼저 구분합니다.

수동 확인용 DAC는 이렇게 띄웁니다.

```bash
export T=$HOME/dac-manual; mkdir -p $T/{xdg/dac,ws,docker}
DAC_PORT=8012 DAC_DATA_DIR=$T/xdg/dac DAC_WORKSPACE=$T/ws DOCKER_CONFIG=$T/docker npm start
```

## 4. 수동 검증

**C. 상태 정확성 (1단계)**: [테스트 보고 §13.4](../TEST_REPORT.md)의 1~11번과 13번. 9~11번은 Docker를 멈춥니다.

**D. 취소·복사본·빌드 (2단계)**

| # | 절차 | 합격 기준 |
|---|---|---|
| 1 | v0.3.0에서 만든 `three-tier` 복사본이 있는 폴더를 새 DAC로 열기 | 파일·프로젝트 이름 그대로. 같은 볼륨으로 up, 방문 수 유지 |
| 2 | `three-tier`를 기본 이름과 `second`(포트 이동)로 복사해 함께 up, `second`만 `down -v` | 둘 다 응답. `tpl-3tier`의 컨테이너·볼륨·방문 수 유지 |
| 3 | 15개 템플릿을 다른 이름으로 복사해 up·검증·down | `e2e:functional`의 templates 항목이 모두 통과 |
| 4 | 1 GB 이상 이미지 pull 중 취소 | 취소됨. `docker images`에 없고 네트워크 수신이 멈춤 |
| 5 | `sleep 60`이 있는 빌드 취소 | 취소됨. `pgrep -f 'buildx build'` 결과 없음 |
| 6 | Compose up 중 취소 | 프로세스가 끝난 뒤 "취소됨 · 일부만 적용". 화면의 컨테이너가 `docker compose ps -a`와 같음 |
| 7 | SIGTERM을 무시하는 컨테이너 중지 중 "그만 기다리기" | "결과 미확인" 표시, 몇 초 뒤 실제로 `exited` |
| 8 | 큰 볼륨 복원 중 취소 | "일부만 적용" 표시, 보조 컨테이너 남지 않음 |
| 9 | 중지 요청 중 `sudo systemctl restart docker` | 실패가 아니라 "결과 미확인" |
| 10 | `curl -s -X POST -H "Authorization: Bearer $(cat $T/xdg/dac/token)" -H 'Content-Type: application/json' -d '{"args":{"dir":"second","context":"..","tag":"r6:1"}}' http://127.0.0.1:8012/api/actions/build.run` | 거부되고 이미지가 생기지 않음(R6). Build Center의 일반 빌드는 성공 |
| 11 | `export DOCKER_CONFIG=$T/docker; docker context create r --docker host=ssh://u@192.0.2.1 && docker context use r` 뒤 Engine → Context. 끝나면 `docker context use default; unset DOCKER_CONFIG` | "터미널과 DAC가 다른 Engine을 봅니다" 경고 |

**E. 실제 sudo** (Docker 서비스가 멈추므로 마지막에, 스냅샷 뒤)

| # | 절차 | 합격 기준 |
|---|---|---|
| 1 | [보안 검증 보고 §8.1](../SECURITY_ASSURANCE_REPORT.md) 전체와 `bash tests/e2e/helper-root-check.sh` | 문서의 기대값 |
| 2 | `sudo ./privileged/setup-helper.sh` 뒤 설정 화면 | 설치본 사용, 비밀번호를 묻지 않음. `journalctl _COMM=sudo`에 DAC의 상태 확인(`check`)이 얼마나 자주 남는지 **기록** (v0.3.0부터 있던 동작) |
| 3 | `echo '#' \| sudo tee -a /usr/local/lib/dac/dac-helper.sh` 뒤 root 작업 | 설정에 "다름 (사용 안 함)", 비밀번호를 물음. 다시 설치하면 2번으로 복귀 |
| 4 | `sudo chmod o+w /usr/local/lib/dac/dac-helper.sh` | "소유자·권한 문제 (사용 안 함)" |
| 5 | `daemon.json` 적용이나 서비스 재시작 중 작업 창 | 취소 버튼 대신 이유 표시, 로그는 끝까지 이어짐 |
| 6 | 설치 센터의 Docker 설치 중 취소 (Docker가 없는 스냅샷) | 진행 중인 단계는 끝나고 다음 단계는 시작하지 않음. "일부만 적용" 표시 |
| 7 | `sudo ./privileged/setup-helper.sh --remove` | sudoers 규칙과 사본이 없어짐, 비밀번호 방식 |

**G. 로그인 (R4)**

| # | 절차 | 합격 기준 |
|---|---|---|
| 1 | v0.3.0으로 로그인한 브라우저가 있는 데이터 폴더를 복사해 새 DAC로 실행 | "DAC에 다시 접속하세요" 표시. 새 접속 주소를 열면 접속되고 작업 기록·설정 유지 |
| 2 | 내 PC에서 `ssh -N -L 8012:127.0.0.1:8012 사용자@VM_IP` 뒤 접속 주소 열기 | 로그인, 실시간 로그, 웹 터미널, 새로 고침 모두 동작 |
| 3 | `docker run --rm -p 127.0.0.1:8090:8090 python:3.13-alpine python -u -c "import http.server as h; H=type('H',(h.BaseHTTPRequestHandler,),{'do_GET':lambda s:(print(s.headers),s.send_response(200),s.end_headers())}); h.HTTPServer(('',8090),H).serve_forever()"` 뒤 같은 브라우저에서 `http://127.0.0.1:8090` 열기 | 출력된 헤더에 `dac_token`·`Authorization`이 없음 |
| 4 | 웹 터미널을 연 채 다른 탭에서 로그아웃 | 터미널이 닫히고 두 탭 모두 접속 안내 표시 |
| 5 | Compose Studio에서 저장하지 않은 글이 있는 채로 로그아웃, 새 탭에서 다시 접속 | 원래 탭의 글이 그대로. 빠르게 친 글자도 빠짐없이 남음 |
| 6 | `docker` 그룹 적용(`sg docker` 재시작) 또는 DAC 재시작 | 다시 로그인하지 않아도 됨 |
| 7 | 설정 → 모든 브라우저에서 로그아웃 | VM과 PC 브라우저 모두 접속 안내 |
| 8 | `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8012/%61pi/status` | `401` |

**F. 선택**: Safari에서 로그인과 G3, java-tomcat 일반 사용자 실행(R8).

## 5. 판정과 기록

- 모든 자동 항목과 C·D·E·G가 통과해야 "실제 Engine 검증 완료"로 적습니다. 실패·미실행 항목은 그대로 적고, 제품 결함은 다음 버전에서 고칩니다.
- 결과는 `docs/TEST_REPORT.md`에 새 절(§17)로 적고 §13~§16의 가짜 Engine 결과를 고치지 않습니다.
- 결과 폴더를 전달할 때: 접속 토큰은 스크립트가 지웁니다. `environment.txt`와 로그에 VM의 이름·경로가 남을 수 있으니 확인합니다.
- 실패 시 스냅샷으로 되돌립니다. v0.3.0은 로그인 우회가 있으므로 격리된 실습 VM에서만 되돌립니다. 되돌아가도 데이터 폴더는 그대로 쓸 수 있고, 접속 주소만 다시 엽니다(가짜 Engine으로 v0.3.0 → 현재 → v0.3.0 순서로 확인: 로그인과 작업 기록 유지).
- 통과한 뒤: README·KNOWN_ISSUES의 "미검증" 표시를 결과로 바꾸고, 위험 8건의 수용 여부를 결정합니다.
