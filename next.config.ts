import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingIncludes: {
    "/*": ["./content/program_january27.docx"],
  },
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // AVIF first: about half the size of WebP on our photos.
    formats: ["image/avif", "image/webp"],
    // The default list ends at 3840, which made large screens load a 3 MB hero.
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2560],
    // URLs carry no content hash: when replacing a photo, give the file a new name.
    minimumCacheTTL: 60 * 60 * 24 * 31,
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
