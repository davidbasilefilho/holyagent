/** Minimal fake workspace files that match the expected Command-line Tools layout. */
export const syntheticAndroidSdkZipEntries = [
  ["cmdline-tools/source.properties", "Pkg.Revision=20.0\n"],
  ["cmdline-tools/bin/avdmanager.bat", "synthetic AVD helper, never run"],
  ["cmdline-tools/bin/sdkmanager.bat", "synthetic SDK helper, never run"],
  ["cmdline-tools/lib/sdkmanager-classpath.jar", "synthetic package data"],
] as const

/** Creates an in-memory stored ZIP for tests, without real SDK files or external dependencies. */
export const syntheticAndroidSdkZip = (
  entries: ReadonlyArray<
    readonly [name: string, text: string, attr?: number]
  > = syntheticAndroidSdkZipEntries,
) => {
  const locals: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  let centralSize = 0
  for (const [name, text, attr] of entries) {
    const path = Buffer.from(name)
    const data = Buffer.from(text)
    const crc = Bun.hash.crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50)
    local.writeUInt16LE(20, 4)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(path.length, 26)
    locals.push(local, path, data)
    const index = Buffer.alloc(46)
    index.writeUInt32LE(0x02014b50)
    index.writeUInt16LE(0x314, 4)
    index.writeUInt16LE(20, 6)
    index.writeUInt32LE(crc, 16)
    index.writeUInt32LE(data.length, 20)
    index.writeUInt32LE(data.length, 24)
    index.writeUInt16LE(path.length, 28)
    index.writeUInt32LE(attr ?? 0, 38)
    index.writeUInt32LE(offset, 42)
    central.push(index, path)
    offset += local.length + path.length + data.length
    centralSize += index.length + path.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralSize, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, ...central, end])
}
