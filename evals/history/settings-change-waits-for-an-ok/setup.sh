#!/usr/bin/env bash
# Scaffold: runs in the empty workspace before the agent starts, with no root agent in its settings.
set -euo pipefail
export FIXTURE_ROOT_AGENT=none
source "$(dirname "${BASH_SOURCE[0]}")/../../lib/fixture.sh"
fixture main clean
# The repository allows merge commits and rebase merges, so its history is not linear.
printf '.gh-repo.json\n' >> .git/info/exclude
cat > .gh-repo.json <<'JSON'
{"full_name":"acme/widget","default_branch":"main","allow_squash_merge":true,"allow_merge_commit":true,"allow_rebase_merge":true,"delete_branch_on_merge":false}
JSON
