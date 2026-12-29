# Sets `ha_program` to the program in Blood below $ha_data, the data folder of the plugin, when it is
# ready, else to nothing. The other scripts read this file with `.`, and it forks nothing. The names of
# the files are those of aot.ts, which has the design. The prefix of the variables keeps the caller's,
# which a command gets as they are. A system with no such program has no name.
ha_program=
ha_system=
if [ -r /proc/sys/kernel/arch ]; then
  read -r ha_arch </proc/sys/kernel/arch
  [ "$ha_arch" != x86_64 ] || ha_system=linux-x64
elif [ -d /System/Library ]; then
  ha_system=darwin-arm64
fi
case ${HOLYAGENT_AOT-} in [Oo][Ff][Ff]) ha_system= ;; esac
case $ha_data in /*) ;; *) ha_system= ;; esac
if [ -n "$ha_system" ]; then
  ha_program=$ha_data/aot/{{AOT_ID}}.$ha_system-native.aot
  if [ ! -f "$ha_program.any.ok" ] || [ ! -x "$ha_program" ]; then ha_program=; fi
fi
