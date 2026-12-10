import { looksLikeCredential } from "./credential.ts"

/**
 * The shape of a telemetry machine name: a short, plain label that starts with a letter or digit
 * and then holds letters, digits, space and `._-`. The name is printed in reports and stored in the
 * telemetry repository, so it stays free of control characters, escape sequences and long text.
 */
export const MACHINE_NAME = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,39}$/

/**
 * True when a value is a usable machine name: it has the shape of {@link MACHINE_NAME} and does not
 * look like a credential, because the name is shared through the telemetry remote.
 */
export const isMachineName = (value: string): boolean =>
  MACHINE_NAME.test(value) && !looksLikeCredential(value)
