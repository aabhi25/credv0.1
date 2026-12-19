import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep the dev-mode badge clear of the sidebar controls.
  devIndicators: { position: "bottom-right" },
  // Bulk uploads send 500 rows per request; long addresses can pass the default 1 MB.
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
};

export default nextConfig;
