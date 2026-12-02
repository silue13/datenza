import { describe, expect, it } from "vitest";
import { ligneEvenement, lireDonneesSSE, lireEvenements, texteAffichableEnCours, texteDuMorceau, type EvenementFlux } from "./flux";

/** Flux d'octets découpé exactement aux endroits voulus (y compris au milieu d'un caractère accentué). */
function fluxDe(...morceaux: (string | Uint8Array)[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(c) {
      for (const m of morceaux) c.enqueue(typeof m === "string" ? enc.encode(m) : m);
      c.close();
    },
  });
}

async function tout<T>(gen: AsyncGenerator<T>): Promise<T[]> {
  const r: T[] = [];
  for await (const x of gen) r.push(x);
  return r;
}

describe("lecture des flux de l'IA", () => {
  it("reconstitue les événements SSE coupés n'importe où, accents compris", async () => {
    const octets = new TextEncoder().encode('data: {"t":"é"}\n\n');
    const flux = fluxDe("data: {\"a\"", ':1}\n\ndata: [DO', "NE]\n\n", octets.slice(0, 12), octets.slice(12));
    expect(await tout(lireDonneesSSE(flux))).toEqual(['{"a":1}', '{"t":"é"}']);
  });

  it("accepte les fins de ligne Windows et un dernier événement sans ligne vide", async () => {
    expect(await tout(lireDonneesSSE(fluxDe('data: {"a":1}\r\n\r\ndata: {"b":2}')))).toEqual(['{"a":1}', '{"b":2}']);
  });

  it("extrait le texte des morceaux Gemini (sans les pensées) et OpenAI", () => {
    expect(texteDuMorceau(true, JSON.stringify({ candidates: [{ content: { parts: [{ text: "x", thought: true }, { text: "Bon" }, { text: "jour" }] } }] }))).toBe("Bonjour");
    expect(texteDuMorceau(false, JSON.stringify({ choices: [{ delta: { content: "Salut" } }] }))).toBe("Salut");
    expect(texteDuMorceau(false, JSON.stringify({ choices: [{ delta: { role: "assistant" } }] }))).toBe("");
    expect(texteDuMorceau(false, ": maintien")).toBe("");
  });

  it("signale une erreur envoyée au milieu du flux", () => {
    expect(() => texteDuMorceau(false, JSON.stringify({ error: { message: "quota dépassé" } }))).toThrow("quota dépassé");
  });

  it("relit les événements envoyés au navigateur, même découpés", async () => {
    const evts: EvenementFlux[] = [{ type: "debut", fournisseur: "groq" }, { type: "texte", texte: "Bonjour\nà tous" }, { type: "fin" }];
    const brut = evts.map(ligneEvenement).join("");
    expect(await tout(lireEvenements(fluxDe(brut.slice(0, 20), brut.slice(20, 41), brut.slice(41))))).toEqual(evts);
  });
});

describe("texte affiché pendant l'écriture", () => {
  it("ne montre jamais la demande de calcul technique", () => {
    expect(texteAffichableEnCours("Je calcule.\nDATENZA_REQUETES: [{\"op\"")).toBe("Je calcule.");
  });

  it("attend la fin d'une ligne de tableau croisé avant de l'afficher", () => {
    expect(texteAffichableEnCours('Voici :\nDATENZA_TDC: {"lignes":["Ré')).toBe("Voici :");
    expect(texteAffichableEnCours('Voici :\nDATENZA_TDC: {"a":1}\nSuite')).toBe('Voici :\nDATENZA_TDC: {"a":1}\nSuite');
  });

  it("masque un mot-clé dont seul le début est arrivé, mais pas un mot ordinaire", () => {
    expect(texteAffichableEnCours("Résumé\nDATEN")).toBe("Résumé");
    expect(texteAffichableEnCours("Résumé\nDonc")).toBe("Résumé\nDonc");
  });
});
