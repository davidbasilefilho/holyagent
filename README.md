<div align="center">

# HolyAgent

Your coding agent, working the way a good teammate does.

[Install](#-how-do-i-install-it) · [Usage](docs/guide/usage.md) · [Decisions](docs/reference/decisions.md)

</div>

HolyAgent gives your coding agent a workflow that fits the work. A small fix is done directly, and a larger delivery gets specialists, reviews and records.

It settles what it can by itself and asks you only what is yours to decide, with the stakes and a recommendation.

## 📦 How do I install it?

Paste this into your agent. It installs the release you choose from this repository and asks for what it needs.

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

HolyAgent maintains official support for [Claude Code](docs/install/claude-code.md), [T3 Code with Pi](docs/install/t3-pi.md) and [native Codex](docs/install/codex-native.md), and has a first version for the [Antigravity CLI](docs/install/antigravity.md). To install by hand, follow the guide for your host, or read [INSTALL.md](INSTALL.md).

## 💡 Why HolyAgent?

- **It lands.** The work has to merge, so the repository's CI, branch protections, review bar and conventions come before HolyAgent's own defaults.

- **It adapts.** A one-line fix is done directly. Specialists, reviews and written records appear only when the complexity, the risk or independent work earns them.

- **Tools for agents, prose for people.** Agents get typed commands and compact output. You get history, code and docs that read as a person wrote them.

- **It delegates when it pays.** The main agent owns the plan and the final decision. Specialists take bounded pieces of work with acceptance criteria and return evidence.

- **It gets better every round.** Changes are measured against a baseline and climbed, and the ratings and notes you give refine the skills the next round starts from. When your ratings differ a lot from those of the model that scores the work, that model is re-evaluated before its scores count ([benchmark](docs/maintain/benchmark.md)).

- **Commits you own.** Commits and pull requests go out under your identity, and nothing in the author line or the text names an agent ([commit authorship](docs/guide/commit-authorship.md)).

### A council, if you want one

A council is optional and off until you turn it on in your global config (`council.enable` in `~/.holyagent/config.json`). Only integrations that are installed and logged in can join. How a member runs, and what each role may do, is in [docs/guide/council.md](docs/guide/council.md).

## 🔧 Development

The contributing rules are in [AGENTS.md](AGENTS.md). The layout, the tooling and versioning are in [docs/maintain/development.md](docs/maintain/development.md), and every other page is in the [docs index](docs/README.md).

```sh
bun install --frozen-lockfile
bunx --no-install mise install
bunx --no-install mise run verify
```

## ❤️ Special thanks

- [HolyClaude](docs/reference/decisions.md), [HolyCodex](https://github.com/davidbasilefilho/holycodex) and [HolyPi](https://github.com/davidbasilefilho/holypi), the projects that shaped HolyAgent.
- [t3dotgg/tstack](https://github.com/t3dotgg/tstack), for the inspiration.
- Anthropic's [frontend-design](docs/reference/attributions.md#design-skill-sources) skill, for the design skills.
- [Context7](https://context7.com), [Effect](https://effect.website), [Bun](https://bun.sh), [mise](https://mise.jdx.dev), [hk](https://hk.jdx.dev), [TOON](https://toonformat.dev) and [acorn](https://github.com/acornjs/acorn), the software it builds with.

The full list, with licenses, is in [docs/reference/attributions.md](docs/reference/attributions.md).

## 📄 License

HolyAgent is licensed under the Apache License 2.0. See [LICENSE](LICENSE).
