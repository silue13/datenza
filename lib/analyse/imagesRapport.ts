/**
 * Images des graphiques pour les exports (PowerPoint, Word), dessinées hors écran avec exactement le même habillage
 * et les mêmes réglages que l'écran (lib/analyse/styleGraphique.ts) : couleurs, valeurs écrites, dégradés, total
 * au centre des anneaux. Toujours en thème clair, sur fond blanc, en haute résolution. Navigateur uniquement.
 * Les cartes géographiques et les radars ne sont pas reproduits ici.
 */
import type { GraphiqueEpingle } from "../../app/context/DataContext";
import type { ImageRapport } from "./exportWord";
import { creerOptionsChart, creerOptionsNuage, creerTotalAuCentre, donneesGraphique, donneesNuage } from "./styleGraphique";

const RESOLUTION = 3;
const MAX_GRAPHIQUES = 10;

type TypeChart = "bar" | "line" | "pie" | "doughnut" | "scatter";

function typeChart(g: GraphiqueEpingle): TypeChart | null {
  switch (g.type) {
    case "Barres":
    case "Histogramme":
    case "Combine":
      return "bar";
    case "Courbe":
    case "Aires":
      return "line";
    case "Camembert":
      return "pie";
    case "Anneau":
      return "doughnut";
    case "Nuage":
      return g.nuage ? "scatter" : null;
    default:
      return null;
  }
}

function commentaire(g: GraphiqueEpingle): string | undefined {
  const premier = g.constats?.[0];
  if (premier) return `${premier.titre} : ${premier.texte}`;
  return g.interpretation?.split("\n").find((l) => l.trim().length > 20)?.trim();
}

export interface ImageGraphique {
  png: Uint8Array;
  /** « image/png;base64,… » : la forme attendue par PowerPoint (pptxgenjs). */
  base64: string;
  /** Taille d'affichage (pixels CSS) : l'image elle-même est trois fois plus fine. */
  largeur: number;
  hauteur: number;
}

/** Hauteur adaptée : un classement horizontal grandit avec le nombre de barres. */
export function hauteurPour(g: GraphiqueEpingle, hauteurBase: number): number {
  const n = g.labels?.length || 0;
  return g.horizontal && g.type === "Barres" ? Math.max(hauteurBase, Math.min(900, n * 28 + 60)) : hauteurBase;
}

/** Dessine un graphique comme à l'écran et renvoie son image PNG ; null si ce type n'est pas reproductible. */
export async function rendreImageGraphique(g: GraphiqueEpingle, largeur: number, hauteur: number): Promise<ImageGraphique | null> {
  const type = typeChart(g);
  if (!type) return null;
  const [{ default: Chart }, { default: Etiquettes }] = await Promise.all([import("chart.js/auto"), import("chartjs-plugin-datalabels")]);

  const canvas = document.createElement("canvas");
  canvas.width = largeur;
  canvas.height = hauteur;
  const nbPoints = g.type === "Nuage" ? Math.min(1, g.nuage?.nbPoints ?? 0) : g.labels?.length || 0;
  const options =
    type === "scatter"
      ? creerOptionsNuage(g, false)
      : { ...creerOptionsChart(g, nbPoints, undefined, { sombre: false, etroit: false }), ...(type === "doughnut" ? { cutout: "64%" } : {}) };
  const data = type === "scatter" ? donneesNuage(g) : donneesGraphique(g, false);

  // Seule la destruction est utilisée : un type minimal évite les incompatibilités entre versions des types de Chart.js
  let graphique: { destroy: () => void } | null = null;
  try {
    graphique = new Chart(canvas, {
      type,
      data: data as never,
      options: { ...(options as object), responsive: false, maintainAspectRatio: false, animation: false, devicePixelRatio: RESOLUTION } as never,
      plugins: [
        Etiquettes,
        ...(type === "doughnut" ? [creerTotalAuCentre(false)] : []),
        {
          id: "fondBlanc",
          beforeDraw: (c: { ctx: CanvasRenderingContext2D; width: number; height: number }) => {
            c.ctx.save();
            c.ctx.fillStyle = "#ffffff";
            c.ctx.fillRect(0, 0, c.width, c.height);
            c.ctx.restore();
          },
        },
      ] as never,
    });
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"));
    if (!blob) return null;
    const png = new Uint8Array(await blob.arrayBuffer());
    let binaire = "";
    for (let i = 0; i < png.length; i += 0x8000) binaire += String.fromCharCode(...png.subarray(i, i + 0x8000));
    return { png, base64: `image/png;base64,${btoa(binaire)}`, largeur, hauteur };
  } catch {
    // Un graphique impossible à reproduire ne doit pas empêcher l'export : l'appelant garde sa solution de repli
    return null;
  } finally {
    graphique?.destroy();
  }
}

/** Images du rapport Word : largeur d'une page, mêmes graphiques que l'écran. */
export async function rendreGraphiques(graphiques: GraphiqueEpingle[]): Promise<ImageRapport[]> {
  const images: ImageRapport[] = [];
  for (const g of graphiques) {
    if (images.length >= MAX_GRAPHIQUES) break;
    const image = await rendreImageGraphique(g, 640, hauteurPour(g, 360));
    if (image) images.push({ titre: g.titre, png: image.png, largeur: image.largeur, hauteur: image.hauteur, commentaire: commentaire(g) });
  }
  return images;
}
