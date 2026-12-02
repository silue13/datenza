// lib/securite/enTetes.ts — en-têtes de sécurité HTTP envoyés avec chaque page (utilisés par next.config.ts).
//
// La politique de sécurité du contenu (CSP) liste les seuls sites que le navigateur a le droit de contacter.
// Si un jour un script malveillant était injecté dans une page, il ne pourrait ni charger de code venu d'ailleurs,
// ni envoyer les données de l'utilisateur vers un autre serveur. Les appels aux fournisseurs d'IA et aux sources
// en direct passent par le serveur (/api/ai, /api/source) : ils n'ont pas besoin d'être listés ici.
//
// Ajouter un service externe appelé depuis le navigateur (nouvelle carte, police, outil de mesure…) = l'ajouter
// ci-dessous, sinon le navigateur le bloquera (message « Content Security Policy » dans la console).

export interface OptionsCsp {
  /** Adresse du projet Supabase (NEXT_PUBLIC_SUPABASE_URL). */
  supabaseUrl?: string;
  /** Mode développement : React a besoin de eval pour ses messages d'erreur détaillés. */
  developpement?: boolean;
  /** Déploiement d'aperçu Vercel : autorise la barre d'outils et les commentaires de Vercel. */
  apercuVercel?: boolean;
}

function originesSupabase(url?: string): string[] {
  try {
    if (url) {
      const { host } = new URL(url);
      return [`https://${host}`, `wss://${host}`];
    }
  } catch {
    // adresse mal formée : repli sur tous les projets Supabase
  }
  return ["https://*.supabase.co", "wss://*.supabase.co"];
}

export function construireCsp({ supabaseUrl, developpement = false, apercuVercel = false }: OptionsCsp = {}): string {
  const vercel = apercuVercel ? ["https://vercel.live", "https://*.vercel.live"] : [];
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // 'unsafe-inline' : Next.js insère de petits scripts dans chaque page. Le remplacer par des nonces
    // obligerait à générer toutes les pages à la demande (plus de pages statiques).
    "script-src": ["'self'", "'unsafe-inline'", ...(developpement ? ["'unsafe-eval'"] : []), ...vercel],
    "style-src": ["'self'", "'unsafe-inline'"],
    // Tuiles de la carte (OpenStreetMap), images générées dans le navigateur (graphiques, exports)
    "img-src": ["'self'", "data:", "blob:", "https://*.tile.openstreetmap.org", ...vercel],
    "font-src": ["'self'", "data:", ...vercel],
    "connect-src": [
      "'self'",
      "data:",
      "blob:",
      ...originesSupabase(supabaseUrl), // comptes, projets enregistrés, données partagées
      "https://nominatim.openstreetmap.org", // recherche de localités sur la carte
      "https://datenza.vercel.app", // vérification de mise à jour de l'application Android
      ...vercel,
    ],
    "worker-src": ["'self'", "blob:"],
    "frame-src": vercel.length ? vercel : ["'none'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    // Personne ne peut afficher DATENZA dans un cadre sur un autre site (protection contre le « clickjacking »)
    "frame-ancestors": ["'none'"],
  };
  const texte = Object.entries(directives).map(([nom, valeurs]) => `${nom} ${valeurs.join(" ")}`);
  if (!developpement) texte.push("upgrade-insecure-requests");
  return texte.join("; ");
}

export function enTetesSecurite(options: OptionsCsp = {}): { key: string; value: string }[] {
  return [
    { key: "Content-Security-Policy", value: construireCsp(options) },
    // Doublon de frame-ancestors pour les anciens navigateurs
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    // Les sites externes ne voient que « datenza.vercel.app », jamais l'adresse complète (ex. lien de partage)
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // Caméra, micro et position : DATENZA n'en a pas besoin, aucune page ne peut les demander
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  ];
}
