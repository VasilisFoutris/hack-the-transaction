#!/usr/bin/env bash
# Puts the current development commit live. The live demo site builds only from master on Netlify,
# and only the repository owner can update master (GitHub ruleset), so this runs on the owner's laptop:
# it fast-forwards master on GitHub to HEAD, then waits for Netlify's production deploy of that commit.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
SITE_ID=$(jq -r .siteId .netlify/state.json)
branch=$(git rev-parse --abbrev-ref HEAD)
[ "$branch" = development ] || { echo "release from development only, this is $branch" >&2; exit 1; }
sha=$(git rev-parse HEAD)
git fetch -q origin master
git merge-base --is-ancestor origin/master HEAD || { echo "master has commits that development lacks: merge them first" >&2; exit 1; }
git push -q origin HEAD:master
echo "master is now ${sha:0:7}, waiting for Netlify"
kicked=0
for i in $(seq 1 72); do
  state=$(netlify api listSiteDeploys --data "{\"site_id\":\"$SITE_ID\"}" 2>/dev/null | jq -r --arg s "$sha" '[.[] | select(.commit_ref == $s and .context == "production")][0].state // "none"')
  case "$state" in
    ready) echo "live: ${sha:0:7}"; exit 0 ;;
    error) echo "Netlify build of ${sha:0:7} failed: see the deploy log" >&2; exit 1 ;;
    none)
      # The GitHub push hook did not fire on 5 Dec. After a minute, ask Netlify to build master itself.
      if [ "$kicked" = 0 ] && [ "$i" -ge 12 ]; then
        netlify api createSiteBuild --data "{\"site_id\":\"$SITE_ID\"}" >/dev/null && kicked=1
        echo "no build after a minute, started one from master"
      fi ;;
  esac
  sleep 5
done
echo "no ready deploy of ${sha:0:7} after 6 minutes" >&2; exit 1
