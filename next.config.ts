import type { NextConfig } from "next";

// Every page in Fairweather is per-user and rendered at request time, so we keep
// the classic dynamic rendering model instead of opting into Cache Components.
const nextConfig: NextConfig = {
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
