// lib/travail/taches.ts — calculs lourds pouvant tourner en arrière-plan (Web Worker), sans rien qui touche à l'écran.
// Ce fichier est chargé à la fois par le worker et, en secours, directement par la page.
import { lireContenu } from "../import/lecture";
import type { FormatFichier } from "../import/source";
import { analyserColonnes } from "../analyse/analyse";
import type { Cellule } from "../analyse/utils";

export type Tache =
  | { type: "lire"; nom: string; octets: Uint8Array; format: FormatFichier }
  | { type: "analyser"; entetes: string[]; corps: Cellule[][]; choisies: string[] };

export type ResultatTache<T extends Tache> = T extends { type: "lire" }
  ? ReturnType<typeof lireContenu>
  : ReturnType<typeof analyserColonnes>;

export function executerTache<T extends Tache>(tache: T): ResultatTache<T> {
  switch (tache.type) {
    case "lire":
      return lireContenu(tache.nom, tache.octets, tache.format) as ResultatTache<T>;
    case "analyser":
      return analyserColonnes(tache.entetes, tache.corps, tache.choisies) as ResultatTache<T>;
  }
  throw new Error("Tâche inconnue");
}
