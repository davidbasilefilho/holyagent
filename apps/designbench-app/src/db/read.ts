/**
 * How long a read may take before it counts as failed. A connection the network dropped, for
 * example while the computer slept, gives no answer and no error, and would otherwise hold the
 * placeholder for good.
 */
export const READ_LIMIT_MS = 8_000

/** Reads a JSON file of the site; it fails on an error status and past `limit` milliseconds. */
export const readJson = async <T>(url: string, limit = READ_LIMIT_MS): Promise<T> => {
  const response = await fetch(url, { signal: AbortSignal.timeout(limit) })
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return (await response.json()) as T
}
