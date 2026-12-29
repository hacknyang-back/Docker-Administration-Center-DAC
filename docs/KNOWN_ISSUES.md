# 품질 검수와 알려진 제한

2026-12-25 점검에서 고친 것은 [고친 약점으로 배우기](SECURITY_LESSONS.md)에 있습니다(v0.4.0).

DAC는 학생마다 별도의 Ubuntu VM과 Docker 엔진을 갖는 구성을 대상으로 합니다. 공개 배포 작업은 설치와 실행 설정을 정리했습니다. 다음 제품 위험은 품질 검수 기록으로 유지합니다.

| 등급 | 확인한 문제와 조건 | 관련 구현 |
| --- | --- | --- |
| ~~P0~~ 해결 (v0.3.1) | **v0.2.0~v0.3.0의 로그인 우회**: 주소 표기를 바꾸면 토큰 없이 API와 웹 터미널이 열립니다. 이전 버전을 쓰지 말고 최신 버전으로 업데이트하세요. | [인증](../apps/server/main.ts), [보안 업데이트](../README.md#v031-보안-업데이트) |
| ~~P1~~ 해결 (v0.3.2) | **v0.2.0~v0.3.1의 접속 토큰 노출**: 데스크톱에서 켤 때 토큰이 프로세스 목록에 보였습니다. v0.3.2로 업데이트하고 토큰을 바꾸세요. | [시작](../apps/server/main.ts), [보안 업데이트](../README.md#v032-보안-업데이트) |
| ~~P2~~ 해결 (v0.3.3) | **출력이 아주 많을 때의 메모리 사용**: 작업 로그와 명령 결과를 약 40만 자까지만 보관하고 뺀 글자 수를 표시합니다. **남은 제한**: 작업 기록의 개수에는 한도가 없어 오래 쓰면 기록 파일(`dac.db`)이 천천히 커집니다. | [작업 로그](../apps/server/lib/jobs.ts), [보안 업데이트](../README.md#v033-보안-업데이트) |
| ~~P1~~ 일부 해결 (v0.4.0) | **Ubuntu 22.04 VM 검증**: v0.4.0의 새 설치, 업데이트, 자동 검사를 실행했습니다([TEST_REPORT §21](TEST_REPORT.md)). Docker 중지와 복구, `daemon.json` 적용, 모든 템플릿은 v0.4.1에서 확인했습니다([§22](TEST_REPORT.md)). **남은 것**: Firefox, 창이 있는 데스크톱. | [검증 계획](verification/V031_INTEGRATION_PLAN.md) |
| P0 | 하나의 토큰이 DAC의 Docker 관리 권한을 부여합니다. 사용자별 역할과 자원 소유권은 없습니다. 호스트 bind mount, 특권 컨테이너, 관리자 helper를 다루는 VM에는 신뢰할 수 있는 사용자만 접속해야 합니다. | [인증](../apps/server/main.ts), [작업 API](../apps/server/routes/api.ts), [helper](../privileged/setup-helper.sh) |
| P0 | Easy 초기화는 고정 리소스 이름을 사용합니다. 템플릿 복사본은 v0.3.1에서 다른 이름이면 독립 프로젝트가 되도록 고쳤습니다(v0.3.3에서 실제 Engine으로 확인). **남은 제한**: v0.3.0까지 만든 복사본은 같은 Compose 프로젝트와 볼륨을 함께 쓸 수 있으며, DAC는 고치지 않고 안내만 합니다. | [Easy 08](../content/easy/easy-08-volumes.yaml), [Easy 15](../content/easy/easy-15-compose.yaml), [복사](../apps/server/lib/templates.ts) |
| ~~P1~~ 해결 | 정리 미리보기 조건을 Engine과 같게 맞췄습니다(paused·사용 중 이미지 제외). 실습 정리 카드는 네트워크와 익명 볼륨까지 표시하고, 지우지 못한 자원이 있으면 실패로 기록합니다(DEF-11, 17). 시스템 전체 정리는 여전히 Engine 전체 범위입니다. | [미리보기](../apps/web/src/pages/Engine.tsx), [정리 처리](../apps/server/actions.ts) |
| ~~P1~~ 해결 | 스트림 안 오류와 도중 연결 단절은 실패로 기록합니다. `docker login`으로 저장한 인증 정보(헬퍼 포함)를 push/pull에 보냅니다(DEF-03, 04, 28). | [스트림 처리](../apps/server/adapters/docker.ts), [레지스트리 작업](../apps/server/actions.ts) |
| ~~P1~~ 해결 | 404만 "없음"으로 판정합니다(DEF-07). DAC의 CLI 호출은 API와 같은 소켓으로 고정하고, DAC에서 원격 Context로의 전환은 거부합니다(DEF-08). **남은 제한**: 터미널에서 원격 Context로 바꾸면 터미널과 DAC가 서로 다른 Engine을 봅니다. | [실습 검증](../apps/server/lib/verify.ts), [Context](../apps/server/actions.ts) |
| ~~P2~~ 해결 | 마스킹 범위를 넓혔습니다(DEF-15). 경로는 심볼릭 링크를 따라간 실제 경로로 검사합니다(DEF-01, Critical). HTTP 확인은 리디렉션을 따라가지 않습니다(DEF-21). 스트림 중단은 실패로 기록합니다(DEF-33). **남은 제한**: 경로 검사와 쓰기 사이의 경합(TOCTOU)은 막지 않습니다. | [이력](../apps/server/lib/jobs.ts), [경로](../apps/server/actions.ts), [HTTP 검사](../apps/server/lib/verify.ts), [Engine 요청](../apps/server/adapters/docker.ts) |
| P2 | root helper 작업 가운데 설치·제거·데이터 삭제·권한 정리는 v0.4.0에서 실제 sudo로 확인했습니다([TEST_REPORT §21](TEST_REPORT.md)). 서비스와 daemon.json은 v0.4.1에서 확인했습니다(§22). 방화벽은 실제 sudo로 실행하지 않았습니다. 2026-12-10 보안 검증에서 helper를 네트워크 없는 컨테이너의 실제 root로 27개 검사했고(인자 검사 우회·버전 확인 오류·검사-사용 경쟁 조건 수정), DEF-13·32·35는 가짜 Engine·가짜 sudo로 실행 확인했습니다. 실제 sudo 확인 절차: [보안 검증 보고 §8.1](SECURITY_ASSURANCE_REPORT.md). Engine 상태 조회가 4초를 넘으면 `중지`가 아니라 `응답 지연`으로 표시합니다(v0.3.1 변경, 가짜 Engine으로만 확인). | [helper](../privileged/dac-helper.sh), [상태](../apps/server/adapters/docker.ts) |
| P2 | **사용자 판단이 필요한 위험(ACCEPTED RISK)**: NOPASSWD helper(선택 설치, 켜면 사실상 root), 비밀번호 방식에서 사용자 소유 helper 파일을 root로 실행, 파일 저장의 검사-쓰기 경쟁 조건, 빌드 API의 프로젝트 밖 컨텍스트(v0.3.1에서 막음), 로그인 링크의 토큰(1년 쿠키는 v0.3.1에서 없앰), `DAC_HOST`로 127.0.0.1 밖 노출, CSP 인라인 스타일, java-tomcat 템플릿의 root 실행. 인증 우회나 의도된 권한 경계 우회는 아니라고 판단했지만, 수용 여부는 운영 환경을 아는 사람이 정해야 합니다. 악용 조건·영향·완화: [보안 검증 보고 §8.2](SECURITY_ASSURANCE_REPORT.md), 항목별 권고안(수용 미확정): [위험 검토](verification/RISK_REVIEW_V031.md) | [Security & Trust](SECURITY_AND_TRUST.md) |
| P2 | **실제 환경에서 검증하지 못한 항목**: Docker Hub 계정 로그인·push, 템플릿 베이스 이미지의 취약점, 작업 실행·sudo·WebSocket 경로 퍼징, Chromium 이외 브라우저. DEF-13·26·27·29·33은 장애를 주입한 가짜 Engine으로, DEF-32·35는 가짜 sudo와 컨테이너 안의 실제 root로 확인했으며 실제 호스트 sudo 검증이 아닙니다. | [테스트 보고 §4.4·§9](TEST_REPORT.md) |
| P3 | 개념 애니메이션은 기본 설정(iptables 방화벽 백엔드, userland-proxy 사용, containerd image store)에서의 대표 동작을 그립니다. nftables 백엔드·userland-proxy=false·rootless·Docker Desktop·overlay2 graphdriver 변형은 그리지 않았고, 장면 단계를 이 호스트에서 패킷 수준으로 재현하지는 않았습니다. | [TEST_REPORT §11·§12](TEST_REPORT.md) |
| P3 | 휴대폰 폭(390)에서 설치 관리 화면과 영어 보안 검증 화면의 표가 좁게 나뉘거나 옆으로 넘칩니다. 컴퓨터 화면에서는 문제가 없습니다. | [TEST_REPORT §18](TEST_REPORT.md) |
| P3 | v0.2.0·v0.2.1 태그와 릴리스 파일은 서명하지 않았습니다(서명 키 체계 없음). 릴리스의 SHA-256은 파일이 손상·변경되지 않았는지만 확인하며 배포자를 증명하지 않습니다. | [CHANGELOG](../CHANGELOG.md) |
| P3 | 아키텍처 개념도에서 CLI 경로와 DAC 직접 API 경로의 표기를 더 명확히 할 수 있습니다. 전체 정리 안내는 시스템 prune과 볼륨 prune 옵션의 범위를 구분해야 합니다. | [아키텍처 화면](../apps/web/src/pages/Architecture.tsx), [정리 화면](../apps/web/src/pages/Engine.tsx) |

보안 검증(2026-12-10)의 도구별 결과, 수정 15건, 받아들인 위험과 미검증 항목은 [Security & Trust](SECURITY_AND_TRUST.md)에 있습니다.

2026-12-10 실제 Engine 기능 감사의 결과와 결함 36건은 [기능 감사](verification/FUNCTIONAL_AUDIT.md)와 [수정 보고](verification/REMEDIATION_REPORT.md)에 있습니다.

운영 데이터가 있는 VM에서는 전역 정리, 초기화, 강제 삭제, 볼륨 복원, `down --volumes`, Docker 제거를 수업 절차에 포함하지 마세요. 실제 파괴적 작업은 이 검수에서 실행하지 않았습니다. 기존 [테스트 보고서](TEST_REPORT.md)의 전 화면 검증은 가짜 Engine 기반입니다. 실제 Engine 조회와 Compose 설정 검증 범위는 [README](../README.md#검증-성과)에 기록했습니다.
