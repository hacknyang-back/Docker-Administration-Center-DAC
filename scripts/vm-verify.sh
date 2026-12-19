#!/usr/bin/env bash
# Integrated check on a practice VM with a real Docker Engine (plan: docs/verification/V031_INTEGRATION_PLAN.md).
# Usage: scripts/vm-verify.sh [--out DIR] [--only auto,fake,real] [--allow-existing]
# Uses its own DAC (port 8012, own data/workspace/Docker config folder under --out); never touches ~/.local/share/dac, ~/dac-workspace, sudo or the Docker service.
# The real part creates and removes containers, images, volumes and networks: it refuses an Engine that already holds any, unless --allow-existing.
set -uo pipefail
cd "$(dirname "$0")/.."
OUT="$HOME/dac-verify-$(date +%Y%m%d-%H%M%S)"; ONLY=auto,fake,real; EXISTING=0; PORT=8012
while [ $# -gt 0 ]; do case "$1" in
  --out) OUT="${2:?--out needs a folder}"; shift ;;
  --only) ONLY="${2:?--only needs auto,fake,real}"; shift ;;
  --allow-existing) EXISTING=1 ;;
  *) sed -n '2,6p' "$0"; exit 2 ;;
esac; shift; done
want() { [[ ",$ONLY," == *",$1,"* ]]; }
stop() { echo "중단: $*" >&2; exit 2; }

if ! command -v node >/dev/null && [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]; then set +u; . "${NVM_DIR:-$HOME/.nvm}/nvm.sh"; set -u; fi
node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>22||(a===22&&b>=18)?0:1)' 2>/dev/null || stop "Node.js 22.18 이상이 필요합니다 (./install.sh)"
[ "$(id -u)" != 0 ] || stop "root가 아닌 일반 사용자로 실행하세요"
resources() { docker ps -aq --no-trunc | sed 's/^/container /'; docker volume ls -q | sed 's/^/volume /'; docker network ls --format '{{.Name}}' | grep -vxE 'bridge|host|none' | sed 's/^/network /'; docker images --format '{{.Repository}}:{{.Tag}}' | sed 's/^/image /'; }
if want real; then
  docker version >/dev/null 2>&1 || stop "이 사용자로 Docker Engine에 연결되지 않습니다 (docker version 확인, docker 그룹은 다시 로그인해야 적용)"
  case "$(docker context inspect --format '{{.Endpoints.docker.Host}}' 2>/dev/null)" in unix://*) ;; *) stop "현재 docker context가 이 VM의 소켓이 아닙니다" ;; esac
  docker compose version >/dev/null 2>&1 && docker buildx version >/dev/null 2>&1 || stop "Compose와 Buildx 플러그인이 필요합니다"
  [ -z "$(resources)" ] || [ $EXISTING = 1 ] || stop "이 Engine에 이미 컨테이너·볼륨·네트워크·이미지가 있습니다. 깨끗한 실습 VM에서 실행하세요 (감수하려면 --allow-existing)"
  [ -z "$(ss -tlnH "sport = :$PORT")" ] || stop "포트 $PORT 를 다른 프로그램이 쓰고 있습니다"
fi
mkdir -p "$OUT"/{xdg/dac,ws,docker,logs} && OUT="$(cd "$OUT" && pwd)" || exit 2
chmod 700 "$OUT/xdg/dac"
{ date -Is; uname -srm; . /etc/os-release && echo "$PRETTY_NAME"; echo "node $(node -v)"; sha256sum package.json apps/server/main.ts apps/server/lib/session.ts privileged/dac-helper.sh; docker version 2>&1; docker compose version 2>&1; docker buildx version 2>&1; } > "$OUT/environment.txt"
printf '구분\t검사\t결과\t로그\n' > "$OUT/summary.tsv"
FAILED=0; PREP=1
# run <REAL|FAKE|AUTO> <name> <command…>: only exit code 0 is a pass
run() { local kind=$1 name=$2 r; shift 2; echo "▶ [$kind] $name"; if "$@" > "$OUT/logs/$name.log" 2>&1; then r=통과; else r="실패(exit $?)"; FAILED=$((FAILED+1)); tail -n 5 "$OUT/logs/$name.log" | sed 's/^/    /'; fi; printf '%s\t%s\t%s\tlogs/%s.log\n' "$kind" "$name" "$r" "$name" | tee -a "$OUT/summary.tsv"; [ "$r" = 통과 ]; }
skip() { printf '%s\t%s\t실행 안 함(%s)\t-\n' "$1" "$2" "$3" | tee -a "$OUT/summary.tsv"; FAILED=$((FAILED+1)); }

run AUTO install npm ci && run AUTO build npm run build || PREP=0
[ $PREP = 1 ] || { echo "설치·빌드에 실패해 멈춥니다: $OUT"; exit 1; }
run AUTO browser bash -c 'npx playwright install chromium firefox && node -e "const p=require(\"@playwright/test\");(async()=>{for(const n of [\"chromium\",\"firefox\"]){const b=await p[n].launch();console.log(n,b.version());await b.close()}})().catch(e=>{console.error(e.message);process.exit(1)})"' || echo "    브라우저 라이브러리가 없으면: sudo npx playwright install-deps chromium firefox"
if want auto; then run AUTO typecheck npm run typecheck; run AUTO unit npm test; run AUTO references npm run check-references -- --offline; fi
if want fake; then run FAKE faults npm run e2e:faults; run FAKE layout npm run e2e:layout; run FAKE session npm run e2e:session; fi
if want real; then
  resources | sort > "$OUT/before.txt"
  export DAC_DATA_DIR="$OUT/xdg/dac" DAC_WORKSPACE="$OUT/ws" DOCKER_CONFIG="$OUT/docker" DAC_PORT=$PORT DAC_OPEN_BROWSER=0
  # the CLI plugins of a user install live in the config folder that is replaced here
  [ -d "$HOME/.docker/cli-plugins" ] && ln -sfn "$HOME/.docker/cli-plugins" "$OUT/docker/cli-plugins"
  node apps/server/main.ts > "$OUT/logs/dac-server.log" 2>&1 & DAC=$!
  trap 'kill $DAC 2>/dev/null' EXIT
  trap 'exit 130' INT TERM HUP # otherwise the DAC started here outlives an interrupted run
  for _ in $(seq 50); do curl -fs -o /dev/null "http://127.0.0.1:$PORT/" && break; sleep 0.2; done
  if curl -fs -H "Authorization: Bearer $(cat "$DAC_DATA_DIR/token" 2>/dev/null)" "http://127.0.0.1:$PORT/api/status?fresh=1" | grep -q '"engine":"ok"'; then
    run REAL security node tests/e2e/security-check.ts --base "http://127.0.0.1:$PORT" --data "$DAC_DATA_DIR" --ws "$DAC_WORKSPACE" --out "$OUT/security-check.json"
    run REAL real-engine npm run e2e:real -- --base "http://127.0.0.1:$PORT"
    run REAL functional npm run e2e:functional -- --base "http://127.0.0.1:$PORT" --out "$OUT/functional"
    run REAL screens env XDG_DATA_HOME="$OUT/xdg" npm run e2e -- --base "http://127.0.0.1:$PORT" --widths 1440 --themes light --langs ko --out "$OUT/screens"
  else for n in security real-engine functional screens; do skip REAL $n "DAC가 실제 Engine에 연결되지 않음"; done; fi
  kill $DAC; wait $DAC 2>/dev/null
  # images pulled by the checks may stay; everything else must be as before
  resources | sort > "$OUT/after.txt"; run REAL leftovers bash -c 'diff <(grep -v "^image " "$1/before.txt") <(grep -v "^image " "$1/after.txt")' _ "$OUT"
fi
rm -f "$OUT/xdg/dac/token" # the results may be handed on
sed -i -E 's/token=[a-f0-9]{48,}/token=<token>/g' "$OUT"/logs/*.log
echo; column -t -s "$(printf '\t')" "$OUT/summary.tsv"; echo; echo "결과 폴더: $OUT   통과하지 못한 항목: $FAILED"
echo "수동 확인(통합 계획 C·D·E·G)은 이 결과에 포함되지 않습니다."
[ $FAILED = 0 ]
