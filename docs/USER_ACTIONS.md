# 사용자 작업 목록 (USER_ACTIONS)

DAC 개발·검증 중 **사람이 직접 해야 하는 작업**입니다. 완료하면 체크해 주세요.

| # | 상태 | 작업 | 이유 | 방법 |
|---|---|---|---|---|
| 1 | ☐ 권장 | **VMware 스냅샷 생성** (Docker 미설치 상태) | 설치 실습을 반복 재현 | VMware → VM → Snapshot → Take Snapshot (이름 예: `clean-no-docker`) |
| 2 | ☐ 필수 | **DAC 설치 센터에서 Docker 설치 실행** | M1 완료 기준 = 실제 VM에서 APT 설치·검증 | `./run.sh` → 브라우저 → 설치 센터 → 2. APT 저장소 설치 → **설치 시작** → sudo 비밀번호 입력 |
| 3 | ☐ 필수 | **docker 그룹 적용** | 그룹은 새 로그인 세션부터 적용됨 | 설치 완료 화면의 **DAC를 sg docker로 재시작** 버튼, 또는 로그아웃 → 로그인 → `./run.sh` |
| 4 | ☐ 선택 | Docker Hub 로그인 | 비인증 Pull 제한(6시간 100회, IP 단위) 완화 — 교실 환경에서 중요 | DAC → 레지스트리 → 로그인 (토큰 권장) |
| 5 | ☐ 선택 | Privileged Helper 설치 (비밀번호 입력 생략) | 관리자 작업마다 비밀번호를 묻지 않게 | `sudo ./privileged/setup-helper.sh` (root 소유 복사본 + 해당 스크립트 전용 sudoers 규칙). DAC 업데이트 뒤 설정 화면에 "이 DAC와 다름"이 보이면 같은 명령을 다시 실행 |
| 6 | ☐ 선택 | Docker 제거 후 재설치 검증 | 제거 기능 실측 (27.2-17) | 설치 센터 → 제거 → 패키지/데이터/저장소 순서 (스냅샷 권장) |
| 7 | ☐ 선택 | Playwright MCP용 Google Chrome | Claude Code의 Playwright MCP 플러그인은 `/opt/google/chrome`을 찾음. 현재는 프로젝트 로컬 Chromium(`npx playwright install chromium`)으로 대체 중 | `sudo npx playwright install chrome` (선택) |
| 8 | ☐ 필수 (Docker 설치 후) | **실제 환경 실측 함께 하기** | 지금까지 Docker 화면은 가짜 Engine으로만 검증됨 | 설치 후 Claude에게 "실측 진행"이라고 알려 주세요. `docs/TEST_REPORT.md` §4 체크리스트를 자동/수동으로 진행합니다 |

## 비밀번호 처리 방식

- 관리자 작업 확인 창에서 입력한 sudo 비밀번호는 **해당 작업 한 번**에만 `sudo -S`로 전달되고 즉시 폐기됩니다. DB·로그·작업 기록에 저장되지 않습니다.
- 매번 입력이 번거로우면 5번(helper 설치)을 사용하세요. 이 경우 `/usr/local/lib/dac/dac-helper.sh`(root 소유)만 비밀번호 없이 실행할 수 있고, helper는 고정된 작업 ID만 실행합니다.
