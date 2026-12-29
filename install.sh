#!/usr/bin/env bash
# DAC installer — sets up Node.js (user-local, no sudo), dependencies and the web build.
# Docker itself is NOT installed here: do that inside DAC → Installation Center.
set -euo pipefail
cd "$(dirname "$0")"
NODE_MIN=22.18
say() { printf '\033[1;34m[DAC]\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m[DAC]\033[0m %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" != 0 ] || die "root로 실행하지 마세요. 일반 사용자로 ./install.sh 를 실행합니다."
. /etc/os-release
say "운영체제: ${PRETTY_NAME} ($(dpkg --print-architecture 2>/dev/null || uname -m))"
[ "${ID:-}" = ubuntu ] || say "경고: Ubuntu가 아닙니다. Installation Center 기능이 제한될 수 있습니다."
command -v curl >/dev/null || die "curl이 필요합니다: sudo apt install -y curl"

# Node.js: use existing if new enough, else install LTS with nvm into ~/.nvm (no sudo needed)
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
if [ -s "$NVM_DIR/nvm.sh" ]; then . "$NVM_DIR/nvm.sh"; fi
node_supported() {
  node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 22 || (major === 22 && minor >= 18) ? 0 : 1)' 2>/dev/null
}
if ! node_supported; then
  say "Node.js ${NODE_MIN}+ 가 없어 nvm으로 LTS를 설치합니다 (~/.nvm)"
  if [ ! -s "$NVM_DIR/nvm.sh" ]; then
    # pinned by content, not only by tag: a moved tag or a tampered download is refused instead of run
    NVM_SH=$(mktemp); curl -fsSL -o "$NVM_SH" https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh
    echo "2d8359a64a3cb07c02389ad88ceecd43f2fa469c06104f92f98df5b6f315275f  $NVM_SH" | sha256sum -c --quiet - || { rm -f "$NVM_SH"; die "nvm 설치 스크립트의 SHA-256이 다릅니다 (변조 또는 변경)"; }
    bash "$NVM_SH"; rm -f "$NVM_SH"
  fi
  . "$NVM_DIR/nvm.sh"
  nvm install --lts
  nvm alias default 'lts/*'
fi
# Node.js 26 needs a library that Ubuntu Server does not have: say so, instead of blaming the version below
if ! ERR=$(node -v 2>&1 >/dev/null); then
  case "$ERR" in *libatomic*) die "Node.js를 시작할 수 없습니다. 라이브러리 libatomic1이 필요합니다: sudo apt install -y libatomic1 을 실행한 뒤 ./install.sh 를 다시 실행하세요." ;; esac
  die "Node.js를 시작할 수 없습니다: $ERR"
fi
say "Node.js $(node -v), npm $(npm -v)"
node -e 'require("node:sqlite")' 2>/dev/null || die "이 Node.js에는 node:sqlite가 없습니다. Node 22.18 이상(권장: LTS)으로 업데이트하세요."

say "의존성 설치 (npm ci)"
npm ci --no-audit --no-fund --loglevel=error
say "웹 UI 빌드"
npm run build --silent

# --- permissions
# DAC runs one script of this folder as root, and refuses when another account could change it. In a shell whose main group is docker
# (newgrp docker) a clone belongs to that group and everybody in it may write. Only taken away here, never given.
me=$(id -un); gid=$(id -g "$me"); IFS=: read -r gname _ _ members < <(getent group "$gid") || true
mine=(-gid "$gid"); if [ "$gname" != "$me" ] || { [ -n "$members" ] && [ "$members" != "$me" ]; }; then mine=(-false); fi  # a group of one's own is no other account
open=(! -type l \( -perm -002 -o -perm -020 ! -gid 0 ! \( "${mine[@]}" \) \))
if [ -n "$(find . "${open[@]}" -print -quit)" ]; then
  chmod -R go-w . && say "이 폴더의 파일을 다른 사용자(그룹)가 바꿀 수 있어 그 권한을 뺐습니다 (chmod -R go-w). 관리자 작업에 필요합니다." ||
    say "경고: 다른 사용자(그룹)가 이 폴더의 파일을 바꿀 수 있는데 권한을 모두 바꾸지 못했습니다. 이 폴더가 내 것인지 확인하세요: ls -ld '$PWD'"
fi
d=$(pwd -P)
while [ "$d" != / ]; do
  d=$(dirname "$d")
  [ -z "$(find "$d" -maxdepth 0 ! -perm -1000 "${open[@]}")" ] || say "위 폴더를 다른 사용자가 바꿀 수 있습니다. 그대로 두면 DAC가 관리자 작업을 거절합니다. 해결: $([ -O "$d" ] || echo "sudo ")chmod go-w $(printf %q "$d")"
done
# --- end

mkdir -p "${DAC_WORKSPACE:-$HOME/dac-workspace}"
# Desktop launcher
APPS="${XDG_DATA_HOME:-$HOME/.local/share}/applications"; mkdir -p "$APPS"
cat > "$APPS/dac.desktop" <<DESK
[Desktop Entry]
Type=Application
Name=Docker Administration Center
Comment=HackNyang DAC — Docker 관리·교육
Exec=$(pwd)/run.sh
Icon=$(pwd)/assets/brand/dock.png
Terminal=true
Categories=Development;Education;
DESK
say "완료! 실행: ./run.sh  (또는 앱 목록의 'Docker Administration Center')"
