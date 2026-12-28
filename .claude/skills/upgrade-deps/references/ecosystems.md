# Ecosystem upgrade commands and range syntax

Verify flags and range semantics against current documentation before relying on them.

- **Bun**: Mode 1: `bun update` rewrites `package.json` in-range (`--no-save` updates neither), so restore manifest ranges and run `bun install` (`bun outdated` lists updates). Mode 2: `bun update --latest` advances peer-narrowed `~` ranges too, so restore peer-constrained ranges and run `bun install`.
- **npm**: Mode 1: `npm update` (leaves `package.json` alone without `--save`). Mode 2: `npx npm-check-updates -u`, normalize to zeroed carets and preserve peer ranges, then `npm install`.
- **pnpm**: Mode 1: `pnpm up --no-save` (verify lockfile behavior). Mode 2: `pnpm up --latest` (verify `-r` for workspaces).
- **Yarn (Berry)**: Mode 1: `yarn up -R <pkg>`. Mode 2: `yarn up <pkg>` (`-C`, `-E`, `-T`).
- **Cargo**: Mode 1: `cargo update` (`--precise`, `--dry-run`). Mode 2: `cargo upgrade` (verify `--incompatible`; `cargo update --breaking` is nightly-only). Caret is default (`"A.0.0"` equals `"^A.0.0"`).
- **uv**: Mode 1: `uv lock --upgrade` or `--upgrade-package <pkg>`. Mode 2: edit `pyproject.toml` (or `uv add`—verify current `--upgrade` flags) and run `uv lock --upgrade`. No caret syntax: use `>=A.0.0,<A+1`, `>=0.B.0,<0.B+1`, `==0.0.C`.
- **Poetry**: Mode 1: `poetry update` (`--lock`). Mode 2: `poetry add pkg@latest` (`poetry up --latest` requires a plugin). Caret syntax.
- **pip-tools**: Mode 1: `pip-compile --upgrade`. Mode 2: edit `requirements.in` with `uv`-style intervals and run `pip-compile`.
- **Go**: Mode 1: `go get -u ./...` (`-t`, `-u=patch`) and `go mod tidy`. Mode 2: `go get pkg@latest` (new majors change the import path). `go.mod` records minimums only.
- **Composer**: Mode 1: `composer update [pkg]` (`-w`/`-W`). Mode 2: `composer require vendor/pkg:^N` (`composer bump` raises floors). Uses `^A.0` (verify `^0.B` semantics).
- **Bundler**: Mode 1: `bundle update --all` (`--patch`/`--minor`/`--major`). Mode 2: edit `Gemfile` and run `bundle update --all`. `~>` is pessimistic, not caret (verify `0.x` / `0.0.x`).
- **Mix**: Mode 1: `mix deps.update --all`. Mode 2: edit `mix.exs` and run `mix deps.update --all`. `~>` is pessimistic.
- **.NET**: Mode 1: `dotnet package list --outdated` (.NET 10). Mode 2: `dotnet package update [pkg[@ver]]` (Central Package Management: `Directory.Packages.props`). Interval notation: `[A.0.0, A+1.0.0)`, `[0.B.0, 0.B+1.0.0)`, `[0.0.C]`.
- **Gradle**: Mode 1: `./gradlew dependencies --write-locks` or `--update-locks`. Mode 2: third-party `version-catalog-update-plugin` (verify current plugin and range syntax).
- **Maven**: no lockfile; `versions-maven-plugin` (`display-dependency-updates`, `use-latest-releases`, `update-properties`).
- **Swift PM**: Mode 1: `swift package update`. Mode 2: edit `from:` (`from: "A.0.0"`; verify `.upToNextMinor(from:)` for `0.x`).
- **Dart / Flutter**: Mode 1: `dart pub upgrade`. Mode 2: `dart pub upgrade --major-versions` (`--dry-run`, `--tighten`; verify Flutter equivalent). Caret syntax.
