// lib/travail/calculs.worker.ts — fil d'exécution séparé : lecture des fichiers et analyse des colonnes.
// Pendant ce temps, la page reste fluide (défilement, boutons, animation de chargement).
import { executerTache, type Tache } from "./taches";

self.onmessage = (e: MessageEvent<{ id: number; tache: Tache }>) => {
  const { id, tache } = e.data;
  try {
    self.postMessage({ id, ok: true, resultat: executerTache(tache) });
  } catch (err) {
    self.postMessage({ id, ok: false, message: err instanceof Error ? err.message : "Erreur de calcul." });
  }
};
