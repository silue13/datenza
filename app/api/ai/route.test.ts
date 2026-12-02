// Route /api/ai de bout en bout, avec de faux fournisseurs d'IA (aucun appel réseau réel).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lireEvenements, type EvenementFlux } from "../../../lib/ia/flux";
import { viderCompteursMemoire } from "../../../lib/securite/limiteAppels";
import { POST } from "./route";

const sse = (...donnees: string[]) =>
  new Response(
    new ReadableStream({
      start(c) {
        for (const d of donnees) c.enqueue(new TextEncoder().encode(`data: ${d}\n\n`));
        c.close();
      },
    }),
    { headers: { "Content-Type": "text/event-stream" } },
  );
const morceauOpenAI = (t: string) => JSON.stringify({ choices: [{ delta: { content: t } }] });
const morceauGemini = (t: string) => JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] } }] });

function requete(corps: Record<string, unknown>) {
  return new Request("http://localhost/api/ai", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": `203.0.113.${Math.floor(Math.random() * 250)}` },
    body: JSON.stringify({
      question: "Quelle est la moyenne de la colonne Ventes dans ce fichier ?",
      contexte: JSON.stringify({ fichier: "ventes.csv", colonnes: ["Region", "Ventes"] }),
      langueConversation: "fr",
      ...corps,
    }),
  });
}

async function evenements(rep: Response): Promise<EvenementFlux[]> {
  const r: EvenementFlux[] = [];
  for await (const e of lireEvenements(rep.body!)) r.push(e);
  return r;
}

describe("/api/ai au fil de l'eau", () => {
  beforeEach(() => {
    viderCompteursMemoire();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    vi.stubEnv("GEMINI_API_KEY", "cle-gemini");
    vi.stubEnv("GROQ_API_KEY", "cle-groq");
    vi.stubEnv("MISTRAL_API_KEY", "");
    vi.stubEnv("OPENROUTER_API_KEY", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("transmet les morceaux de texte dès qu'ils arrivent", async () => {
    const appels: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      appels.push(url);
      expect(JSON.parse(String(init.body)).contents).toBeDefined();
      return sse(morceauGemini("La moyenne "), morceauGemini("est de 79."));
    }));
    const rep = await POST(requete({ flux: true }));
    expect(rep.headers.get("content-type")).toContain("ndjson");
    expect(await evenements(rep)).toEqual([
      { type: "debut", fournisseur: "gemini" },
      { type: "texte", texte: "La moyenne " },
      { type: "texte", texte: "est de 79." },
      { type: "fin" },
    ]);
    expect(appels[0]).toContain(":streamGenerateContent?alt=sse");
  });

  it("bascule sur le fournisseur suivant si le premier échoue avant d'avoir écrit", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      if (url.includes("googleapis")) return new Response(JSON.stringify({ error: { message: "clé invalide" } }), { status: 403 });
      expect(JSON.parse(String(init.body)).stream).toBe(true);
      return sse(morceauOpenAI("Réponse "), morceauOpenAI("de Groq"), "[DONE]");
    }));
    const evts = await evenements(await POST(requete({ flux: true })));
    expect(evts[0]).toEqual({ type: "debut", fournisseur: "groq" });
    expect(evts.filter((e) => e.type === "texte").map((e) => (e as { texte: string }).texte).join("")).toBe("Réponse de Groq");
    expect(evts.at(-1)).toEqual({ type: "fin" });
  });

  it("signale une coupure en pleine réponse sans changer de fournisseur", async () => {
    const fetchFaux = vi.fn(async () => sse(morceauGemini("Début"), JSON.stringify({ error: { message: "surcharge" } })));
    vi.stubGlobal("fetch", fetchFaux);
    const evts = await evenements(await POST(requete({ flux: true })));
    expect(evts.map((e) => e.type)).toEqual(["debut", "texte", "erreur"]);
    expect((evts[2] as { message: string }).message).toMatch(/interrompue.*surcharge/);
    expect(fetchFaux).toHaveBeenCalledTimes(1);
  });

  it("envoie une erreur lisible quand tous les fournisseurs échouent", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("non", { status: 401 })));
    const evts = await evenements(await POST(requete({ flux: true })));
    expect(evts).toHaveLength(1);
    expect(evts[0]).toMatchObject({ type: "erreur" });
    expect((evts[0] as { message: string }).message).toMatch(/Gemini : HTTP 401.*Groq : HTTP 401/);
  });

  it("garde la réponse complète en JSON pour les appels sans flux", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Tout d'un coup" }] } }] }))));
    const rep = await POST(requete({}));
    expect(await rep.json()).toEqual({ fournisseur: "gemini", reponse: "Tout d'un coup" });
  });

  it("refuse une question hors sujet avant tout appel payant, même en flux", async () => {
    const fetchFaux = vi.fn();
    vi.stubGlobal("fetch", fetchFaux);
    const rep = await POST(requete({ flux: true, question: "Raconte-moi une blague" }));
    expect(rep.status).toBe(422);
    expect(fetchFaux).not.toHaveBeenCalled();
  });
});
