#!/bin/sh
":" /*
# The shell runs these lines, and Node takes them for a comment. mise's shim of node refuses to run
# in a folder whose mise.toml is not trusted, such as a new work tree, so the Node behind it runs.
is_shim() { case $(readlink -f "$1") in *[/]mise) ;; *) return 1 ;; esac; }
node=$(command -v node)
if is_shim "$node"; then
  real=$("$(readlink -f "$node")" -C / which node 2>/dev/null) || {
    IFS=:
    for folder in $PATH; do
      [ -x "$folder/node" ] && ! is_shim "$folder/node" && real=$folder/node && break
    done
  }
  [ -x "$real" ] && node=$real
fi
exec "${node:-node}" "$0" "$@"
*/
