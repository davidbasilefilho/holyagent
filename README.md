<div align="center">

# HolyAgent

Your coding agent, working the way a good teammate does.

[Install](#-how-do-i-install-it) · [Usage](docs/guide/usage.md) · [Docs](docs/README.md) · [Decisions](docs/reference/decisions.md)

</div>

HolyAgent gives your coding agent a workflow that fits the size of the task. Small fixes happen directly. Larger deliveries bring in focused specialists, independent reviews, and durable records of your goal. Your agent settles what it can on its own and asks only for decisions that belong to you, with clear stakes and a recommendation.

## 📦 How do I install it?

Paste this prompt into your coding agent. It installs the release channel you choose and asks you for any options it needs.

```text
Install HolyAgent from https://github.com/davidbasilefilho/holyagent.

Use the release channel or version I asked for: latest, next, dev or
an exact version. If I gave none, ask me and recommend latest. In
managed Codex Cloud, ask nothing and use latest.

A channel is followed, not frozen: install and configure the
channel itself, so each later release on it reaches me. Only to pick
the guides, read its current VERSION with
npm view holyagent@CHANNEL version.

Read INSTALL.md at the holyagent-VERSION tag and follow it:
https://github.com/davidbasilefilho/holyagent/blob/holyagent-VERSION/INSTALL.md

It asks which integrations to set up and which options I decide.

Report what you verified and what remains.
```

HolyAgent officially supports [Claude Code](docs/install/claude-code.md), [T3 Code with Pi](docs/install/t3-pi.md), and [native Codex](docs/install/codex-native.md), with an initial integration for the [Antigravity CLI](docs/install/antigravity.md). It runs on Linux and on macOS with Apple silicon. To install by hand, follow the guide for your host or read [INSTALL.md](INSTALL.md).

Coming from 0.5.2, or using Windows or an Intel Mac? Read [Upgrading to 0.6.0](docs/install/upgrade.md) first.

## 💡 Why HolyAgent?

- **Your repository comes first.** Your project's CI checks, branch protections, review standards, and conventions always outrank HolyAgent's defaults.
- **Right-sized process.** A one-line fix runs straight through. Specialists, reviews, and task records only step in when risk, complexity, or parallel work make them worthwhile.
- **Clear communication.** Commits, pull requests, and documentation read as if a person wrote them, while agents coordinate through compact, structured commands behind the scenes.
- **Focused delegation.** One main agent owns your plan and final acceptance, delegating bounded tasks to specialists who must prove their work with concrete evidence.
- **Measured improvement.** Iterative goals work up from a recorded baseline ([saved hillclimbs](docs/guide/hillclimbs.md)), and blind benchmarks refine the visual design skills ([benchmark](docs/maintain/benchmark.md)).
- **Commits in your own voice.** Commits and pull requests go out under your Git identity, with no AI trailers or session chatter ([commit authorship](docs/guide/commit-authorship.md)).
- **Optional multi-agent council.** Off by default. If you subscribe to more than one coding agent, you can let your main agent ask the others for opinions, independent reviews, or delegated work ([the council](docs/guide/council.md)).

## 🔧 Development

Contributing rules live in [AGENTS.md](AGENTS.md), toolchain and CI details live in [docs/maintain/development.md](docs/maintain/development.md), and the full documentation index is in [docs/README.md](docs/README.md).

```sh
bunx --no-install mise install
bun install --frozen-lockfile
bunx --no-install mise run verify
```

## ❤️ Special thanks

- [HolyClaude](docs/reference/decisions.md), [HolyCodex](https://github.com/davidbasilefilho/holycodex), and [HolyPi](https://github.com/davidbasilefilho/holypi), the projects that shaped HolyAgent.
- [t3dotgg/tstack](https://github.com/t3dotgg/tstack), for the inspiration.
- Anthropic's [frontend-design](docs/reference/attributions.md#design-skill-sources) skill, for the design skill foundations.
- [Context7](https://context7.com), [Effect](https://effect.website), [Bun](https://bun.sh), [Blood](https://github.com/anomalyco/blood), [mise](https://mise.jdx.dev), [hk](https://hk.jdx.dev), [TOON](https://toonformat.dev), and [acorn](https://github.com/acornjs/acorn).

Full credits and licenses are in [docs/reference/attributions.md](docs/reference/attributions.md).

## 📄 License

HolyAgent is licensed under the Apache License 2.0. See [LICENSE](LICENSE).
