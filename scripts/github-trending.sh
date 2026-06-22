#!/usr/bin/env bash
# Daily GitHub trending tracker.
# Fetches top repos created in the last 7 and 30 days, tags AI/dev-tool repos,
# and writes a dated markdown report. Designed for `bash + curl + jq` only.
#
# Schedule via cron:   0 8 * * * /full/path/to/github-trending.sh
# Manual run:          /full/path/to/github-trending.sh

set -u
set -o pipefail

# --- Configuration ---------------------------------------------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUTPUT_DIR="${GITHUB_TRENDING_DIR:-$HOME/github-trending}"
LOG_FILE="${SCRIPT_DIR}/github-trending.log"
API_BASE="https://api.github.com/search/repositories"
USER_AGENT="github-trending-daily/1.0"
SLEEP_BETWEEN=2

AI_KEYWORDS='ai|llm|gpt|claude|agent|machine-learning|deep-learning|generative|copilot|assistant|automation|dev-tool|developer-tool|cli|mcp'

mkdir -p "$OUTPUT_DIR"

log() {
  printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >>"$LOG_FILE"
}

die() {
  log "ERROR: $*"
  echo "ERROR: $*" >&2
  exit 1
}

command -v curl >/dev/null 2>&1 || die "curl not found in PATH"
command -v jq   >/dev/null 2>&1 || die "jq not found in PATH"

# --- Date helpers (GNU + BSD date compatible) ------------------------------
days_ago() {
  local n="$1"
  if date -v-1d >/dev/null 2>&1; then
    date -u -v-"${n}"d +%Y-%m-%d
  else
    date -u -d "${n} days ago" +%Y-%m-%d
  fi
}

TODAY="$(date +%Y-%m-%d)"
DOW="$(date +%A)"
SINCE_7="$(days_ago 7)"
SINCE_30="$(days_ago 30)"
OUT_FILE="${OUTPUT_DIR}/${TODAY}-trending.md"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

# --- API call --------------------------------------------------------------
fetch() {
  local since="$1" per_page="$2" out="$3"
  local query="created:>${since}"
  local url="${API_BASE}?q=$(printf '%s' "$query" | jq -sRr @uri)&sort=stars&order=desc&per_page=${per_page}"

  local auth=()
  if [[ -n "${GITHUB_TOKEN:-}" ]]; then
    auth=(-H "Authorization: Bearer ${GITHUB_TOKEN}")
  fi

  local http
  http="$(curl -sS -w '%{http_code}' -o "$out" \
    -H "Accept: application/vnd.github+json" \
    -H "X-GitHub-Api-Version: 2022-11-28" \
    -H "User-Agent: ${USER_AGENT}" \
    "${auth[@]}" \
    "$url")" || die "curl failed for $url"

  if [[ "$http" != "200" ]]; then
    log "Response body: $(head -c 500 "$out")"
    die "GitHub API returned HTTP ${http} for since=${since}"
  fi
}

# --- Formatting ------------------------------------------------------------
format_repos() {
  local input="$1"
  jq -r --arg ai "$AI_KEYWORDS" '
    .items
    | to_entries
    | map(
        .key as $i | .value as $r |
        ($r.description // "") as $desc |
        ($r.full_name // "") as $name |
        (($r.topics // []) | join(" ")) as $topics |
        (($desc + " " + $name + " " + $topics) | ascii_downcase) as $hay |
        ($hay | test("\\b(" + $ai + ")\\b"; "i")) as $is_ai |
        {
          rank: ($i + 1),
          name: $name,
          url: $r.html_url,
          stars: ($r.stargazers_count // 0),
          language: ($r.language // "—"),
          created: (($r.created_at // "") | split("T")[0]),
          topics: (($r.topics // [])[:5]),
          description: (if ($desc | length) > 0 then $desc else "_No description_" end),
          is_ai: $is_ai
        }
      )
    | .[]
    | "\(.rank). [\(.name)](\(.url)) \(if .is_ai then "**[AI/DEV]**" else "" end)\n" +
      "   - Stars: \(.stars) | Lang: \(.language) | Created: \(.created)\n" +
      (if (.topics | length) > 0 then "   - Topics: \(.topics | join(", "))\n" else "" end) +
      "   - \(.description)\n"
  ' "$input" \
  | awk '{
      # Comma-format the stars number on the "Stars:" line.
      if (match($0, /Stars: [0-9]+/)) {
        n = substr($0, RSTART+7, RLENGTH-7)+0
        s = ""; cnt = 0
        while (n > 0) {
          d = n % 10; n = int(n/10); s = d s; cnt++
          if (cnt % 3 == 0 && n > 0) s = "," s
        }
        if (s == "") s = "0"
        sub(/Stars: [0-9]+/, "Stars: " s)
      }
      print
    }'
}

content_radar() {
  local input="$1"
  jq -r --arg ai "$AI_KEYWORDS" '
    .items as $items |
    ($items
      | map(
          (.description // "") as $desc |
          (.full_name // "") as $name |
          ((.topics // []) | join(" ")) as $topics |
          (($desc + " " + $name + " " + $topics) | ascii_downcase) as $hay |
          ($hay | test("\\b(" + $ai + ")\\b"; "i"))
        )
      | map(select(.))
      | length) as $count |
    ($items
      | map(
          (.description // "") as $desc |
          (.full_name // "") as $name |
          ((.topics // []) | join(" ")) as $topics |
          (($desc + " " + $name + " " + $topics) | ascii_downcase) as $hay |
          select($hay | test("\\b(" + $ai + ")\\b"; "i"))
        )
      | first) as $top |
    "AI/DEV-relevant repos: **\($count) of 10**\n\n" +
    (if $top then
      "**Top AI pick:** [\($top.full_name)](\($top.html_url)) — \($top.stargazers_count) stars\n\n> \($top.description // "_No description_")"
     else
      "_No AI/DEV-tagged repos in this weeks top 10._"
     end)
  ' "$input"
}

# --- Run -------------------------------------------------------------------
log "Run started for ${TODAY}"

WEEK_JSON="${TMP_DIR}/week.json"
MONTH_JSON="${TMP_DIR}/month.json"

fetch "$SINCE_7"  10 "$WEEK_JSON"
sleep "$SLEEP_BETWEEN"
fetch "$SINCE_30" 5  "$MONTH_JSON"

WEEK_BODY="$(format_repos "$WEEK_JSON")"   || die "failed to format week"
MONTH_BODY="$(format_repos "$MONTH_JSON")" || die "failed to format month"
RADAR_BODY="$(content_radar "$WEEK_JSON")" || die "failed to compute radar"

{
  echo "# GitHub Trending - ${TODAY} (${DOW})"
  echo
  echo "_Window: created since ${SINCE_7} (weekly) / ${SINCE_30} (monthly). Generated $(date '+%H:%M %Z')._"
  echo
  echo "## Top 10 Trending This Week"
  echo
  echo "${WEEK_BODY}"
  echo "## Top 5 Trending This Month"
  echo
  echo "${MONTH_BODY}"
  echo "## Content Radar"
  echo
  echo "${RADAR_BODY}"
} >"$OUT_FILE"

log "Wrote ${OUT_FILE}"
echo "$OUT_FILE"
