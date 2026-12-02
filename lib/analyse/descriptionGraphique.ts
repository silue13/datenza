// lib/analyse/descriptionGraphique.ts — texte lu par les lecteurs d'écran à la place d'un graphique.
// Un graphique est dessiné dans un <canvas>, invisible pour un lecteur d'écran : ce résumé dit ce qu'il montre.
import { formaterComplet } from "./graphique";

export interface SerieDecrite {
  nom: string;
  valeurs: (number | null | undefined)[];
}

const NATURE: Record<string, string> = {
  Barres: "en barres",
  Courbe: "en courbe",
  Aires: "en aires",
  Camembert: "en camembert",
  Anneau: "en anneau",
  Combine: "combiné barres et courbe",
  Histogramme: "histogramme",
  Nuage: "nuage de points",
  Carte: "carte",
};

/**
 * « Graphique en barres : Ventes par région. 6 valeurs. Ventes : la plus haute Abidjan (120), la plus basse Korhogo (40). »
 * Au plus trois séries décrites, pour rester lisible à l'oral.
 */
export function decrireGraphique(titre: string, type: string, libelles: string[], series: SerieDecrite[]): string {
  const nature = NATURE[type] ? `Graphique ${NATURE[type]}` : "Graphique";
  const morceaux = [`${nature} : ${titre.trim() || "sans titre"}.`];
  if (libelles.length) morceaux.push(`${libelles.length} valeur${libelles.length > 1 ? "s" : ""}.`);
  for (const serie of series.slice(0, 3)) {
    let max = -1;
    let min = -1;
    serie.valeurs.forEach((v, i) => {
      if (typeof v !== "number" || !Number.isFinite(v)) return;
      if (max < 0 || v > (serie.valeurs[max] as number)) max = i;
      if (min < 0 || v < (serie.valeurs[min] as number)) min = i;
    });
    if (max < 0) continue;
    const point = (i: number) => `${libelles[i] ?? `point ${i + 1}`} (${formaterComplet(serie.valeurs[i] as number)})`;
    const nom = series.length > 1 || serie.nom ? `${serie.nom || "Série"} : ` : "";
    morceaux.push(max === min ? `${nom}${point(max)}.` : `${nom}la plus haute ${point(max)}, la plus basse ${point(min)}.`);
  }
  if (series.length > 3) morceaux.push(`${series.length - 3} autre${series.length - 3 > 1 ? "s" : ""} série${series.length - 3 > 1 ? "s" : ""} non décrite${series.length - 3 > 1 ? "s" : ""}.`);
  return morceaux.join(" ");
}
