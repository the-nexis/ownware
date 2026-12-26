import type { NextConfig } from "next";

// Next.js validates development asset/HMR origins separately from the page URL.
// Keep both loopback URLs usable; explicitly list any additional developer hosts.
const devHosts = (process.env.OWNWARE_DEV_HOSTS || "")
  .split(",")
  .map(host => host.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1", "[::1]", ...devHosts],
  devIndicators: false,
  experimental: {
    // Avoid Next 16's persistent-cache restart loop, which repeatedly resets hydration.
    // https://github.com/vercel/next.js/issues/100251
    turbopackFileSystemCacheForDev: false,
  },
  transpilePackages: ["@ownware/sdk"],
  typescript: {
    ignoreBuildErrors: false,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

// Vercel hosts the standard Next.js application; no static/IPFS export toggle.
export default nextConfig;
