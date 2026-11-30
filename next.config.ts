import type { NextConfig } from "next";

// Recall reads per-request local data everywhere, so Cache Components / Partial
// Prefetching (prerendering) are disabled to keep every page and API route dynamic.
const nextConfig: NextConfig = {
  devIndicators: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
