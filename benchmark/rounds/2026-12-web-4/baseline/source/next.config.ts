import type { NextConfig } from "next"

/** A static export: `next build` writes the site to `out/`, with each route as its own folder. */
const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  reactCompiler: true,
  // A separate build folder when asked for one, so several previews can run side by side.
  ...(process.env.TIDE_DIST_DIR ? { distDir: process.env.TIDE_DIST_DIR } : {}),
}

export default config
