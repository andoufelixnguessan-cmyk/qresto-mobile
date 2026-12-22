import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  output: "export",
  basePath: process.env.GITHUB_ACTIONS === "true" ? "/qresto-mobile" : undefined,
  trailingSlash: true,
  images: { unoptimized: true }
};

export default nextConfig;
