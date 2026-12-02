// lib/impression.ts — préparation de la page avant l'impression en PDF.
// Les blocs qui doivent se remettre en ordre avant l'impression (la carte, recadrée puis figée en image)
// écoutent l'évènement `AVANT_IMPRESSION` et confient à `attendre` la promesse de leur préparation.

export const AVANT_IMPRESSION = "datenza:avant-impression";

export interface DetailAvantImpression {
  attendre: (preparation: Promise<unknown>) => void;
}

/** Prévient les blocs concernés et attend qu'ils soient prêts, sans dépasser `delaiMax` millisecondes. */
export async function preparerImpression(delaiMax = 5000): Promise<void> {
  if (typeof window === "undefined") return;
  const racine = document.documentElement;
  // Met les blocs à leur taille imprimée (globals.css), même ceux d'une étape masquée à l'écran
  racine.classList.add("preparation-impression");
  try {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const preparations: Promise<unknown>[] = [];
    const detail: DetailAvantImpression = { attendre: (p) => preparations.push(p.catch(() => undefined)) };
    window.dispatchEvent(new CustomEvent<DetailAvantImpression>(AVANT_IMPRESSION, { detail }));
    if (preparations.length === 0) return;
    await Promise.race([Promise.all(preparations), new Promise((resolve) => setTimeout(resolve, delaiMax))]);
  } finally {
    racine.classList.remove("preparation-impression");
  }
}
