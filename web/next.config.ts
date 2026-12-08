import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The Playwright dev server builds into its own folder (see playwright.config.ts) so that
  // `npm run build`, which wipes and rewrites .next, can't pull files out from under it mid-run.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Settings sub-pages that now live on their own tabs (the query string, e.g. ?edit=, carries over).
  redirects: async () => [
    { source: "/settings/exercises", destination: "/exercises", permanent: false },
    { source: "/settings/equipment", destination: "/equipment", permanent: false },
    { source: "/settings/machines", destination: "/equipment", permanent: false },
  ],
};

export default nextConfig;
