// lib/analyse/etapes.ts — les étapes de l'analyse, partagées par la page Analyse et par tous les exports
// (PowerPoint, Word, Excel, PDF) : mêmes noms, même ordre, partout.

export interface Etape {
  id: string;
  titre: string;
  /** Ce qu'on fait à cette étape, en quelques mots. */
  resume: string;
}

export const ETAPES_ANALYSE: Etape[] = [
  { id: "donnees", titre: "Données", resume: "Vérifier et préparer" },
  { id: "synthese", titre: "Synthèse", resume: "L'essentiel" },
  { id: "statistiques", titre: "Statistiques", resume: "Colonnes, liens, tests" },
  { id: "graphiques", titre: "Graphiques", resume: "Visualiser, cartographier" },
  { id: "approfondir", titre: "Approfondir", resume: "Prévisions, croisements" },
  { id: "rapport", titre: "Rapport", resume: "Exporter" },
];

/** Les étapes qui ont un contenu dans un rapport exporté (la 6e, « Rapport », est l'export lui-même). */
export const ETAPES_RAPPORT = ETAPES_ANALYSE.filter((e) => e.id !== "rapport");

export type IdEtapeRapport = "donnees" | "synthese" | "statistiques" | "graphiques" | "approfondir";

/** Numéro (à partir de 1) et titre d'une étape : « 3. Statistiques ». */
export function titreEtape(id: IdEtapeRapport): string {
  const i = ETAPES_ANALYSE.findIndex((e) => e.id === id);
  return `${i + 1}. ${ETAPES_ANALYSE[i].titre}`;
}
