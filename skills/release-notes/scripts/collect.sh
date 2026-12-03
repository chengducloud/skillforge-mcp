#!/usr/bin/env bash
# Collect merged commits between two refs, filtered to conventional prefixes.
#
#   ./collect.sh v1.2.0 v1.3.0            # tag to tag
#   ./collect.sh v1.2.0 HEAD --all        # include non-conventional commits
#
# Output: one line per commit — "<type>  <subject>  (#pr)"
set -euo pipefail

FROM="${1:-}"
TO="${2:-HEAD}"
MODE="${3:-}"

if [[ -z "$FROM" ]]; then
  echo "usage: $0 <from-ref> [to-ref] [--all]" >&2
  exit 2
fi

git rev-parse --git-dir >/dev/null 2>&1 || {
  echo "not a git repository" >&2
  exit 1
}

RANGE="${FROM}..${TO}"

# %s subject, %h short sha; skip merge commits unless they carry a PR number.
git log "$RANGE" --no-merges --pretty=format:'%s' |
  while IFS= read -r subject; do
    [[ -z "$subject" ]] && continue
    if [[ "$subject" =~ ^(feat|fix|perf|refactor|docs|build|ci|chore|test|security)(\(.+\))?!?:\  ]]; then
      type="${BASH_REMATCH[1]}"
      pr="$(sed -n 's/.*(#\([0-9]\{1,\}\)).*/\1/p' <<<"$subject")"
      clean="$(sed -E 's/^[a-z]+(\(.+\))?!?:\ //' <<<"$subject")"
      printf '%-9s %s%s\n' "$type" "$clean" "${pr:+  (#$pr)}"
    elif [[ "$MODE" == "--all" ]]; then
      printf '%-9s %s\n' "other" "$subject"
    fi
  done

echo "---" >&2
git log "$RANGE" --no-merges --oneline | wc -l | tr -d ' ' | xargs -I{} echo "{} commit(s) in $RANGE" >&2
