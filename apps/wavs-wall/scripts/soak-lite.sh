#!/bin/bash
# WAVS Wall soak, shell-only version: needs nothing but what every Mac has (bash, curl, awk, ps, pgrep).
# Use it when node.mjs cannot be run. It is simpler than scripts/soak.mjs: HTTP only, no OSC, and it works on the show
# that is OPEN (it needs at least 3 scenes in the service list and layers 1 and 2). It does not check that the wall
# really changed, only that every command answers with HTTP 200 and how fast.
#
#   bash soak-lite.sh [hours] [url] [process pattern]
#   bash soak-lite.sh 8 http://127.0.0.1:7300 "WAVS Wall"
#
# Log: ~/Documents/WAVS Wall/logs/soak-lite-<date>.csv   Exit code 0 = PASS, 1 = FAIL.
# PASS = no failed command, p95 under 50 ms, no process disappeared, RSS growth per process under 50 MB/hour
# between 30 minutes in and the end (only judged when the run is at least 60 minutes).
HOURS="${1:-8}"; URL="${2:-http://127.0.0.1:7300}"; PROC="${3:-WAVS Wall}"
INTERVAL="${SOAK_INTERVAL:-20}"; SAMPLE_SEC="${SOAK_SAMPLE_SEC:-300}"
DIR="$HOME/Documents/WAVS Wall/logs"; mkdir -p "$DIR"
LOG="$DIR/soak-lite-$(date +%Y-%m-%d).csv"
n=2; while [ -e "$LOG" ]; do LOG="$DIR/soak-lite-$(date +%Y-%m-%d)-$n.csv"; n=$((n+1)); done
echo "timestamp,type,command,latency_ms,http_status,proc,pid,rss_mb,cpu_pct" > "$LOG"
SELF=$$
START=$(date +%s); END=$((START + $(awk "BEGIN{print int($HOURS*3600)}")))
TMP=$(mktemp -d); LAT="$TMP/lat"; PROCS="$TMP/procs"; : > "$LAT"; : > "$PROCS"
errors=0; cmds=0

curl -s -m 5 -o /dev/null "$URL/api/info" || { echo "Cannot reach WAVS Wall at $URL. Is the app open?"; exit 2; }

sample() {
  local t=$(( $(date +%s) - START ))
  for pid in $(pgrep -f "$PROC" | grep -v "^$SELF$"); do
    line=$(ps -o rss=,%cpu=,command= -p "$pid" 2>/dev/null) || continue
    case "$line" in *soak-lite.sh*|*soak.mjs*) continue;; esac
    rss=$(echo "$line" | awk '{printf "%.1f", $1/1024}'); cpu=$(echo "$line" | awk '{print $2}')
    kind=main; case "$line" in *--type=gpu-process*) kind=gpu;; *--type=renderer*) kind=renderer;; *--type=utility*) kind=utility;; esac
    echo "$(date -u +%FT%TZ),proc,sample,,,${kind},${pid},${rss},${cpu}" >> "$LOG"
    echo "$t $kind $pid $rss" >> "$PROCS"
  done
}
run() { # run <path>
  local out code ms
  out=$(curl -s -m 10 -o /dev/null -w "%{http_code} %{time_total}" "$URL$1") || out="000 10"
  code=${out% *}; ms=$(awk "BEGIN{printf \"%.1f\", ${out#* }*1000}")
  cmds=$((cmds+1)); echo "$ms" >> "$LAT"
  [ "$code" = 200 ] || { errors=$((errors+1)); echo "  ! $1 -> HTTP $code"; }
  echo "$(date -u +%FT%TZ),cmd,GET $1,$ms,$code,,,," >> "$LOG"
}

echo "WAVS Wall soak (shell): $URL for $HOURS h, a command about every ${INTERVAL}s. Log: $LOG"
sample; echo "Processes: $(awk '{print $2"("$3")"}' "$PROCS" | tr '\n' ' ')"
[ -s "$PROCS" ] || echo "  NONE FOUND for pattern \"$PROC\": memory will not be measured"
next_sample=$SAMPLE_SEC
trap 'END=0' INT TERM
run /api/clear; run /api/scene/1
while [ "$(date +%s)" -lt "$END" ]; do
  sleep $(( INTERVAL / 2 + RANDOM % (INTERVAL + 1) ))
  r=$((RANDOM % 100))
  if   [ $r -lt 45 ]; then run /api/next
  elif [ $r -lt 50 ]; then run /api/prev
  elif [ $r -lt 58 ]; then run /api/scene/$((1 + RANDOM % 3))
  elif [ $r -lt 70 ]; then run /api/clear/$((1 + RANDOM % 2))
  elif [ $r -lt 74 ]; then run /api/clear
  elif [ $r -lt 80 ]; then run /api/blackout/on; sleep 3; run /api/blackout/off
  elif [ $r -lt 90 ]; then run /api/lyrics
  else run /api/master/$((40 + RANDOM % 61)); fi
  if [ $(( $(date +%s) - START )) -ge $next_sample ]; then sample; next_sample=$((next_sample + SAMPLE_SEC)); fi
done
run /api/blackout/off; run /api/master/100; sample
mins=$(( ($(date +%s) - START) / 60 ))

echo; echo "===== SOAK SUMMARY (shell) ====="
sort -n "$LAT" > "$TMP/sorted"; n=$(wc -l < "$TMP/sorted" | tr -d ' ')
p() { awk -v n="$n" -v q="$1" 'NR==int(n*q)+1 || (int(n*q)+1>n && NR==n){print; exit}' "$TMP/sorted"; }
p50=$(p 0.5); p95=$(p 0.95); max=$(tail -1 "$TMP/sorted")
echo "Ran $mins min. Commands: $cmds, failed: $errors. Latency p50 ${p50} ms, p95 ${p95} ms, max ${max} ms"
fail=""
[ "$errors" -gt 0 ] && fail="$fail; $errors failed commands"
awk -v p="$p95" 'BEGIN{exit !(p>50)}' && fail="$fail; p95 ${p95} ms > 50"
last_t=$(tail -1 "$PROCS" | awk '{print $1}')
for key in $(awk '{print $2":"$3}' "$PROCS" | sort -u); do
  kind=${key%%:*}; pid=${key##*:}
  first=$(awk -v k="$pid" '$3==k{print $4; exit}' "$PROCS"); last=$(awk -v k="$pid" '$3==k{v=$4}END{print v}' "$PROCS")
  lastseen=$(awk -v k="$pid" '$3==k{t=$1}END{print t}' "$PROCS")
  growth="n/a (run under 60 min)"
  if [ "$mins" -ge 60 ]; then
    growth=$(awk -v k="$pid" '$3==k && $1>=1800 {n++; t=$1/60; sx+=t; sy+=$4; sxx+=t*t; sxy+=t*$4} END{ if(n>=3 && (n*sxx-sx*sx)>0) printf "%.1f", 60*(n*sxy-sx*sy)/(n*sxx-sx*sx); else print "n/a"}' "$PROCS")
    case "$growth" in n/a*) ;; *) awk -v g="$growth" 'BEGIN{exit !(g>50)}' && fail="$fail; $kind pid $pid grows $growth MB/hour";; esac
  fi
  gone=""; [ "$lastseen" -lt "$last_t" ] && { gone=" GONE"; fail="$fail; $kind pid $pid disappeared"; }
  echo "  $kind pid $pid: start ${first} MB, end ${last} MB, growth ${growth} MB/hour${gone}"
done
[ -s "$PROCS" ] || fail="$fail; no process sampled"
echo "CSV: $LOG"
rm -rf "$TMP"
if [ -n "$fail" ]; then echo "RESULT: FAIL (${fail#; })"; exit 1; else echo "RESULT: PASS"; fi
