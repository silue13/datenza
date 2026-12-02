import { beforeEach, describe, expect, it, vi } from "vitest";
import { adresseIp, compterEnMemoire, verifierLimite, viderCompteursMemoire, type DependancesLimite } from "./limiteAppels";

const REGLE = { route: "test", limite: 2, fenetreMs: 60 * 60 * 1000 };

function deps(partiel: Partial<DependancesLimite> = {}): DependancesLimite {
  return { empreinte: (ip) => `h(${ip})`, consommer: async () => null, ...partiel };
}

describe("limites d'appels par adresse IP", () => {
  beforeEach(() => {
    viderCompteursMemoire();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("lit l'adresse transmise par l'hébergeur", () => {
    expect(adresseIp(new Request("https://x.test", { headers: { "x-forwarded-for": "203.0.113.5, 10.0.0.1" } }))).toBe("203.0.113.5");
    expect(adresseIp(new Request("https://x.test", { headers: { "x-real-ip": "198.51.100.7" } }))).toBe("198.51.100.7");
    expect(adresseIp(new Request("https://x.test"))).toBe("inconnue");
  });

  it("utilise le compteur en base, avec l'empreinte de l'adresse et la fenêtre en secondes", async () => {
    const consommer = vi.fn(async () => ({ autorise: true, utilises: 1 }));
    expect(await verifierLimite("203.0.113.5", REGLE, deps({ consommer }))).toEqual({ autorise: true, utilises: 1, origine: "base" });
    expect(consommer).toHaveBeenCalledWith("test:h(203.0.113.5)", 2, 3600);
  });

  it("bloque quand la base indique que la limite est dépassée", async () => {
    const r = await verifierLimite("203.0.113.5", REGLE, deps({ consommer: async () => ({ autorise: false, utilises: 3 }) }));
    expect(r).toEqual({ autorise: false, utilises: 3, origine: "base" });
  });

  it("garde une limite en mémoire quand la base est absente ou en panne", async () => {
    const enPanne = deps({ consommer: async () => { throw new Error("réseau"); } });
    const resultats = [];
    for (let i = 0; i < 3; i++) resultats.push(await verifierLimite("203.0.113.5", REGLE, enPanne));
    expect(resultats.map((r) => r.autorise)).toEqual([true, true, false]);
    expect(resultats.every((r) => r.origine === "memoire")).toBe(true);
  });

  it("sépare les compteurs par route et par adresse", async () => {
    const d = deps();
    await verifierLimite("1.1.1.1", REGLE, d);
    await verifierLimite("1.1.1.1", REGLE, d);
    expect((await verifierLimite("1.1.1.1", REGLE, d)).autorise).toBe(false);
    expect((await verifierLimite("2.2.2.2", REGLE, d)).autorise).toBe(true);
    expect((await verifierLimite("1.1.1.1", { ...REGLE, route: "autre" }, d)).autorise).toBe(true);
  });

  it("repart de zéro en mémoire quand la fenêtre est terminée", () => {
    expect(compterEnMemoire("k", 1, 1000, 0).autorise).toBe(true);
    expect(compterEnMemoire("k", 1, 1000, 500).autorise).toBe(false);
    expect(compterEnMemoire("k", 1, 1000, 1000)).toEqual({ autorise: true, utilises: 1 });
  });
});
