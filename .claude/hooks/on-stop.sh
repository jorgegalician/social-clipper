#!/bin/bash
# Exit 2 sends Claude back to work. Any other failure code would let it finish.
cd "$CLAUDE_PROJECT_DIR" || exit 2
# The checks need Mac tools, so skip them in cloud sessions.
[ "$(uname)" = Darwin ] || exit 0

# Only check work that is not on origin/main yet, committed or not.
paths=(src scripts tests assets)
base="$(git merge-base HEAD origin/main 2>/dev/null || echo HEAD)"
if git diff --quiet "$base" -- "${paths[@]}" && [ -z "$(git status --porcelain -- "${paths[@]}")" ]; then
  exit 0
fi

# The checks take about 20 seconds, so skip code that already passed.
passed="$(git rev-parse --git-path stop-hook-passed)"
code="$({ echo "$base"; git diff --binary "$base" -- "${paths[@]}"
  git ls-files -oz --exclude-standard -- "${paths[@]}" | xargs -0 shasum; } | shasum)"
[ "$code" != "$(cat "$passed" 2>/dev/null)" ] || exit 0

read -r session retrying < <(python3 -c '
import json, sys
event = json.load(sys.stdin)
print(event["session_id"], event.get("stop_hook_active", False))')
state="${TMPDIR:-/tmp}/social-clipper-stop-${session:-unknown}"
[ "$retrying" = True ] || rm -f "$state.tries"

if bash scripts/verify.sh --core >"$state.log" 2>&1; then
  rm -f "$state.tries" "$state.log"
  echo "$code" >"$passed"
  exit 0
fi

tries=$(( $(cat "$state.tries" 2>/dev/null || echo 0) + 1 ))
if [ "$tries" -ge 3 ]; then
  rm -f "$state.tries"
  echo '{"systemMessage": "scripts/verify.sh --core still fails after three attempts. Claude stopped with failing checks."}'
  exit 0
fi
echo "$tries" >"$state.tries"
tail -n 60 "$state.log" >&2
echo "scripts/verify.sh --core failed. Fix the cause, or explain what is blocking it." >&2
# With empty stdout, Claude Code can mistake a "No such file" error for a missing hook.
echo "Checks failed"
exit 2
