/**
 * The names of HolyAgent's tagged errors (the `_tag` of each `Data.TaggedError` and the `Defect`
 * that `describeFailure` gives a failure with no tag). A run record keeps the `_tag` of the error a
 * failed run ended with only when it is one of these, and the placeholder {@link UNLISTED_ERROR}
 * for any other, so a record never holds text that a failure, a library or a user supplied. A test
 * compares the list with the tagged errors declared in the packages, so a new error is added here.
 */
export const ERROR_NAMES = [
  "AdditionWithoutWhy",
  "AgentIdMissing",
  "AgentIdentity",
  "AgentMismatch",
  "AtomicWriteFailed",
  "BaselineAlreadyRecorded",
  "BrowserLaunchFailed",
  "BundleFailed",
  "CatalogUnavailable",
  "CloudAuthor",
  "CodexCloudExportFailure",
  "CodexCloudProfileFailure",
  "CommandFailed",
  "ConfigInvalid",
  "CorruptRecord",
  "CriteriaChangeNotMaterial",
  "CriterionLocked",
  "DeadlineExceeded",
  "DependencyNotAccepted",
  "DetachedHead",
  "DirectStartRefused",
  "DistributionError",
  "DuplicateRecord",
  "GitFailed",
  "GitHubFailed",
  "HillclimbPending",
  "HillclimbSkillRefused",
  "InstructionsError",
  "InsufficientAcceptance",
  "IntentClosed",
  "IntentHasOpenWork",
  "InvalidAssessment",
  "InvalidDraft",
  "InvalidPath",
  "InvalidPiRecord",
  "InvalidTransition",
  "LeaseIo",
  "ListingNotRecognised",
  "MachineFailed",
  "MarkerFailed",
  "MessageRefused",
  "MigrationFilesError",
  "MigrationJournalError",
  "MigrationRefused",
  "MigrationRunnerConflict",
  "MigrationUnverified",
  "MissingAsset",
  "MissingOwnership",
  "ModelsNotInCatalog",
  "NativeDenied",
  "NoActiveIntent",
  "NoGoalCriteria",
  "NoModelsListed",
  "NoReopenTarget",
  "NothingToCommit",
  "NothingToMigrate",
  "NullDeviceRefused",
  "OutputUnreadable",
  "OverBudget",
  "OverlappingSessions",
  "OwnershipConflict",
  "PatchContextError",
  "PatchFileError",
  "PatchPathError",
  "PatchSyntaxError",
  "PiRecordMissing",
  "ProtocolError",
  "ProviderInvalid",
  "ProviderNotReady",
  "RemoteMismatch",
  "ReviewerUnavailable",
  "ScheduleFailed",
  "SettingRefused",
  "SetupFailure",
  "SharedRemoteFailed",
  "ShellFailed",
  "ShipRequired",
  "SpecialistMismatch",
  "SpecialistNotRecorded",
  "StagedOutsideScope",
  "StaleRevision",
  "StartupStageError",
  "StateConfigReadOnly",
  "StateFolderMissing",
  "StateIo",
  "StateLocked",
  "StateModeRefused",
  "StateSyncRefused",
  "StdinMissing",
  "TelemetryFailed",
  "TelemetryRecordInvalid",
  "TuiUnavailable",
  "Unauthorized",
  "UnknownCriterion",
  "UnknownHillclimb",
  "UnknownRecord",
  "UnknownRole",
  "Usage",
  "UsageStatusUnavailable",
  "Defect",
] as const

/** A name of {@link ERROR_NAMES}. */
export type ErrorName = (typeof ERROR_NAMES)[number]

/** What a record holds for a failure whose tag is not in {@link ERROR_NAMES}. */
export const UNLISTED_ERROR = "Other"

const NAMES: ReadonlySet<string> = new Set(ERROR_NAMES)

/**
 * The name a run record keeps for a failure's tag: the tag itself when it is in
 * {@link ERROR_NAMES}, else {@link UNLISTED_ERROR}. It takes the raw tag and returns one of a
 * closed set of strings, so nothing but a listed name can reach a record.
 */
export const errorName = (tag: string): string => (NAMES.has(tag) ? tag : UNLISTED_ERROR)
