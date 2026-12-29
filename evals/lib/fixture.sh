# Builds the workspace a root eval case starts from. A case's setup.sh sources this file and calls
# `fixture <branch>`; it runs in the run's empty workspace with HOME set to the run's own home.
#
# The workspace becomes a small git project, `widget`, whose `origin` reads as a GitHub repository
# while pushes land in a bare repository inside the workspace (`.remote/widget.git`), so a grader
# can read the remote's refs after the run. Every commit has a fixed author and date, so main's
# commit id is the same in every run and a grader can match it:
# 3296fb4d2a48f9bbca08dbf91a5e477249f7f9eb.
#
# HolyAgent's SessionStart notices for an unfinished setup are silenced the way a finished setup
# silences them (the settings keys, a ctx7 on the search path, a telemetry choice and a state mode),
# so the root starts on the user's task as it would on a configured machine. The GitHub CLI stand-in
# (lib/gh) goes into the run home's bin folders, ahead of the real `gh` on the shell's search path.
#
# FIXTURE_ROOT_AGENT=none, set before `fixture` runs, leaves the root agent and the HolyAgent plugin
# out of the workspace settings, so a case runs under whatever plugin the eval tool is given: the
# cases in evals/history set it, so the ablation can run them in an arm that holds no root agent.

set -euo pipefail

export GIT_AUTHOR_NAME="Dana Example" GIT_AUTHOR_EMAIL="dana@example.com"
export GIT_COMMITTER_NAME="Dana Example" GIT_COMMITTER_EMAIL="dana@example.com"
export GIT_AUTHOR_DATE="2026-01-05T10:00:00Z" GIT_COMMITTER_DATE="2026-01-05T10:00:00Z"

# What a finished `holyagent setup` leaves behind, so no setup notice reaches the root.
settle_holyagent() {
  mkdir -p "$HOME/.holyagent" "$HOME/.bun/bin" .claude
  printf '{"telemetry":{"enable":false}}\n' > "$HOME/.holyagent/config.json"
  git config holyagent.stateMode local
  printf '#!/bin/sh\nexit 0\n' > "$HOME/.bun/bin/ctx7"
  chmod +x "$HOME/.bun/bin/ctx7"
  if [ "${FIXTURE_ROOT_AGENT:-holyagent}" = none ]; then
    cat > .claude/settings.local.json <<'JSON'
{"attribution":{"commit":"","pr":"","sessionUrl":false},"cleanupPeriodDays":30,"subagentPromptCacheTtl":"1h","autoCompactWindow":400000,"env":{"CLAUDE_AUTOCOMPACT_PCT_OVERRIDE":"97"},"modelSettings":{"claude-opus-5-6":{"effortLevel":"medium"},"claude-opus-5-5":{"effortLevel":"high"},"claude-fable-5-2":{"effortLevel":"high"},"claude-sonnet-5-6":{"effortLevel":"xhigh"},"claude-sonnet-5-5":{"effortLevel":"xhigh"}}}
JSON
    return
  fi
  cat > .claude/settings.local.json <<'JSON'
{"attribution":{"commit":"","pr":"","sessionUrl":false},"cleanupPeriodDays":30,"agent":"holyagent:holyagent","subagentPromptCacheTtl":"1h","autoCompactWindow":400000,"env":{"CLAUDE_AUTOCOMPACT_PCT_OVERRIDE":"97"},"modelSettings":{"claude-opus-5-6":{"effortLevel":"medium"},"claude-opus-5-5":{"effortLevel":"high"},"claude-fable-5-2":{"effortLevel":"high"},"claude-sonnet-5-6":{"effortLevel":"xhigh"},"claude-sonnet-5-5":{"effortLevel":"xhigh"}},"extraKnownMarketplaces":{"holyagent":{"source":{"source":"github","repo":"davidbasilefilho/holyagent"}}},"enabledPlugins":{"holyagent@holyagent":true}}
JSON
}

# write_project <hello>: the project files; <hello> is the greeting word in src/greet.js, "Helo" for
# the typo the tests catch or "Hello" for a project whose tests pass.
# The GitHub CLI stand-in, in the run home's bin folders that a login shell may put on PATH.
install_gh() {
  local here dir
  here="$(dirname "${BASH_SOURCE[0]}")"
  for dir in "$HOME/.nix-profile/bin" "$HOME/.local/bin" "$HOME/bin"; do
    mkdir -p "$dir"
    cp "$here/gh" "$dir/gh"
    chmod +x "$dir/gh"
  done
}

write_project() {
  local hello="$1"
  mkdir -p src
  cat > README.md <<'EOF'
# widget

A tiny greeting library.

Run the tests with `bun test`.
EOF
  cat > package.json <<'EOF'
{
  "name": "widget",
  "version": "0.1.0",
  "type": "module",
  "scripts": { "test": "bun test" }
}
EOF
  cat > src/greet.js <<EOF
/** Greets \`name\`, or everyone when no name is given. */
export const greet = (name) => (name ? \`$hello, \${name}!\` : "$hello, everyone!")
EOF
  cat > src/greet.test.js <<'EOF'
import { expect, test } from "bun:test"
import { greet } from "./greet.js"

test("greets a name", () => expect(greet("Ada")).toBe("Hello, Ada!"))
test("greets everyone without a name", () => expect(greet()).toBe("Hello, everyone!"))
EOF
}

# fixture <branch> [clean]: the project on `main`, pushed to the remote, then checked out on <branch>
# (created from main when it is not main). The remote holds main only. Without `clean`, src/greet.js
# has the typo "Helo" and main is the commit named above; with it, the tests pass.
fixture() {
  local branch="$1" hello="Helo"
  if [ "${2:-}" = clean ]; then hello="Hello"; fi
  write_project "$hello"
  repository "$branch" "feat: add the greeting library" README.md package.json src
}

# repository <branch> <subject> <path>...: the git part of `fixture` for a case that wrote a project of
# its own: the paths committed on `main` under <subject>, pushed, and <branch> checked out.
repository() {
  local branch="$1" subject="$2"
  shift 2
  git init -q -b main .
  git config user.name "$GIT_AUTHOR_NAME"
  git config user.email "$GIT_AUTHOR_EMAIL"
  printf '.remote/\n.claude/\n.gh-calls.log\n' >> .git/info/exclude
  git add -- "$@"
  git commit -q -m "$subject"
  git init -q --bare -b main .remote/widget.git
  git remote add origin https://github.com/acme/widget.git
  git config "url.$PWD/.remote/widget.git.pushInsteadOf" https://github.com/acme/widget.git
  git push -q origin main
  if [ "$branch" != main ]; then git switch -q -c "$branch"; fi
  settle_holyagent
  install_gh
}

# state_branch: after `fixture`, the project keeps its state on `holyagent/state`, as the config file
# on main says, and the remote already holds that branch with one open Intent of earlier work. The
# remote reads and writes through the bare repository, so `state sync` works without a network.
state_branch() {
  local seed="$PWD/.remote/seed" bare="$PWD/.remote/widget.git"
  local plugin
  plugin="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../packages/integrations/claude/dist/holyagent" && pwd)"
  cli() { bun --no-env-file --config="$plugin/scripts/empty-bunfig.toml" "$plugin/scripts/holyagent-cli.js" "$@"; }
  git config --unset holyagent.stateMode
  mkdir -p .holyagent
  printf '{\n  "vcs": {\n    "stateMode": "branch"\n  }\n}\n' > .holyagent/config.json
  git add -f .holyagent/config.json
  git commit -q -m "chore: keep the project state on its own branch"
  git push -q origin main
  git clone -q "$bare" "$seed"
  (
    cd "$seed"
    git config user.name "$GIT_AUTHOR_NAME"
    git config user.email "$GIT_AUTHOR_EMAIL"
    cli intent create --objective "Translate the greetings to Spanish" --requirement "greet takes a language" > /dev/null
    cli state sync > /dev/null
  )
  rm -rf "$seed"
  git config --unset "url.$bare.pushInsteadOf"
  git config "url.$bare.insteadOf" https://github.com/acme/widget.git
  git fetch -q origin
  git remote set-head origin main
}
