import { afterEach, describe, expect, it, vi } from "vitest";
import { appelerIAEnFlux, ErreurReponseIA } from "./appelIA";
import { ligneEvenement, type EvenementFlux } from "./flux";

const reponseFlux = (...evts: EvenementFlux[]) =>
  new Response(evts.map(ligneEvenement).join(""), { headers: { "Content-Type": "application/x-ndjson" } });

describe("appel de l'assistant au fil de l'eau (navigateur)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("affiche le texte au fur et à mesure et renvoie la réponse complète", async () => {
    const fetchFaux = vi.fn(async () => reponseFlux({ type: "debut", fournisseur: "groq" }, { type: "texte", texte: "Bon" }, { type: "texte", texte: "jour" }, { type: "fin" }));
    vi.stubGlobal("fetch", fetchFaux);
    const vus: string[] = [];
    const r = await appelerIAEnFlux({ question: "q" }, (t) => vus.push(t));
    expect(vus).toEqual(["Bon", "Bonjour"]);
    expect(r).toEqual({ reponse: "Bonjour", fournisseur: "groq" });
    expect(JSON.parse(String((fetchFaux.mock.calls[0] as unknown as [string, RequestInit])[1].body)).flux).toBe(true);
  });

  it("garde le texte déjà reçu quand la réponse est coupée", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reponseFlux({ type: "debut", fournisseur: "groq" }, { type: "texte", texte: "Début" }, { type: "erreur", message: "coupé" })));
    const e = await appelerIAEnFlux({}, () => {}).catch((x) => x);
    expect(e).toBeInstanceOf(ErreurReponseIA);
    expect(e).toMatchObject({ message: "coupé", partiel: "Début" });
  });

  it("détecte une connexion coupée sans message de fin", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reponseFlux({ type: "debut", fournisseur: "groq" }, { type: "texte", texte: "Dé" })));
    await expect(appelerIAEnFlux({}, () => {})).rejects.toMatchObject({ partiel: "Dé" });
  });

  it("relaie un refus du serveur (connexion requise, quota…)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "Connectez-vous" }, { status: 401 })));
    await expect(appelerIAEnFlux({}, () => {})).rejects.toThrow("Connectez-vous");
  });
});
