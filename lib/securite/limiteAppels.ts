// lib/securite/limiteAppels.ts — nombre maximal d'appels par adresse IP sur les routes serveur (code serveur uniquement).
//
// Le compteur est stocké dans Supabase (table limites_appels, fonction consommer_limite_appels : voir
// supabase/schema.sql). Il est donc commun à toutes les instances du serveur et ne se remet pas à zéro quand
// Vercel démarre une nouvelle instance. L'adresse IP n'est jamais envoyée en clair : seulement une empreinte HMAC.
// Si la base n'est pas configurée ou ne répond pas, un compteur en mémoire (propre à chaque instance) prend le relais :
// moins solide, mais la route n'est jamais laissée sans limite, et une panne de Supabase ne la bloque pas.
import { createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export interface RegleLimite {
  /** Nom de la route, pour séparer les compteurs (ex. « ai », « source »). */
  route: string;
  limite: number;
  fenetreMs: number;
}

export interface ResultatLimite {
  autorise: boolean;
  utilises: number;
  /** « base » : compteur partagé en base ; « memoire » : repli local. */
  origine: "base" | "memoire";
}

export interface DependancesLimite {
  /** Compte un appel en base ; null si la base n'est pas configurée, n'a pas la fonction ou ne répond pas. */
  consommer: (cle: string, limite: number, fenetreSecondes: number) => Promise<{ autorise: boolean; utilises: number } | null>;
  /** Empreinte de l'adresse IP. */
  empreinte: (ip: string) => string;
}

/** Adresse IP du visiteur telle que transmise par l'hébergeur (première adresse de x-forwarded-for). */
export function adresseIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip")?.trim() || "inconnue";
}

// --- Repli en mémoire -------------------------------------------------------------------------------------------
const compteurs = new Map<string, { debut: number; n: number }>();
let avertissementAffiche = false;

export function compterEnMemoire(cle: string, limite: number, fenetreMs: number, maintenant = Date.now()): { autorise: boolean; utilises: number } {
  const c = compteurs.get(cle);
  if (!c || maintenant - c.debut >= fenetreMs) {
    compteurs.set(cle, { debut: maintenant, n: 1 });
    if (compteurs.size > 5000) {
      for (const [k, v] of compteurs) if (maintenant - v.debut >= fenetreMs) compteurs.delete(k);
    }
    return { autorise: limite >= 1, utilises: 1 };
  }
  c.n++;
  return { autorise: c.n <= limite, utilises: c.n };
}

/** Pour les tests : repart d'un compteur en mémoire vide. */
export function viderCompteursMemoire(): void {
  compteurs.clear();
}

// --- Vérification -----------------------------------------------------------------------------------------------
export async function verifierLimite(ip: string, regle: RegleLimite, deps: DependancesLimite = dependancesSupabase()): Promise<ResultatLimite> {
  const cle = `${regle.route}:${deps.empreinte(ip)}`;
  const fenetreSecondes = Math.max(1, Math.round(regle.fenetreMs / 1000));
  const enBase = await deps.consommer(cle, regle.limite, fenetreSecondes).catch(() => null);
  if (enBase) return { ...enBase, origine: "base" };
  if (!avertissementAffiche) {
    avertissementAffiche = true;
    console.warn("Limites d'appels : compteur en base indisponible (SUPABASE_SECRET_KEY absente ou supabase/schema.sql à relancer), compteur en mémoire utilisé.");
  }
  return { ...compterEnMemoire(cle, regle.limite, regle.fenetreMs), origine: "memoire" };
}

const DELAI_BASE_MS = 2000;

/** Accès réels : fonction SQL appelée avec la clé secrète du serveur, empreinte HMAC de l'adresse IP. */
export function dependancesSupabase(): DependancesLimite {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const cleSecrete = process.env.SUPABASE_SECRET_KEY;
  // La clé secrète sert aussi de sel : sans elle, retrouver une adresse IP à partir de son empreinte est impossible.
  const sel = cleSecrete || "datenza-limites-sans-base";
  return {
    empreinte: (ip) => createHmac("sha256", sel).update(ip).digest("base64url").slice(0, 32),
    consommer: async (cle, limite, fenetreSecondes) => {
      if (!url || !cleSecrete) return null;
      const admin = createClient(url, cleSecrete, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data, error } = await admin
        .rpc("consommer_limite_appels", { p_cle: cle, p_limite: limite, p_fenetre_secondes: fenetreSecondes })
        .abortSignal(AbortSignal.timeout(DELAI_BASE_MS));
      if (error) return null;
      const ligne = (Array.isArray(data) ? data[0] : data) as { autorise?: boolean; utilises?: number } | null;
      if (!ligne || typeof ligne.autorise !== "boolean") return null;
      return { autorise: ligne.autorise, utilises: Number(ligne.utilises ?? 0) };
    },
  };
}
