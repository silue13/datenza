import { describe, expect, it } from "vitest";
import { decrireGraphique } from "./descriptionGraphique";

describe("description des graphiques pour les lecteurs d'écran", () => {
  it("donne le titre, le nombre de valeurs, la plus haute et la plus basse", () => {
    expect(decrireGraphique("Ventes par région", "Barres", ["Abidjan", "Bouaké", "Korhogo"], [{ nom: "Ventes", valeurs: [120, 80, 40] }])).toBe(
      "Graphique en barres : Ventes par région. 3 valeurs. Ventes : la plus haute Abidjan (120), la plus basse Korhogo (40).",
    );
  });

  it("ignore les valeurs absentes et gère une seule valeur", () => {
    expect(decrireGraphique("T", "Courbe", ["a", "b"], [{ nom: "", valeurs: [null, 5] }])).toBe("Graphique en courbe : T. 2 valeurs. b (5).");
  });

  it("limite la description à trois séries", () => {
    const series = ["A", "B", "C", "D", "E"].map((nom) => ({ nom, valeurs: [1, 2] }));
    const texte = decrireGraphique("T", "Barres", ["x", "y"], series);
    expect(texte).toContain("C : la plus haute y (2)");
    expect(texte).not.toContain("D :");
    expect(texte).toMatch(/2 autres séries non décrites\.$/);
  });
});
