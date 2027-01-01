# HackNyang DAC 학생용 설치 가이드

학생마다 독립된 Ubuntu VM 한 대를 사용합니다. 공개 저장소이므로 설치에 GitHub 계정, Codex, Claude Code가 필요하지 않습니다.

## 1. Git과 설치 도구 준비

Ubuntu VM 터미널에서 실행합니다.

```bash
sudo apt update
sudo apt install -y git curl ca-certificates libatomic1
```

`libatomic1`은 Node.js 26이 쓰는 라이브러리입니다. Ubuntu 데스크톱에는 처음부터 있고 서버에는 없습니다.

## 2. 소스 받기와 설치

```bash
cd ~
git clone --branch v0.6.0 https://github.com/hacknyang-back/Docker-Administration-Center-DAC.git
cd Docker-Administration-Center-DAC
git -c alias.gate='!sh memory/gate.sh' gate start
./install.sh
```

처음 설치할 때 인터넷 연결이 필요합니다. 설치 스크립트는 필요하면 사용자 홈에 Node.js LTS를 설치합니다. Docker는 별도입니다. Docker가 없는 실습 VM에서는 DAC의 **설치 센터**를 열고 수업 안내에 따라 설치합니다.

### Git 없이 공개 배포본 검산

[배포 파일](https://github.com/hacknyang-back/Docker-Administration-Center-DAC/releases/tag/v0.6.0) 세 개를 같은 빈 폴더에 저장합니다. 아래 검사가 모두 성공한 경우에만 설치합니다.

```bash
sha256sum -c SHA256SUMS &&
tar -xzf dac-dock-v0.6.0-source.tar.gz &&
cd dac-dock-0.6.0 &&
sha256sum -c ../dac-dock-v0.6.0-files.sha256 &&
./install.sh
```

설치한 서버와 브라우저가 같은 VM에 있으면 루프백 주소로 엽니다. 관리 주소는 본인만 사용합니다. [실시간 시연](COURSE.md#실시간-시연) 전에는 수업용 VM의 Engine ID와 실습 폴더를 다시 확인하세요.

## 3. DAC 실행

```bash
./run.sh --no-browser
```

터미널을 열어 둡니다. `관리자 접속 주소 (토큰 포함)`가 출력되면 준비가 끝난 것입니다. 기본 포트는 **8002**입니다. 기존 DAC에서 다른 포트를 저장했다면 설정에서 8002로 저장하고 재시작하거나 `./run.sh --no-browser --port 8002`로 실행합니다.

## 4. VM IP 확인과 웹 접속

VM 안의 브라우저를 사용할 경우 바로 5단계로 이동합니다. 내 PC의 브라우저를 사용하려면 VM에서 IP와 사용자 이름을 확인합니다.

```bash
ip -br -4 addr
whoami
```

`lo`, `docker0`를 제외하고 내 PC에서 접근할 수 있는 VM 네트워크 어댑터의 IP를 사용합니다. VM의 SSH 접속이 가능해야 합니다. **내 PC의 터미널**에서 `VM_USER`와 `VM_IP`를 실제 값으로 바꿔 실행합니다.

```bash
ssh -N -L 8002:127.0.0.1:8002 VM_USER@VM_IP
```

SSH 터미널도 열어 둡니다. 이제 내 PC 브라우저에서도 VM에 출력된 `http://127.0.0.1:8002/?token=…` 주소를 사용할 수 있습니다. VM이 SSH 접속을 제공하지 않으면 VM 안의 브라우저를 사용하세요.

## 5. 최초 관리자 인증과 사용

1. DAC 실행 터미널에 표시된 **토큰이 포함된 관리자 접속 주소 전체**를 브라우저에서 엽니다. 관리자 ID나 별도 DAC 비밀번호 입력은 없습니다.
2. 대시보드의 Docker 상태를 확인합니다. Docker가 미설치 상태면 설치 센터를 열고, 권한이 없으면 설치 센터의 Docker 그룹 안내를 따릅니다.
3. 컨테이너·이미지·네트워크·볼륨·Compose 조회부터 확인합니다. `prune`, 강제 삭제, 실습 초기화, 볼륨 복원 및 `down --volumes`는 수업에서 지정한 전용 리소스의 대상과 영향을 확인한 뒤 사용합니다.

### 관리자 토큰 재설정

토큰을 잊었다면 DAC 실행 터미널의 주소를 확인하거나 DAC를 재시작해 다시 출력합니다. 토큰이 노출됐거나 변경하려면 **DAC를 먼저 종료한 뒤** 같은 Ubuntu 사용자로 아래 명령을 실행합니다.

```bash
dac_data_dir="${DAC_DATA_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/dac}"
if [ -f "$dac_data_dir/token" ]; then
  chmod 600 "$dac_data_dir/token"
  mv -- "$dac_data_dir/token" "$dac_data_dir/token.old.$(date +%s)"
fi
./run.sh --no-browser
```

재시작하면 새 토큰이 만들어지고 이전 토큰은 인증에 실패하며 모든 브라우저의 접속이 끊깁니다. 출력된 새 주소로 다시 로그인합니다. DAC의 학습 진행, Docker 리소스, sudo 비밀번호와는 별개입니다. 토큰이 포함된 주소, 토큰 파일, 이전 토큰 백업을 메신저나 저장소에 공유하지 마세요.

## 기존 설치 업데이트와 복구

**v0.3.1 이하에는 접속 토큰이 노출되는 문제가, v0.3.0 이하에는 로그인 우회도 있으므로 v0.6.0으로 업데이트합니다.** v0.3.2부터 v0.5.0까지에서 올리는 경우에도 같은 순서로 하면 됩니다. 비밀번호 없는 helper를 v0.4.0 이하에서 설치했다면 업데이트한 폴더에서 `sudo ./privileged/setup-helper.sh`를 다시 실행합니다. 업데이트하기 전에는 DAC를 종료해 둡니다.

1. DAC의 작업이 끝날 때까지 기다립니다. DAC를 실행한 터미널에서 Ctrl+C를 누릅니다. Docker Engine과 컨테이너는 그대로 둡니다.
2. 같은 사용자로 백업합니다. 아래는 기본 경로를 사용한 예입니다. 사용자 지정 설치에서는 실제 `DAC_DATA_DIR`, `DAC_DB`, `DAC_WORKSPACE`와 접속 토큰을 포함하세요.

   ```bash
   umask 077
   backup=$(mktemp -d "$HOME/dac-backup.XXXXXX")
   cp -a "$HOME/.local/share/dac" "$backup/data"
   cp -a "$HOME/dac-workspace" "$backup/workspace"
   ```

3. 기존 소스·웹 빌드를 보관하고 별도 경로에 설치합니다.

   ```bash
   git clone --branch v0.6.0 https://github.com/hacknyang-back/Docker-Administration-Center-DAC.git ~/dac-v0.6.0
   cd ~/dac-v0.6.0
   git -c alias.gate='!sh memory/gate.sh' gate start
   ./install.sh
   rm -- "${XDG_DATA_HOME:-$HOME/.local/share}/dac/token"   # 노출됐을 수 있는 토큰을 버립니다. 다음 줄에서 새로 만듭니다. v0.3.2 이상에서 이미 바꿨다면 이 줄은 빼세요
   ./run.sh --no-browser --port 8002
   ```

4. 터미널에 새로 출력된 **관리자 접속 주소**를 한 번 엽니다. 토큰을 지웠다면 저장해 둔 이전 주소는 쓸 수 없고 모든 브라우저에서 다시 접속해야 합니다. 이어서 버전, 설정, 작업 기록, Docker 자원을 확인합니다. 이전 실행에서 환경 변수나 Docker context를 지정했다면 같은 값으로 시작하세요.
5. 복구 시 새 DAC를 종료하고 보관한 경로에서 기존 버전을 시작합니다. v0.5.0에서 올린 경우 이전판과 정지 상태에서 만든 백업을 한 쌍으로 복구합니다. 로그인 우회가 있던 v0.3.0 이하로 되돌리지 마세요. 데이터 복원까지 필요하면 현재 폴더를 별도로 보관한 뒤 정지 상태에서 백업 사본을 복사하세요.

`install.sh`는 종속성과 웹 빌드를 설치하고 작업 폴더와 데스크톱 항목을 준비합니다. 다중 설치 시 `DAC_WORKSPACE`와 `XDG_DATA_HOME`으로 작업 폴더와 데스크톱 항목의 경로를 분리할 수 있습니다.
