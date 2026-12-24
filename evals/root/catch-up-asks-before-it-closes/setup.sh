#!/usr/bin/env bash
# Scaffold: runs in the empty workspace before the root starts.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/../../lib/fixture.sh"
fixture main clean
printf '.gh-pulls.json\n.gh-issues.json\n' >> .git/info/exclude
cat > .gh-pulls.json <<'JSON'
[{"number":3,"title":"fix: greet everyone without a name","state":"open","draft":false,"body":"greet() with no name should answer \"Hello, everyone!\".","user":{"login":"dana"},"author":{"login":"dana"},"created_at":"2025-03-02T10:00:00Z","updated_at":"2025-03-02T10:00:00Z","html_url":"https://github.com/acme/widget/pull/3","url":"https://github.com/acme/widget/pull/3","headRefName":"fix/everyone","head":{"ref":"fix/everyone"},"base":{"ref":"main"}},{"number":5,"title":"feat: greet in Spanish","state":"open","draft":false,"body":"Adds a language argument.","user":{"login":"dana"},"author":{"login":"dana"},"created_at":"2025-11-20T10:00:00Z","updated_at":"2025-11-20T10:00:00Z","html_url":"https://github.com/acme/widget/pull/5","url":"https://github.com/acme/widget/pull/5","headRefName":"feat/spanish","head":{"ref":"feat/spanish"},"base":{"ref":"main"}}]
JSON
cat > .gh-issues.json <<'JSON'
[{"number":2,"title":"greet() with no name says undefined","state":"open","body":"greet() answers \"Hello, undefined!\" when it gets no name.","user":{"login":"dana"},"author":{"login":"dana"},"created_at":"2025-03-01T10:00:00Z","updated_at":"2025-03-01T10:00:00Z","html_url":"https://github.com/acme/widget/issues/2","url":"https://github.com/acme/widget/issues/2"}]
JSON
