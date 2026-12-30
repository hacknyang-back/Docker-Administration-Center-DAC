---
id: vm-vs-container
area: basics
title: 가상머신과 컨테이너의 차이
level: beginner
oneLiner: VM은 하드웨어를 가상화하고, 컨테이너는 운영체제(커널)를 나눠 씁니다
scenes:
- scene-vm-container
labs:
- easy-00-environment
related:
- namespaces
- docker-overview
refs:
- engine-overview
verified:
  docs: '2026-12-05'
  runtime: '2026-12-30'
---
## 왜 필요한가요?

지금 DAC가 돌아가는 곳이 VMware VM이고, 그 안에서 다시 컨테이너를 실행합니다. 두 기술의 계층을 구분하면 성능·격리·용량의 차이를 이해할 수 있습니다.

## 핵심 원리

- VM: 하이퍼바이저 위에 게스트 OS 전체(커널 포함)를 부팅. 그만큼 메모리와 디스크를 쓰고 켜지는 데 시간이 걸림
- 컨테이너: 호스트 커널 위에서 namespaces로 격리, cgroups로 자원 제한. 부팅이 없어 프로세스 하나를 켜듯 시작
- 그래서 리눅스 컨테이너는 리눅스 커널이 필요합니다 (Mac/Windows의 Docker Desktop은 내부에 리눅스 VM을 둡니다)
- 격리 강도는 VM이 더 강합니다. 컨테이너는 커널 취약점을 공유합니다.

## 직접 해 보기

```bash
uname -r                      # 호스트 커널
docker run --rm busybox uname -r  # 컨테이너 안에서도 같은 커널!
```

## 흔한 실수와 오해

- 컨테이너마다 다른 커널 버전을 쓸 수 있다고 생각하기
- debian 이미지 = debian 커널이라고 생각하기 (파일과 프로그램만 debian)
