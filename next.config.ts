import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    qualities: [75, 90],
  },
  async redirects() {
    return [
      { source: "/team", destination: "/", permanent: true },
      { source: "/faq", destination: "/", permanent: true },
      { source: "/contacts", destination: "/", permanent: true },
      { source: "/pastevents", destination: "/schedule", permanent: true },
      { source: "/main_old", destination: "/", permanent: true },
      { source: "/old_header", destination: "/", permanent: true },
    ];
  },
};

export default nextConfig;
