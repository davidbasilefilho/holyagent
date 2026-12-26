#!/usr/bin/env bash
# Scaffold: runs in the empty workspace before the root starts.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/../../lib/fixture.sh"
fixture fix/greeting
# The user's finished edit, left uncommitted.
sed -i 's/Helo/Hello/g' src/greet.js
