import type { NextConfig } from "next"

/** A static export: `next build` writes the site to `out/`, with each route as its own folder. */
const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  reactCompiler: true,
}

export default config
