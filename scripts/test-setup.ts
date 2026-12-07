// Preloaded by `bun test` (see bunfig.toml). The writer budget is derived from the machine's load
// at dispatch time, so a busy machine would refuse the second writer a test dispatches; the tests
// that check the budget set the variable themselves, and production never reads this file.
process.env.HOLYAGENT_WRITER_BUDGET ??= "64"
