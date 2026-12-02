import { describe, expect, it } from "vitest";
import { COULEUR_AUTRES, PALETTE_SERIES, avecOpacite, couleurSerie, versSombre } from "./themeGraphique";

describe("thème des graphiques", () => {
  it("attribue les couleurs dans un ordre fixe, puis le gris « Autres » au-delà de la palette", () => {
    expect(couleurSerie(0)).toBe(PALETTE_SERIES[0]);
    expect(couleurSerie(7)).toBe(PALETTE_SERIES[7]);
    expect(couleurSerie(8)).toBe(COULEUR_AUTRES);
  });
  it("ajoute une transparence et passe en mode sombre en la conservant", () => {
    expect(avecOpacite("#257de0", 0.5)).toBe("#257de080");
    expect(versSombre("#257de0")).toBe("#338ced");
    expect(versSombre("#257DE080")).toBe("#338ced80");
    expect(versSombre("#123456")).toBe("#123456");
  });
});
