// lib/ia/flux.ts — lecture des réponses de l'IA « au fil de l'eau », sans dépendance au serveur ni au navigateur.
//
// Côté fournisseurs : les API envoient la réponse morceau par morceau au format SSE (lignes « data: {...} »).
// Côté DATENZA : /api/ai renvoie au navigateur une ligne JSON par événement (format NDJSON) :
//   {"type":"debut","fournisseur":"groq"}  puis  {"type":"texte","texte":"…"} (plusieurs fois)
//   et enfin {"type":"fin", "quota"?: {...}} ou {"type":"erreur","message":"…"}.

export type EvenementFlux =
  | { type: "debut"; fournisseur: string }
  | { type: "texte"; texte: string }
  | { type: "fin"; quota?: { utilises: number | null; limite: number | null } }
  | { type: "erreur"; message: string };

/** Découpe un flux d'octets en lignes de texte (UTF-8, coupures de caractères gérées). */
export async function* lireLignes(flux: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const lecteur = flux.getReader();
  const decodeur = new TextDecoder();
  let reste = "";
  try {
    for (;;) {
      const { done, value } = await lecteur.read();
      if (done) break;
      reste += decodeur.decode(value, { stream: true });
      let fin: number;
      while ((fin = reste.indexOf("\n")) >= 0) {
        yield reste.slice(0, fin).replace(/\r$/, "");
        reste = reste.slice(fin + 1);
      }
    }
    reste += decodeur.decode();
    if (reste) yield reste.replace(/\r$/, "");
  } finally {
    lecteur.releaseLock();
  }
}

/** Charges utiles « data: » d'un flux SSE, sans le marqueur de fin [DONE]. */
export async function* lireDonneesSSE(flux: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  let tampon: string[] = [];
  for await (const ligne of lireLignes(flux)) {
    if (ligne.startsWith("data:")) {
      tampon.push(ligne.slice(5).replace(/^ /, ""));
    } else if (ligne === "" && tampon.length) {
      const donnee = tampon.join("\n");
      tampon = [];
      if (donnee !== "[DONE]") yield donnee;
    }
  }
  const derniere = tampon.join("\n");
  if (derniere && derniere !== "[DONE]") yield derniere;
}

interface MorceauFournisseur {
  error?: { message?: string } | string;
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  choices?: { delta?: { content?: string | null } }[];
}

/** Texte contenu dans un morceau SSE d'un fournisseur (Gemini ou format OpenAI). Lève une erreur si le morceau en signale une. */
export function texteDuMorceau(gemini: boolean, donnee: string): string {
  let json: MorceauFournisseur;
  try {
    json = JSON.parse(donnee) as MorceauFournisseur;
  } catch {
    return ""; // commentaire ou ligne de maintien de connexion
  }
  if (json.error) {
    const msg = typeof json.error === "string" ? json.error : json.error.message;
    throw new Error(String(msg ?? "erreur du fournisseur").replace(/\s+/g, " ").slice(0, 300));
  }
  if (gemini) {
    return (json.candidates?.[0]?.content?.parts ?? [])
      .filter((p) => !p.thought)
      .map((p) => p.text ?? "")
      .join("");
  }
  return json.choices?.[0]?.delta?.content ?? "";
}

/** Une ligne NDJSON envoyée au navigateur. */
export const ligneEvenement = (e: EvenementFlux) => JSON.stringify(e) + "\n";

/** Lit les événements envoyés par /api/ai (côté navigateur). Les lignes illisibles sont ignorées. */
export async function* lireEvenements(flux: ReadableStream<Uint8Array>): AsyncGenerator<EvenementFlux> {
  for await (const ligne of lireLignes(flux)) {
    if (!ligne.trim()) continue;
    try {
      const e = JSON.parse(ligne) as EvenementFlux;
      if (e && typeof e.type === "string") yield e;
    } catch {
      // ligne incomplète ou corrompue : ignorée
    }
  }
}

/**
 * Partie d'une réponse en cours d'écriture qu'on peut montrer à l'utilisateur : jamais le bloc technique
 * DATENZA_REQUETES (demande de calcul), ni une ligne DATENZA_TDC pas encore terminée (JSON incomplet).
 */
export function texteAffichableEnCours(texte: string): string {
  let t = texte;
  const requetes = t.search(/DATENZA_REQUETES/i);
  if (requetes >= 0) t = t.slice(0, requetes);
  const derniereLigne = t.lastIndexOf("\n");
  if (/^\s*DATENZA_TDC/i.test(t.slice(derniereLigne + 1))) t = t.slice(0, derniereLigne + 1);
  // Début d'un mot-clé en train d'arriver (« DATEN… ») : on attend la suite
  t = t.replace(/(^|\n)\s*D(?:A(?:T(?:E(?:N(?:Z(?:A(?:_\w*)?)?)?)?)?)?)?$/, "$1");
  return t.trimEnd();
}
