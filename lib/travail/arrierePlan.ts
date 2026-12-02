// lib/travail/arrierePlan.ts — lance un calcul lourd dans le Web Worker, ou directement si c'est impossible.
//
// Le worker est créé une seule fois puis réutilisé. Sans worker (rendu serveur, tests, ancien navigateur,
// worker qui ne démarre pas), le calcul se fait comme avant sur la page : le résultat est le même, seule la
// fluidité change. Une erreur de calcul (fichier illisible…) est renvoyée telle quelle, avec son message.
import { executerTache, type ResultatTache, type Tache } from "./taches";

type Reponse = { id: number; ok: true; resultat: unknown } | { id: number; ok: false; message: string };

let worker: Worker | null = null;
let workerIndisponible = false;
let prochainId = 1;
const enAttente = new Map<number, { resoudre: (v: unknown) => void; rejeter: (e: Error) => void; tache: Tache }>();

function obtenirWorker(): Worker | null {
  if (workerIndisponible || typeof window === "undefined" || typeof Worker === "undefined") return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL("./calculs.worker.ts", import.meta.url), { type: "module" });
  } catch {
    workerIndisponible = true;
    return null;
  }
  worker.onmessage = (e: MessageEvent<Reponse>) => {
    const attente = enAttente.get(e.data.id);
    if (!attente) return;
    enAttente.delete(e.data.id);
    if (e.data.ok) attente.resoudre(e.data.resultat);
    else attente.rejeter(new Error(e.data.message));
  };
  // Le worker n'a pas pu se charger ou a planté : on bascule définitivement sur le calcul direct
  worker.onerror = (e) => {
    e.preventDefault?.();
    workerIndisponible = true;
    worker?.terminate();
    worker = null;
    const taches = [...enAttente.values()];
    enAttente.clear();
    for (const t of taches) {
      try {
        t.resoudre(executerTache(t.tache));
      } catch (err) {
        t.rejeter(err instanceof Error ? err : new Error("Erreur de calcul."));
      }
    }
  };
  return worker;
}

/** Exécute la tâche en arrière-plan quand c'est possible. */
export function enArrierePlan<T extends Tache>(tache: T): Promise<ResultatTache<T>> {
  const w = obtenirWorker();
  if (!w) {
    try {
      return Promise.resolve(executerTache(tache));
    } catch (err) {
      return Promise.reject(err);
    }
  }
  const id = prochainId++;
  return new Promise((resoudre, rejeter) => {
    enAttente.set(id, { resoudre: resoudre as (v: unknown) => void, rejeter, tache });
    w.postMessage({ id, tache });
  });
}
