import type { NextConfig } from "next";
import { enTetesSecurite } from "./lib/securite/enTetes";

const nextConfig: NextConfig = {
  /* Vos options habituelles */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // En-têtes de sécurité sur toutes les pages et routes (détail et explications : lib/securite/enTetes.ts)
  async headers() {
    return [
      {
        source: "/:chemin*",
        headers: enTetesSecurite({
          supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
          developpement: process.env.NODE_ENV === "development",
          apercuVercel: process.env.VERCEL_ENV === "preview",
        }),
      },
    ];
  },
};

export default nextConfig;
