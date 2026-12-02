// lib/import/importer.ts — lecture d'un fichier déposé par l'utilisateur, en arrière-plan (Web Worker).
// Un classeur Excel de 100 000 lignes demande plusieurs secondes de calcul : la page reste fluide pendant ce temps.
import { enArrierePlan } from "../travail/arrierePlan";
import { formatDuNom } from "./lecture";
import type { TableauImporte } from "./tableau";

export { EXTENSIONS_ACCEPTEES } from "./lecture";

/** Lit un fichier et renvoie un tableau propre, quel que soit son format. */
export async function lireFichier(fichier: File): Promise<TableauImporte> {
  const octets = new Uint8Array(await fichier.arrayBuffer());
  return enArrierePlan({ type: "lire", nom: fichier.name, octets, format: formatDuNom(fichier.name) });
}
