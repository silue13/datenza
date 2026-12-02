// lib/analyse/impression.ts — prépare la page pour l'impression / l'export PDF du rapport.
//
// Deux défauts corrigés :
// 1. En mode sombre, le PDF sortait en cartes noires (encre gaspillée, texte peu lisible) : le rapport s'imprime
//    toujours en clair. On retire la classe « dark » le temps de l'impression.
// 2. Les graphiques Chart.js sortaient vides (prévisions, Pareto…) : à l'impression, le navigateur redimensionne les
//    canevas, ce qui les efface, et le nouveau dessin n'a pas lieu avant la capture. Chaque graphique est donc
//    redessiné aux couleurs claires puis figé en image juste avant l'impression ; le canevas est masqué à l'impression.
import { Chart } from "chart.js";
import { ENCRES_CLAIR, ENCRES_SOMBRE, PALETTE_SERIES, versSombre } from "./themeGraphique";

const CLASSE_IMAGE = "image-impression-graphique";
const CLASSE_CANEVAS = "canevas-masque-impression";
const CLASSE_PREPARATION = "preparation-impression";

/** Couleur sombre -> couleur claire (encres et palette), pour redessiner un graphique affiché en mode sombre. */
const VERS_CLAIR = new Map<string, string>([
  [ENCRES_SOMBRE.texte, ENCRES_CLAIR.texte],
  [ENCRES_SOMBRE.texteSecondaire, ENCRES_CLAIR.texteSecondaire],
  [ENCRES_SOMBRE.grille, ENCRES_CLAIR.grille],
  [ENCRES_SOMBRE.surface, ENCRES_CLAIR.surface],
  ...PALETTE_SERIES.map((c) => [versSombre(c).toLowerCase(), c] as [string, string]),
]);

function versClair(couleur: string): string {
  const base = couleur.slice(0, 7).toLowerCase();
  const clair = VERS_CLAIR.get(base);
  return clair ? clair + couleur.slice(7) : couleur;
}

type Restauration = () => void;

/** Remplace, dans un objet d'options ou de données, les couleurs sombres connues par leur équivalent clair. */
function eclaircir(objet: unknown, restaurations: Restauration[], vus = new WeakSet<object>(), profondeur = 0): void {
  if (!objet || typeof objet !== "object" || vus.has(objet) || profondeur > 8) return;
  vus.add(objet);
  const cible = objet as Record<string, unknown>;
  for (const cle of Object.keys(cible)) {
    // Les données elles-mêmes (des milliers de points) et les références au graphique n'ont pas de couleur
    if (cle === "data" && Array.isArray(cible[cle])) continue;
    if (cle === "chart" || cle === "_proxy" || cle.startsWith("$")) continue;
    let valeur: unknown;
    try {
      valeur = cible[cle];
    } catch {
      continue;
    }
    if (typeof valeur === "string" && valeur.startsWith("#")) {
      const clair = versClair(valeur);
      if (clair !== valeur) {
        cible[cle] = clair;
        restaurations.push(() => {
          cible[cle] = valeur;
        });
      }
    } else if (Array.isArray(valeur) && valeur.some((v) => typeof v === "string" && v.startsWith("#"))) {
      const clair = valeur.map((v) => (typeof v === "string" && v.startsWith("#") ? versClair(v) : v));
      cible[cle] = clair;
      restaurations.push(() => {
        cible[cle] = valeur;
      });
    } else if (valeur && typeof valeur === "object" && !(valeur instanceof HTMLElement)) {
      eclaircir(valeur, restaurations, vus, profondeur + 1);
    }
  }
}

let enCours: { etaitSombre: boolean; restaurations: Restauration[] } | null = null;

/**
 * Passe la page en clair et fige chaque graphique en image. Sans effet si la préparation est déjà faite
 * (le bouton « Imprimer » la lance avant window.print(), puis l'événement beforeprint la redemande).
 */
export function preparerImpression(): void {
  if (enCours || typeof document === "undefined") return;
  const racine = document.documentElement;
  const etaitSombre = racine.classList.contains("dark");
  const restaurations: Restauration[] = [];
  enCours = { etaitSombre, restaurations };

  if (etaitSombre) racine.classList.remove("dark");

  // Les étapes non ouvertes sont masquées à l'écran : leurs graphiques n'ont aucune taille (0 × 0) et sortaient
  // vides. On les affiche le temps de mesurer et de dessiner chaque graphique, sans que l'écran ait le temps de changer.
  racine.classList.add(CLASSE_PREPARATION);
  void racine.offsetHeight;

  document.querySelectorAll<HTMLCanvasElement>("canvas").forEach((canvas) => {
    const chart = Chart.getChart(canvas);
    if (!chart || !canvas.isConnected) return;
    try {
      chart.stop();
      // Capture en double résolution : l'image reste nette une fois agrandie à la largeur de la page
      const resolution = chart.options.devicePixelRatio;
      chart.options.devicePixelRatio = Math.max(2, window.devicePixelRatio || 1);
      restaurations.push(() => {
        chart.options.devicePixelRatio = resolution;
      });
      chart.resize();
      // Graphique toujours sans taille (bloc replié, onglet masqué) : une image vide n'apporterait rien
      if (!canvas.width || !canvas.height) return;
      if (etaitSombre) {
        eclaircir(chart.config.options, restaurations);
        eclaircir(chart.config.data?.datasets, restaurations);
      }
      // Dessin immédiat et complet : un graphique créé caché n'a jamais joué son animation d'apparition, et
      // update() confie parfois le dessin à la prochaine image d'animation, trop tard pour la capture
      chart.update("none");
      chart.draw();
      const image = document.createElement("img");
      image.src = chart.toBase64Image("image/png", 1);
      image.alt = canvas.getAttribute("aria-label") || "Graphique";
      image.className = CLASSE_IMAGE;
      canvas.classList.add(CLASSE_CANEVAS);
      canvas.insertAdjacentElement("afterend", image);
    } catch {
      /* graphique impossible à capturer : il reste tel quel */
    }
  });

  racine.classList.remove(CLASSE_PREPARATION);
}

/** Remet la page dans son état d'origine (thème, couleurs des graphiques, canevas visibles). */
export function terminerImpression(): void {
  if (!enCours || typeof document === "undefined") return;
  const { etaitSombre, restaurations } = enCours;
  enCours = null;

  document.querySelectorAll(`.${CLASSE_IMAGE}`).forEach((el) => el.remove());
  document.querySelectorAll(`.${CLASSE_CANEVAS}`).forEach((el) => el.classList.remove(CLASSE_CANEVAS));
  for (let i = restaurations.length - 1; i >= 0; i--) restaurations[i]();
  if (etaitSombre) document.documentElement.classList.add("dark");
  document.querySelectorAll<HTMLCanvasElement>("canvas").forEach((canvas) => {
    const chart = Chart.getChart(canvas);
    if (!chart) return;
    chart.resize();
    chart.update("none");
  });
}
