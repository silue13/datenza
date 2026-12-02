// lib/ia/appelIA.ts — appel de l'assistant IA depuis le navigateur, avec la session de l'utilisateur.
// Le serveur réserve l'assistant aux comptes connectés : le jeton de session accompagne chaque question.
import { createClient, supabaseConfigure } from "../supabase/client";
import { lireEvenements } from "./flux";

async function jetonSession(): Promise<string | null> {
  if (!supabaseConfigure) return null;
  try {
    const { data } = await createClient().auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

/** Envoie une question à /api/ai ; la réponse (succès ou erreur lisible) est lue par l'appelant. */
export async function appelerIA(corps: Record<string, unknown>): Promise<Response> {
  const jeton = await jetonSession();
  return fetch("/api/ai", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}) },
    body: JSON.stringify(corps),
  });
}

export interface ReponseIAComplete {
  reponse: string;
  fournisseur?: string;
}

/** Erreur survenue en pleine réponse : le texte déjà reçu est conservé dans « partiel ». */
export class ErreurReponseIA extends Error {
  constructor(message: string, readonly partiel = "") {
    super(message);
  }
}

/**
 * Pose une question à /api/ai et reçoit la réponse au fil de l'eau : « surTexte » est appelé avec le texte
 * reçu jusque-là, à chaque nouveau morceau. Renvoie la réponse complète, ou lève une ErreurReponseIA
 * avec un message lisible (et le texte partiel si la réponse a été coupée).
 */
export async function appelerIAEnFlux(
  corps: Record<string, unknown>,
  surTexte: (texteRecu: string, fournisseur?: string) => void,
): Promise<ReponseIAComplete> {
  const rep = await appelerIA({ ...corps, flux: true });
  const type = rep.headers.get("content-type") ?? "";
  // Refus avant tout appel au fournisseur (connexion, quota, question hors sujet…) : réponse JSON classique
  if (!rep.ok || !type.includes("ndjson") || !rep.body) {
    const data = (await rep.json().catch(() => ({}))) as { reponse?: string; fournisseur?: string; error?: string };
    if (rep.ok && data.reponse) {
      surTexte(data.reponse, data.fournisseur);
      return { reponse: data.reponse, fournisseur: data.fournisseur };
    }
    throw new ErreurReponseIA(data.error ?? `Erreur ${rep.status}`);
  }

  let texte = "";
  let fournisseur: string | undefined;
  let termine = false;
  for await (const e of lireEvenements(rep.body)) {
    if (e.type === "debut") fournisseur = e.fournisseur;
    else if (e.type === "texte") {
      texte += e.texte;
      surTexte(texte, fournisseur);
    } else if (e.type === "erreur") throw new ErreurReponseIA(e.message, texte);
    else if (e.type === "fin") termine = true;
  }
  if (!termine) throw new ErreurReponseIA("La connexion a été coupée avant la fin de la réponse. Relancez la question.", texte);
  if (!texte.trim()) throw new ErreurReponseIA("Réponse vide de l'assistant.");
  return { reponse: texte.trim(), fournisseur };
}
