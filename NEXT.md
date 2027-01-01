# 다음 수업에서 확인할 것

v0.6.0 · 2027-01-02 · [현재 상태](PROJECT_STATUS.md) · [검증 결과](docs/TEST_REPORT.md) · [로드맵](docs/ROADMAP.md)

## 시작 전

- [학생용 설치·업데이트·복구](docs/STUDENT_INSTALL_KO.md)에 따라 전용 VM을 준비합니다. 새 복제본에서 `git -c alias.gate='!sh memory/gate.sh' gate start`를 실행합니다.
- `docker context show`와 Engine ID, 작업 폴더, cgroup, 여유 공간을 확인합니다. 기존 컨테이너, 네트워크, 볼륨, 이미지와 빌드 캐시 ID를 보관합니다. dacedu- 이름, tpl-3tier와 dac-3tier, 해당 루프백 포트가 사용 중이면 소유자 확인 전 정리하지 않습니다.
- [강사 진행표](docs/CLASS_REHEARSAL.md)의 앞부분을 따릅니다. 11단원에서 파일 저장과 컨테이너 교체를 나누고 14단원에서 사용자 경로와 헬스체크를 나눕니다. 17단원의 장애는 앞에서 보인 장애와 다르게 고릅니다.

## 다시 검사할 때

저장 기록은 `git gate test npm test`로 검사합니다. 실제 명령은 전용 Engine에 다른 실습과 빌드가 없을 때만 `npm run course:results -- check 06` 형식으로 한 단원씩 돌립니다. 실패하면 종료 코드와 근거를 먼저 확인하고, 단순히 결과를 맞추려고 저장 기록을 만들지 않습니다. 전역 정리는 하지 않습니다. 범위와 절차는 [시험 보고서](docs/TEST_REPORT.md)와 [성능 계획](docs/CLASS_BENCHMARK.md)을 참조하세요.

## 다음 판단

수업에서 가장 먼저 막히는 명령을 확인합니다. 학생이 화면을 닫고 진단 근거, 반증, 최소 복구, 같은 요청 재확인을 스스로 설명하는지 관찰합니다. 개인 식별 정보, 접속 주소의 토큰, 환경 파일, 원본 inspect, 학생 답안은 공유하지 않습니다. [남은 항목](docs/TO_VERIFY.md)에서 확인한 것만 다음 개발에 반영합니다.
