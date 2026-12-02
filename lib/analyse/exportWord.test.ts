import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { Packer } from "docx";
import { analyserColonnes } from "./analyse";
import { genererRapport } from "./rapport";
import { construireRapportWord } from "./exportWord";

/** Texte brut du document Word (balises retirées). */
async function texteDocx(doc: ReturnType<typeof construireRapportWord>) {
  const zip = await JSZip.loadAsync(await Packer.toBuffer(doc));
  const xml = await zip.file("word/document.xml")!.async("string");
  return { texte: xml.replace(/<w:tab\/>/g, " ").replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "").replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"), fichiers: Object.keys(zip.files) };
}

function ventes() {
  const regions = ["Abidjan", "Bouaké", "Korhogo"];
  const corps: (string | number)[][] = [];
  for (let c = 0; c < 30; c++) {
    for (let k = 0; k <= c % 4; k++) {
      const mois = String(1 + ((c + 3 * k) % 6)).padStart(2, "0");
      corps.push([`C${c}`, `2025-${mois}-1${k}`, regions[c % 3], 1000 * (1 + (c % 3)) + 37 * k]);
    }
  }
  return { entetes: ["Client", "Date", "Region", "Montant"], corps };
}

describe("rapport Word", () => {
  it("suit les étapes de la page Analyse, avec un sommaire en couverture", async () => {
    const { entetes, corps } = ventes();
    const analyse = analyserColonnes(entetes, corps, entetes);
    const doc = construireRapportWord({
      nomProjet: "ventes.csv",
      entetes,
      corps,
      analyse,
      rapport: genererRapport(analyse),
      date: new Date(2025, 10, 17),
      images: [{ titre: "Montant par région", png: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), largeur: 1000, hauteur: 560, commentaire: "Abidjan en tête." }],
    });
    const { texte, fichiers } = await texteDocx(doc);
    expect(texte).toContain("Rapport d'analyse");
    expect(texte).toContain("17 novembre 2025, généré avec DATENZA");
    // Titres des étapes, dans l'ordre de l'application (une fois au sommaire, une fois en titre)
    const etapes = ["1. Données", "2. Synthèse", "3. Statistiques", "4. Graphiques", "5. Approfondir"];
    const titres = [...texte.matchAll(/^(\d\. [A-ZÉ][a-zéè]+)$/gm)].map((m) => m[1]);
    expect(titres).toEqual(etapes);
    for (const e of etapes) expect(texte).toContain(`${e}  `); // sommaire : titre suivi du résumé
    expect(texte).toEqual(expect.stringContaining("Indicateurs chiffrés"));
    expect(texte).toContain("Analyses métier");
    expect(texte).toContain("Tests statistiques");
    expect(texte).toMatch(/des « Client » \(\d+ sur 30\) font 80 % de « Montant »/);
    expect(texte).toMatch(/« Montant » en (hausse|baisse) de [\d,]+ % par rapport à mai 2025, surtout du fait de « (Abidjan|Bouaké|Korhogo) »/);
    expect(texte).toContain("Segments clients (RFM)");
    expect(texte).toContain("Montant selon Region");
    expect(texte).toContain("Abidjan en tête.");
    expect(texte).toContain("Annexe : note de méthode");
    expect(fichiers.some((f) => f.startsWith("word/media/"))).toBe(true);
  });

  it("reste valide sur un fichier sans date ni catégorie", async () => {
    const corps = Array.from({ length: 12 }, (_, i) => [i, i * 2]);
    const analyse = analyserColonnes(["A", "B"], corps, ["A", "B"]);
    const { texte } = await texteDocx(construireRapportWord({ nomProjet: "mesures", entetes: ["A", "B"], corps, analyse, rapport: [] }));
    expect(texte).toMatch(/^1\. Données$/m);
    expect(texte).not.toMatch(/^5\. Approfondir$/m);
    expect(texte).not.toContain("Analyses métier");
    expect(texte).not.toContain("Tests statistiques");
  });

  it("ne répète pas dans la synthèse ce que l'étape Statistiques détaille", async () => {
    const { entetes, corps } = ventes();
    const analyse = analyserColonnes(entetes, corps, entetes);
    const rapport = genererRapport(analyse);
    const { texte } = await texteDocx(construireRapportWord({ nomProjet: "v", entetes, corps, analyse, rapport }));
    const synthese = texte.slice(texte.search(/^2\. Synthèse$/m), texte.search(/^3\. Statistiques$/m));
    for (const b of rapport.filter((x) => x.type === "numerique" || x.type === "correlation" || x.type === "test")) {
      expect(synthese).not.toContain(b.texte.replace(/'/g, "'"));
    }
  });
});
