# Unblocking the work

When progress stalls, and before building the check that will judge the trials, ask what blocks the work and what tool, access, data or environment is missing to verify it: a runner, a credential, a fixture, a service, a log. Supply it when it is within the authorized scope, such as installing from the lockfile, starting the service or writing the fixture. Otherwise report it as the blocker, with what it would unlock, and mark the result Unknown instead of settling for a weaker check without saying so.
