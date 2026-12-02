// app/api/ai/route.ts
import { NextResponse, connection } from "next/server";
import { verifierQuestionLieeAuxFichier } from "../../../lib/ia/ai-guard";
import { construireMessagesIA, determinerLangueConversation } from "../../../lib/ia/prompts";
import { appelerFournisseur, candidatsIA, fluxFournisseur, fournisseursConfigures, IA_CONFIG, type Fournisseur } from "../../../lib/ia/ai-providers";
import { ligneEvenement, type EvenementFlux } from "../../../lib/ia/flux";
import type { MessagesIA } from "../../../lib/ia/prompts";
import { verifierAccesIA } from "../../../lib/ia/acces";
import { adresseIp, verifierLimite } from "../../../lib/securite/limiteAppels";

export const maxDuration = 60; // à ajuster selon ton plan Vercel

interface CorpsRequete {
  question?: unknown;
  contexte?: unknown;
  fournisseur?: unknown;
  langueConversation?: string;
  langueApp?: string;
  historique?: unknown;
  mode?: unknown; // "monchamp" : le contexte est un projet agricole calculé, pas un fichier importé
  calculs?: unknown; // true : le modèle peut demander des calculs au moteur (page Assistant)
  resultatsCalculs?: unknown; // résultats de ces calculs, au second appel
  flux?: unknown; // true : réponse envoyée au fil de l'eau (une ligne JSON par événement, voir lib/ia/flux.ts)
}

const erreur = (message: string, status: number) => NextResponse.json({ error: message }, { status });

// Première ligne de défense : 60 appels / heure / adresse IP, compteur partagé en base (lib/securite/limiteAppels.ts).
// La vraie protection est l'accès réservé aux comptes connectés, avec un quota journalier en base (lib/ia/acces.ts).
const LIMITE_IP = { route: "ai", limite: 60, fenetreMs: 60 * 60 * 1000 };

/** Moteurs réellement configurés sur le serveur (pour le sélecteur de la page Assistant IA). */
export async function GET() {
  await connection(); // lecture à chaque requête, jamais figée au build
  return NextResponse.json({ fournisseurs: fournisseursConfigures().map((id) => ({ id, nom: IA_CONFIG[id].nom })) });
}

export async function POST(req: Request) {
  if (!(await verifierLimite(adresseIp(req), LIMITE_IP)).autorise) return erreur("Limite horaire atteinte. Réessayez dans une heure.", 429);

  let body: CorpsRequete;
  try {
    body = (await req.json()) as CorpsRequete;
  } catch {
    return erreur("Requête invalide.", 400);
  }

  const question = String(body?.question ?? "").trim();
  if (!question) return erreur("La question est vide.", 400);
  if (question.length > 4000) return erreur("Question trop longue.", 400);

  const contexte = typeof body?.contexte === "string" ? body.contexte : JSON.stringify(body?.contexte ?? {});
  if (contexte.length > 300_000) return erreur("Contexte trop volumineux.", 413);

  // 1) Garde-fou AVANT tout appel fournisseur : aucun token consommé si hors sujet.
  const mode = body?.mode === "monchamp" ? "monchamp" : "fichier";
  const conversationEnCours =
    Array.isArray(body?.historique) &&
    body.historique.some((m: { role?: unknown } | null) => m?.role === "user") &&
    body.historique.some((m: { role?: unknown } | null) => m?.role === "assistant");
  const garde = verifierQuestionLieeAuxFichier(question, contexte, body?.langueConversation, mode, conversationEnCours);
  if (!garde.ok) return erreur(garde.message, 422);

  const candidats = candidatsIA(String(body?.fournisseur ?? "auto"));
  if (!candidats.length) return erreur("Aucun service IA n’est configuré sur le serveur.", 503);

  // 2) Compte connecté et quota du jour, vérifiés juste avant l'appel payant :
  //    une question hors sujet ou sans moteur disponible ne coûte rien au quota
  const acces = await verifierAccesIA(req.headers.get("authorization"));
  if (!acces.ok) return erreur(acces.message, acces.status);

  const langue = determinerLangueConversation(question, body?.langueConversation, body?.langueApp);
  const resultatsCalculs = typeof body?.resultatsCalculs === "string" ? body.resultatsCalculs.slice(0, 60_000) : "";
  const messages = construireMessagesIA(question, contexte, langue, body?.historique, {
    avecCalculs: body?.calculs === true && mode === "fichier",
    resultatsCalculs,
  });

  const erreurs: string[] = [];
  // On garde une marge sous maxDuration pour toujours renvoyer une erreur lisible plutôt qu'une coupure
  const echeance = Date.now() + (maxDuration - 8) * 1000;
  const quota = acces.limite ? { utilises: acces.utilises, limite: acces.limite } : undefined;

  if (body?.flux === true) return repondreEnFlux(candidats, messages, echeance, quota);

  for (const nom of candidats) {
    if (echeance - Date.now() < 3000) break;
    try {
      const reponse = await appelerFournisseur(nom, messages, echeance);
      return NextResponse.json({ fournisseur: nom, reponse, ...(quota ? { quota } : {}) });
    } catch (e) {
      erreurs.push(`${IA_CONFIG[nom].nom} : ${e instanceof Error ? e.message : "erreur"}`);
    }
  }
  return erreur(
    "Tous les services IA disponibles ont échoué. DATENZA a tenté automatiquement plusieurs fournisseurs avant d’abandonner. " + erreurs.join(" | "),
    502
  );
}

/**
 * Réponse au fil de l'eau : chaque morceau de texte est transmis au navigateur dès qu'il arrive.
 * Tant qu'un fournisseur n'a rien écrit, on peut basculer sur le suivant sans que l'utilisateur le voie ;
 * une coupure en pleine réponse est signalée telle quelle (le texte déjà reçu reste affiché).
 */
function repondreEnFlux(
  candidats: Fournisseur[],
  messages: MessagesIA,
  echeance: number,
  quota: Extract<EvenementFlux, { type: "fin" }>["quota"],
): Response {
  const encodeur = new TextEncoder();
  const flux = new ReadableStream<Uint8Array>({
    async start(controleur) {
      const envoyer = (e: EvenementFlux) => controleur.enqueue(encodeur.encode(ligneEvenement(e)));
      const erreurs: string[] = [];
      try {
        for (const nom of candidats) {
          if (echeance - Date.now() < 3000) break;
          let commence = false;
          try {
            for await (const morceau of fluxFournisseur(nom, messages, echeance)) {
              if (!commence) {
                commence = true;
                envoyer({ type: "debut", fournisseur: nom });
              }
              envoyer({ type: "texte", texte: morceau });
            }
            if (!commence) throw new Error("réponse IA vide");
            envoyer({ type: "fin", ...(quota ? { quota } : {}) });
            return;
          } catch (e) {
            const message = e instanceof Error ? e.message : "erreur";
            if (commence) {
              envoyer({ type: "erreur", message: `La réponse de ${IA_CONFIG[nom].nom} a été interrompue (${message}). Relancez la question.` });
              return;
            }
            erreurs.push(`${IA_CONFIG[nom].nom} : ${message}`);
          }
        }
        envoyer({
          type: "erreur",
          message: "Tous les services IA disponibles ont échoué. DATENZA a tenté automatiquement plusieurs fournisseurs avant d’abandonner. " + erreurs.join(" | "),
        });
      } finally {
        controleur.close();
      }
    },
  });
  return new Response(flux, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
