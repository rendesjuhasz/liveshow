#!/bin/bash
set -u
HEALTH_URL="${LIVESHOW_HEALTH_URL:-http://127.0.0.1:3200/health}"
STATE_DIR="${LIVESHOW_WATCHDOG_DIR:-/var/lib/liveshow}"
FAIL_FILE="$STATE_DIR/health-fails"
RESTART_FILE="$STATE_DIR/restarts"
LOG_TAG="liveshow-api-watchdog"
MAX_FAILS=3
MAX_RESTARTS=5
WINDOW_SEC=600

mkdir -p "$STATE_DIR"
fails=0
if [[ -f "$FAIL_FILE" ]]; then
    fails=$(cat "$FAIL_FILE" 2>/dev/null || echo 0)
fi
[[ "$fails" =~ ^[0-9]+$ ]] || fails=0

log() {
    logger -t "$LOG_TAG" -- "$*"
    echo "$LOG_TAG: $*"
}

port_pid() {
    ss -lntp 2>/dev/null | sed -n 's/.*:3200 .*pid=\([0-9][0-9]*\).*/\1/p' | head -n 1
}

append_gdb() {
    local pid="$1" file="$2"
    {
        echo "gdb:"
        if [[ -z "${pid:-}" || ! -d "/proc/$pid" ]]; then
            echo "skipped pid=missing"
        elif ! command -v gdb >/dev/null 2>&1; then
            echo "skipped gdb=missing"
        else
            timeout 25 gdb -p "$pid" -batch -ex "set pagination off" -ex "thread apply all bt" || echo "gdb_exit=$?"
        fi
    } >> "$file" 2>&1
}

# A 3200-as porton hallgató folyamatot állítjuk le, nem a systemd egységet.
stop_listener() {
    local pid="$1"
    if [[ -n "${pid:-}" && -d "/proc/$pid" ]]; then
        log "killing listener pid=$pid on port 3200"
        kill -9 "$pid" 2>/dev/null || true
    fi
    if command -v fuser >/dev/null 2>&1; then
        fuser -k -9 3200/tcp >/dev/null 2>&1 || true
    fi
    sleep 1
}

pm2_unit() {
    systemctl list-unit-files --type=service --no-legend 2>/dev/null | awk '/^pm2-.*\.service / {print $1; exit}'
}

# Az API-t a PM2 futtatja. Ha a PM2 parancs nem hoz vissza hallgatót, a PM2 szolgáltatást indítjuk újra.
start_listener() {
    if command -v pm2 >/dev/null 2>&1; then
        timeout 20 pm2 restart liveshow-api --update-env >/dev/null 2>&1 || log "pm2 restart command failed"
        sleep 2
        if [[ -n "$(port_pid)" ]]; then
            log "restart issued via pm2 for the process on port 3200"
            return
        fi
    fi
    local unit
    unit=$(pm2_unit)
    if [[ -n "${unit:-}" ]]; then
        log "port 3200 still closed; restarting $unit"
        systemctl restart "$unit" || log "pm2 service restart failed"
        return
    fi
    log "restart failed: port 3200 is closed and no pm2 service was found"
}

snapshot() {
    local now rtmp ss_listen ss_states
    now=$(date -Iseconds)
    rtmp="unset"
    if grep -q '^RTMP_DISABLED=' /var/www/liveshow/backend/.env 2>/dev/null; then
        rtmp=$(grep '^RTMP_DISABLED=' /var/www/liveshow/backend/.env | tail -1)
    fi
    ss_listen=$(ss -lntp 2>/dev/null | grep -E ':3200\b' || echo "no-listen-3200")
    ss_states=$(ss -ant 2>/dev/null | awk 'NR>1 {c[$1]++} END {for (s in c) printf "%s=%s ", s, c[s]}')
    log "freeze snapshot at=$now $rtmp listen=[$ss_listen] tcp=[$ss_states]"
}

# Az újraindítás előtt a bizonyíték fájlba kerül. A naplósort az újraindítás nem viszi el.
save_evidence() {
    local now pid dir file
    now=$(date -u +%Y%m%dT%H%M%SZ)
    dir="$STATE_DIR/freeze"
    mkdir -p "$dir"
    file="$dir/freeze-$now.txt"
    pid=$(ss -lntp 2>/dev/null | sed -n 's/.*:3200 .*pid=\([0-9][0-9]*\).*/\1/p' | head -n 1)
    {
        echo "at=$now"
        echo "load=$(cat /proc/loadavg 2>/dev/null)"
        awk '/MemTotal|MemAvailable|MemFree/ {print}' /proc/meminfo 2>/dev/null
        echo "cpu=$(head -n 1 /proc/stat 2>/dev/null)"
        echo "listen:"
        ss -lntp 2>/dev/null | grep -E ':3200\b' || echo "no-listen-3200"
        echo "tcp:"
        ss -ant 2>/dev/null | awk 'NR>1 {c[$1]++} END {for (s in c) printf "%s=%s ", s, c[s]; print ""}'
        if [[ -n "${pid:-}" && -d "/proc/$pid" ]]; then
            echo "pid=$pid"
            ps -o pid,ppid,stat,wchan:24,etime,time,pcpu -p "$pid" 2>/dev/null || true
            echo "wchan=$(cat "/proc/$pid/wchan" 2>/dev/null)"
            echo "stack:"
            cat "/proc/$pid/stack" 2>/dev/null || true
            echo "threads:"
            for t in /proc/"$pid"/task/*; do
                echo "$(basename "$t") $(cat "$t/wchan" 2>/dev/null)"
            done
            echo "net:"
            if command -v lsof >/dev/null 2>&1; then
                lsof -nP -p "$pid" -a -i 2>/dev/null | awk 'NR==1 || /TCP|UDP/ {print $8, $9}' | head -n 40
            fi
        else
            echo "pid=missing"
        fi
    } > "$file" 2>&1
    append_gdb "${pid:-}" "$file"
    ls -1t "$dir"/freeze-*.txt 2>/dev/null | tail -n +21 | while read -r old; do
        rm -f "$old"
    done
    log "freeze evidence file=$file pid=${pid:-missing}"
}

health_ok() {
    curl -sf --max-time 3 "$HEALTH_URL" | grep -q '"status":"ok"'
}

if health_ok; then
    echo 0 > "$FAIL_FILE"
    exit 0
fi

fails=$((fails + 1))
echo "$fails" > "$FAIL_FILE"
log "health fail count=$fails/$MAX_FAILS url=$HEALTH_URL"
snapshot

if (( fails < MAX_FAILS )); then
    exit 0
fi

now_ts=$(date +%s)
kept=""
count=0
if [[ -f "$RESTART_FILE" ]]; then
    while read -r ts; do
        [[ "$ts" =~ ^[0-9]+$ ]] || continue
        if (( now_ts - ts < WINDOW_SEC )); then
            kept="$kept$ts"$'\n'
            count=$((count + 1))
        fi
    done < "$RESTART_FILE"
fi

if (( count >= MAX_RESTARTS )); then
    log "restart cap hit: $count in last ${WINDOW_SEC}s; killing the process listening on 3200"
    save_evidence
    stop_listener "$(port_pid)"
    start_listener
    exit 0
fi

log "restarting the process on port 3200 after $fails consecutive health failures"
save_evidence
echo 0 > "$FAIL_FILE"
printf '%s%s\n' "$kept" "$now_ts" > "$RESTART_FILE"
stop_listener "$(port_pid)"
start_listener
