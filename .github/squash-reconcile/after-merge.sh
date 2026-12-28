# Finishes a merge of next into dev before the Reconcile workflow pushes it. Squash Reconcile runs it
# with bash in the merged files, as dev has it. It gets no token, and nothing is pushed when a
# command fails.

export MISE_TRUSTED_CONFIG_PATHS="$PWD"

# dev keeps its own version, and the generated files are built again with it.
version="$(git show "$RECONCILE_INTEGRATION_COMMIT:package.json" | jq -r .version)"
bun pm version "$version" --no-git-tag-version --allow-same-version
bun install --frozen-lockfile --ignore-scripts
mise run build
mise run check
