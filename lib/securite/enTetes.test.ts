import { describe, expect, it } from "vitest";
import { construireCsp, enTetesSecurite } from "./enTetes";

const directive = (csp: string, nom: string) => csp.split("; ").find((d) => d.startsWith(nom + " ")) ?? "";

describe("en-têtes de sécurité", () => {
  it("n'autorise que le projet Supabase configuré", () => {
    const csp = construireCsp({ supabaseUrl: "https://abcd.supabase.co" });
    expect(directive(csp, "connect-src")).toContain("https://abcd.supabase.co");
    expect(directive(csp, "connect-src")).toContain("wss://abcd.supabase.co");
    expect(csp).not.toContain("*.supabase.co");
  });

  it("se replie sur tous les projets Supabase si l'adresse est absente ou invalide", () => {
    expect(construireCsp()).toContain("https://*.supabase.co");
    expect(construireCsp({ supabaseUrl: "pas une adresse" })).toContain("wss://*.supabase.co");
  });

  it("interdit eval et les cadres en production, et autorise les services utilisés", () => {
    const csp = construireCsp({ supabaseUrl: "https://abcd.supabase.co" });
    expect(csp).not.toContain("unsafe-eval");
    expect(directive(csp, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive(csp, "object-src")).toBe("object-src 'none'");
    expect(directive(csp, "img-src")).toContain("https://*.tile.openstreetmap.org");
    expect(directive(csp, "connect-src")).toContain("https://nominatim.openstreetmap.org");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(csp).not.toContain("vercel.live");
  });

  it("assouplit seulement ce qu'il faut en développement et sur les aperçus Vercel", () => {
    const dev = construireCsp({ developpement: true });
    expect(directive(dev, "script-src")).toContain("'unsafe-eval'");
    expect(dev).not.toContain("upgrade-insecure-requests");
    const apercu = construireCsp({ apercuVercel: true });
    expect(directive(apercu, "script-src")).toContain("https://vercel.live");
    expect(directive(apercu, "frame-src")).toContain("https://vercel.live");
  });

  it("envoie les en-têtes attendus", () => {
    const cles = enTetesSecurite().map((e) => e.key);
    expect(cles).toEqual(
      expect.arrayContaining(["Content-Security-Policy", "X-Frame-Options", "X-Content-Type-Options", "Referrer-Policy", "Permissions-Policy", "Strict-Transport-Security"])
    );
  });
});
