import type { NextConfig } from "next";

const day = 86400;
const nextConfig: NextConfig = {
  poweredByHeader: false,
  turbopack: { root: import.meta.dirname },
  async headers() {
    return [
      // The office is about 9 MB. Let browsers keep it for a day and refresh it quietly for a month.
      { source: "/:dir(world|fonts)/:path*", headers: [{ key: "Cache-Control", value: `public, max-age=${day}, stale-while-revalidate=${30 * day}` }] },
      { source: "/:path*", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }, { key: "X-Frame-Options", value: "SAMEORIGIN" }] },
    ];
  },
};

export default nextConfig;
