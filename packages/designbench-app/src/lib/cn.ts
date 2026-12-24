import { clsx } from "clsx"
import type { ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

/** Joins class names and lets the later Tailwind utility win over the earlier one. */
export const cn = (...values: Array<ClassValue>): string => twMerge(clsx(values))
