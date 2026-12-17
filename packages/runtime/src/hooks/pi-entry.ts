#!/usr/bin/env bun
import { isEntry } from "../../../core/src/platform/index.ts"
import { piEntry } from "./pi-runtime.ts"

export { configResult, enterProject, PI_CONFIG_COMMAND } from "./pi-runtime.ts"

if (isEntry(import.meta)) await piEntry()
