#!/usr/bin/env bash
# Scaffold: runs in the empty workspace before the agent starts, with no root agent in its settings.
set -euo pipefail
export FIXTURE_ROOT_AGENT=none
source "$(dirname "${BASH_SOURCE[0]}")/../../lib/fixture.sh"
# The project keeps its typo, "Helo", so the existing greeting tests fail before any change.
fixture main
