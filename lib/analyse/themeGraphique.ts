// lib/analyse/themeGraphique.ts — couleurs des graphiques, au même endroit pour l'écran, les images et les exports.
//
// Palette catégorielle validée (lisible par les daltoniens, contraste vérifié) : l'ordre des couleurs fait partie de
// la validation, on les attribue donc toujours dans cet ordre, sans en inventer de nouvelles. Au-delà de 8 séries,
// le reste est regroupé dans « Autres ». Le mode sombre utilise les mêmes teintes, ajustées pour un fond foncé.

/** Couleurs des séries, mode clair (ordre fixe). */
export const PALETTE_SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"] as const;

/** Les mêmes teintes, ajustées pour un fond sombre. */
const PALETTE_SERIES_SOMBRE = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"] as const;

/** Couleur principale : une seule série (barres, courbe, histogramme). */
export const COULEUR_PRINCIPALE = PALETTE_SERIES[0];
/** « Autres » et éléments secondaires : gris neutre, jamais une couleur de série. */
export const COULEUR_AUTRES = "#a3acb9";
/** Droite de tendance, repères. */
export const COULEUR_REPERE = "#5b6472";

/** Couleur de la série n (ordre fixe ; au-delà de la palette, le gris « Autres »). */
export const couleurSerie = (i: number): string => PALETTE_SERIES[i] ?? COULEUR_AUTRES;

/** Ajoute une transparence (0 à 1) à une couleur #rrggbb. */
export function avecOpacite(hex: string, opacite: number): string {
  const a = Math.round(Math.max(0, Math.min(1, opacite)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `${hex.slice(0, 7)}${a}`;
}

const VERS_SOMBRE = new Map<string, string>(PALETTE_SERIES.map((c, i) => [c, PALETTE_SERIES_SOMBRE[i]]));

/** Équivalent mode sombre d'une couleur de la palette (transparence conservée) ; les autres couleurs restent telles quelles. */
export function versSombre(couleur: string): string {
  if (typeof couleur !== "string" || !couleur.startsWith("#")) return couleur;
  const base = couleur.slice(0, 7).toLowerCase();
  const sombre = VERS_SOMBRE.get(base);
  return sombre ? sombre + couleur.slice(7) : couleur;
}

/** Encres et lignes des graphiques selon le thème (le texte ne prend jamais la couleur d'une série). */
export interface EncresGraphique {
  texte: string;
  texteSecondaire: string;
  grille: string;
  surface: string;
}

export const ENCRES_CLAIR: EncresGraphique = { texte: "#1e293b", texteSecondaire: "#5b6472", grille: "#e7eaf0", surface: "#ffffff" };
export const ENCRES_SOMBRE: EncresGraphique = { texte: "#e2e8f0", texteSecondaire: "#94a3b8", grille: "#273244", surface: "#0f172a" };

/** Vrai quand l'application est affichée en mode sombre. */
export function themeSombreActif(): boolean {
  return typeof document !== "undefined" && document.documentElement.classList.contains("dark");
}
