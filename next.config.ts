import type { NextConfig } from "next";
import { enTetesSecurite } from "./lib/securite/enTetes";

// Version du site, différente à chaque mise en ligne : sert à renouveler le cache hors ligne (public/sw.js)
const versionSite = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || String(Date.now());

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_VERSION_SITE: versionSite,
  },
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
      {
        // Le service worker doit toujours être relu sur le serveur, sinon les mises à jour n'arrivent pas
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
};

export default nextConfig;
