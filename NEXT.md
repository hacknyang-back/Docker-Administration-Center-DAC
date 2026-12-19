# NEXT — v0.3.1 후보 인수인계

작성 2026-12-20. 다음 할 일은 하나입니다: **실제 Docker Engine이 있는 Ubuntu 22.04 실습 VM에서 통합 검증을 실행하고 결과를 기록합니다.**
기능 개발은 끝났습니다. 검증에서 나온 결함 수정 말고는 추가하지 않습니다.

## 1. 현재 상태

- v0.3.0(`071fa2e`)에 안정화 변경을 더한 후보입니다. 브랜치 `v0.3.1-candidate`에 로컬 커밋만 있고, 버전 표시는 아직 `0.3.0`입니다.
- 개발 노드에는 Docker가 없었습니다. **실제 Engine에서 확인된 항목은 없습니다.**

| 구분 | 상태 | 근거 |
|---|---|---|
| 자동: 단위 163, 타입, 빌드, 레퍼런스 ID | 통과 | [TEST_REPORT §15.4](docs/TEST_REPORT.md) |
| 모의(가짜 Engine): 세션 28, 보안 77, 장애 63, 배치 78, 화면 125 | 통과 | 같은 절 |
| 실제 Engine: `e2e:real`, `e2e:functional`, 수동 C·D·E·G | **미검증** | [통합 검증 계획](docs/verification/V031_INTEGRATION_PLAN.md) |

## 2. VM 준비

1. 운영 자원이 없는 Ubuntu 22.04 VM, 여유 공간 20 GB 이상, sudo 가능한 일반 사용자. **설치 전 스냅샷**을 만듭니다(수동 E6에 필요).
2. 전달 파일 두 개(`dac-v0.3.1-candidate.tar.gz`, `.sha256`)를 옮겨 확인하고 풉니다.
   ```bash
   sha256sum -c dac-v0.3.1-candidate.tar.gz.sha256
   gzip -dc dac-v0.3.1-candidate.tar.gz | git get-tar-commit-id    # 만든 커밋 (git이 있을 때)
   mkdir -p ~/dac-candidate && tar -xzf dac-v0.3.1-candidate.tar.gz -C ~/dac-candidate && cd ~/dac-candidate
   ```
3. Docker Engine·Buildx·Compose 설치: [공식 Ubuntu 절차](https://docs.docker.com/engine/install/ubuntu/), [docker 그룹](https://docs.docker.com/engine/install/linux-postinstall/). 다시 로그인한 뒤 `docker version`이 sudo 없이 되어야 합니다. 설치 확인용 `hello-world`를 실행했다면 그 컨테이너와 이미지를 지웁니다.
4. Node.js와 브라우저 라이브러리. `install.sh`는 sudo 없이 Node.js(`~/.nvm`)를 준비합니다.
   ```bash
   ./install.sh && . ~/.nvm/nvm.sh
   sudo env "PATH=$PATH" npx playwright install-deps chromium firefox
   ```
5. **두 번째 스냅샷**을 만듭니다.

## 3. 검증 순서

1. `scripts/vm-verify.sh` — 빈 Engine에서만 실행됩니다. 결과: `~/dac-verify-<시각>/summary.tsv`(REAL / FAKE / AUTO 구분). 종료 코드 0만 통과입니다.
2. 수동 검증: [계획 §4](docs/verification/V031_INTEGRATION_PLAN.md)의 C → D → G → E 순서. C9~11과 E는 Docker를 멈추므로 실습 VM에서만 합니다.
3. 결과를 `docs/TEST_REPORT.md`의 새 절 §16에 적습니다. §13~§15는 고치지 않습니다. 실행하지 않은 항목은 "미검증"으로 남깁니다.

## 4. 알아 둘 것

- `e2e:functional`에는 **실제 docker로 실행된 적이 없는 새 검사**(12초 중지, 대기만 종료, 템플릿 복사본 2개)가 있습니다. 실패하면 검사 오류인지 제품 결함인지 먼저 가립니다.
- 이름을 바꾼 템플릿 복사본 15종을 실제 Compose가 해석하는지는 한 번도 확인하지 못했습니다(계획 D2·D3).
- root helper의 무결성 확인은 가짜 sudo로만 시험했습니다(계획 E).
- 보안 검증 화면이 "릴리스 파일과 다름"을 표시하는 것은 릴리스 전 코드이므로 정상입니다.
- `vm-verify.sh`를 실행할 때 `DAC_DOCKER_SOCK`을 설정하지 않습니다. 가짜 소켓을 가리키면 모의 결과가 REAL로 기록됩니다.
- 결과 폴더를 전달하기 전에 `environment.txt`와 로그에 남은 VM 이름·경로를 확인합니다.
- 압축파일에는 Git 이력이 없습니다. VM에서 고친 내용은 패치로 가져와 `v0.3.1-candidate` 브랜치에 커밋합니다.

## 5. 잔여 위험 8건

모두 **수용 미확정**이며 결정은 프로젝트 소유자가 합니다: [위험 검토](docs/verification/RISK_REVIEW_V031.md). R1·R2는 계획 E, R4는 계획 G, R6은 계획 D10, R8은 계획 F의 결과를 보고 판단합니다.

## 6. 하지 말 것 (실제 Engine 검증이 통과하고 승인받기 전)

버전 변경 · GitHub push · 태그 · Release · 위험 수용 확정 · 기능 추가.

통과한 뒤의 순서: 위험 8건 결정 → 버전 변경 → `RELEASE-SHA256SUMS` 재생성 → `master` 병합 → push·태그·Release. 단계마다 승인을 받습니다.
