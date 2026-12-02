import { describe, expect, it } from "vitest";
import { enArrierePlan } from "./arrierePlan";

// Sous Node (tests, rendu serveur), il n'y a pas de Web Worker : le calcul se fait directement, avec le même résultat.
describe("calculs en arrière-plan (repli sans Web Worker)", () => {
  it("lit un fichier CSV", async () => {
    const octets = new TextEncoder().encode("Region;Ventes\nAbidjan;120\nBouaké;80\n");
    const t = await enArrierePlan({ type: "lire", nom: "v.csv", octets, format: "csv" });
    expect(t.entetes).toEqual(["Region", "Ventes"]);
    expect(t.corps).toHaveLength(2);
  });

  it("analyse les colonnes", async () => {
    const r = await enArrierePlan({ type: "analyser", entetes: ["Region", "Ventes"], corps: [["Abidjan", 120], ["Bouaké", 80], ["Korhogo", 40]], choisies: ["Region", "Ventes"] });
    expect(r.statistiques.Ventes.type).toBe("numerique");
  });

  it("renvoie l'erreur de lecture avec son message", async () => {
    await expect(enArrierePlan({ type: "lire", nom: "vide.csv", octets: new Uint8Array(), format: "csv" })).rejects.toThrow(/vide/);
  });
});
