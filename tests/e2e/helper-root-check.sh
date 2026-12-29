#!/bin/bash
# Runs privileged/dac-helper.sh as real root inside a throwaway container (no host sudo, host untouched):
# apt-get/apt-cache/systemctl/dockerd/usermod/... are stubs, so only the helper's own argument checks are exercised.
# Usage: tests/e2e/helper-root-check.sh [image-with-bash]   → prints one JSON line per check, exits 1 if any fails
set -uo pipefail
cd "$(dirname "$0")/../.." || exit 1
IMG="${1:-ubuntu:22.04}" # the system the helper is for
docker run --rm -i --network none --cap-add SYS_ADMIN --security-opt apparmor=unconfined --label com.hacknyang.dac.audit=security \
  -v "$PWD/privileged/dac-helper.sh:/helper.sh:ro" --entrypoint bash "$IMG" -s <<'EOF'
set -u
mkdir -p /stub && export PATH=/stub:$PATH
for c in apt-get systemctl dockerd usermod groupadd journalctl loginctl curl gpg; do printf '#!/bin/sh\necho "[stub] %s $*"\n' "$c" > /stub/$c; chmod +x /stub/$c; done
# 5000 versions, the wanted one first: grep -q stops reading early (what `apt-cache madison` + pipefail can race on)
printf '#!/bin/sh\necho " docker-ce | 5:29.1.0-1~ubuntu.24.04~noble | https://x stable/amd64 Packages"\ni=0; while [ $i -lt 5000 ]; do echo " docker-ce | 5:20.$i.0-1 | https://x stable/amd64 Packages"; i=$((i+1)); done\n' > /stub/apt-cache; chmod +x /stub/apt-cache
useradd -m -u 1000 dacuser 2>/dev/null || adduser -D -u 1000 dacuser 2>/dev/null
# "is it active?" is answered by a file, so that a check can say yes
printf '#!/bin/sh\necho "[stub] systemctl $*"; case "$*" in *is-active*) [ -e /tmp/active ];; esac\n' > /stub/systemctl; touch /tmp/active
su dacuser -s /bin/sh -c 'echo {\"log-driver\":\"json-file\"} > /tmp/dac-daemon-1-2.json'  # DAC writes it as the user
echo '{}' > /tmp/dac-daemon-7-8.json  # root-owned: what a hard link to a root-only file would look like
echo '{"secret":"root-only"}' > /root/root-only.json && chmod 600 /root/root-only.json
# planted by another local process running as the user, as it would be on the host
su dacuser -s /bin/sh -c 'mkdir -p /tmp/dac-daemon-x && ln -sf /root/root-only.json /tmp/dac-daemon-3-4.json'
n=0; fail=0
check() { # name expected-exit [env] -- helper args...
  local name=$1 want=$2; shift 2
  local out; out=$("$@" 2>&1); local got=$?
  n=$((n+1)); [ "$got" = "$want" ] && r=PASS || { r=FAIL; fail=$((fail+1)); }
  printf '{"check":"%s","want":%s,"got":%s,"result":"%s","out":"%s"}\n' "$name" "$want" "$got" "$r" "$(printf %s "$out" | tail -1 | tr -d '"\\' | cut -c1-120)"
}
check "non-root user is refused"              2  su dacuser -s /bin/sh -c 'bash /helper.sh check'
check "unknown action is refused"            64  bash /helper.sh 'rm -rf /'
check "check (fixed action) runs"             0  bash /helper.sh check
check "service: unit outside whitelist"       3  bash /helper.sh service.restart sshd
check "service: injected unit"                3  bash /helper.sh service.restart 'docker;id'
check "service: whitelisted unit"             0  bash /helper.sh service.restart docker
check "service: stop docker takes the socket with it" 0 sh -c 'bash /helper.sh service.stop docker | grep -qF "[stub] systemctl stop docker.socket docker"'
check "packages: version not offered by apt"  3  bash /helper.sh install.packages '1.0;id'
check "packages: option-like version"         3  bash /helper.sh install.packages -e
for i in 1 2 3 4 5 6 7 8 9 10; do
  check "packages: offered version (run $i)"  0  bash /helper.sh install.packages '5:29.1.0-1~ubuntu.24.04~noble'
done
check "daemon.apply: path outside /tmp/dac-daemon-*" 3 bash /helper.sh daemon.apply /etc/passwd
check "daemon.apply: '..' inside the pattern"  3  bash /helper.sh daemon.apply /tmp/dac-daemon-x/../../root/root-only.json
check "daemon.apply: symlink to a root-only file" 3 bash /helper.sh daemon.apply /tmp/dac-daemon-3-4.json
check "daemon.apply: file not owned by the sudo user" 3 env SUDO_UID=1000 bash /helper.sh daemon.apply /tmp/dac-daemon-7-8.json
check "daemon.apply: no SUDO_UID"             3  env -u SUDO_UID bash /helper.sh daemon.apply /tmp/dac-daemon-1-2.json
check "daemon.apply: DAC's own file format"   0  env SUDO_UID=1000 bash /helper.sh daemon.apply /tmp/dac-daemon-1-2.json
check "daemon.apply: installs the checked content, leaves no root copy" 0 sh -c 'grep -q json-file /etc/docker/daemon.json && ! grep -q root-only /etc/docker/daemon.json && ! ls /tmp/tmp.* 2>/dev/null'
chmod 600 /etc/docker/daemon.json; su dacuser -s /bin/sh -c 'echo {\"log-driver\":\"local\"} > /tmp/dac-daemon-5-6.json'
check "daemon.apply: a private daemon.json stays private, each backup is kept" 0 sh -c 'for i in 1 2; do SUDO_UID=1000 bash /helper.sh daemon.apply /tmp/dac-daemon-5-6.json || exit 1; done; [ "$(stat -c %a /etc/docker/daemon.json)" = 600 ] && [ "$(ls /etc/docker/daemon.json.dac-bak.* | wc -l)" = 2 ]'
H=/home/dacuser; mkdir -p /opt/other && echo x > /opt/other/f && chmod 700 /opt/other && chmod 600 /opt/other/f
su dacuser -s /bin/sh -c 'ln -s /opt/other ~/.docker'
check "fix-dotdocker: a link is refused"      3  env SUDO_USER=dacuser bash /helper.sh postinstall.fix-dotdocker
check "fix-dotdocker: what it led to is as before" 0 sh -c '[ "$(stat -c %a /opt/other)$(stat -c %a /opt/other/f)" = 700600 ]'
rm $H/.docker; mkdir -p $H/.docker/sub; echo '{}' > $H/.docker/config.json; ln -s /opt/other $H/.docker/sub/link; chmod 600 $H/.docker/config.json
check "fix-dotdocker: a real folder is given back" 0 env SUDO_USER=dacuser bash /helper.sh postinstall.fix-dotdocker
check "fix-dotdocker: ... with all in it, links not followed" 0 sh -c '[ "$(stat -c %U /home/dacuser/.docker/config.json)" = dacuser ] && [ "$(stat -c %U:%a /opt/other/f)" = root:600 ]'
D=/var/lib/docker; mkdir -p "$D/volumes/v 1/_data" /var/lib/containerd /srv/project; echo mine > /srv/project/thesis.txt; echo x > $D/x
check "uninstall.data: refused while Docker runs" 3 bash /helper.sh uninstall.data
rm /tmp/active
if mount --bind /srv/project "$D/volumes/v 1/_data" 2>/dev/null; then
  check "uninstall.data: a folder mounted inside is let go first" 0 bash /helper.sh uninstall.data
  check "uninstall.data: ... and keeps its files" 0 sh -c '[ -f /srv/project/thesis.txt ] && [ ! -e /var/lib/docker/x ]'
else echo '{"check":"uninstall.data: mounted folder","result":"NOT RUN (mount not allowed here)"}'; fi
mkdir -p $D /srv/data; echo '{ "data-root": "/srv/data" }' > /etc/docker/daemon.json
check "uninstall.data: says that a data-root elsewhere is still there" 4 bash /helper.sh uninstall.data
check "docker-group: no SUDO_USER"            3  env -u SUDO_USER bash /helper.sh postinstall.docker-group
check "docker-group: SUDO_USER=root"          3  env SUDO_USER=root bash /helper.sh postinstall.docker-group
echo "{\"total\":$n,\"failed\":$fail}"
[ $fail = 0 ]
EOF
