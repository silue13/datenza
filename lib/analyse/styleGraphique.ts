// lib/analyse/styleGraphique.ts — dessin des graphiques (habillage des données et options Chart.js), partagé par
// l'écran, le bouton « Image » et les exports PowerPoint et Word : un graphique exporté est celui de l'écran.
import type { ActiveElement, ChartData, ChartDataset, ChartEvent, ChartOptions, Plugin, TooltipItem } from "chart.js";
import type { Context as ContexteEtiquette } from "chartjs-plugin-datalabels";
import type { GraphiqueEpingle, TypeGraphique } from "../../app/context/DataContext";
import { formaterCompact, formaterComplet } from "./graphique";
import {
  COULEUR_AUTRES,
  COULEUR_REPERE,
  ENCRES_CLAIR,
  ENCRES_SOMBRE,
  avecOpacite,
  couleurSerie,
  themeSombreActif,
  versSombre,
} from "./themeGraphique";

export const estCirculaire = (type: TypeGraphique) => type === "Camembert" || type === "Anneau";

// Options Chart.js adaptées à chaque type de graphique :
// - barres et aires : l'axe des valeurs part de zéro (une barre tronquée fausse la comparaison) ;
// - camembert / anneau : aucun axe, part en % sur chaque secteur, légende à droite ;
// - axes en notation compacte (1,2 M), infobulles avec la valeur complète ;
// - étiquettes de valeurs affichées quand le graphique reste lisible (12 points au plus).
export type TypeCartesienOuCirculaire = "bar" | "line" | "pie" | "doughnut";

// Habillage d'affichage, calculé une fois par graphique et par thème : la même copie est réutilisée à chaque rendu
// (une nouvelle copie relancerait l'animation). Les données enregistrées, le PowerPoint et le PDF gardent leurs couleurs.
const habillagesAffichage = { clair: new WeakMap<GraphiqueEpingle, unknown>(), sombre: new WeakMap<GraphiqueEpingle, unknown>() };

type JeuAffiche = Record<string, unknown> & { data: (number | null)[]; type?: string; fill?: unknown; backgroundColor?: unknown; borderColor?: unknown };

/** Dégradé vertical sous une courbe : la couleur de la série, de 22 % en haut à transparent en bas. */
function degradeSousCourbe(couleur: string) {
  return (ctx: { chart: { ctx: CanvasRenderingContext2D; chartArea?: { top: number; bottom: number } } }) => {
    const zone = ctx.chart.chartArea;
    if (!zone) return avecOpacite(couleur, 0.12);
    const d = ctx.chart.ctx.createLinearGradient(0, zone.top, 0, zone.bottom);
    d.addColorStop(0, avecOpacite(couleur, 0.22));
    d.addColorStop(1, avecOpacite(couleur, 0));
    return d;
  };
}

export function donneesGraphique<T extends TypeCartesienOuCirculaire>(g: GraphiqueEpingle, sombre: boolean = themeSombreActif()): ChartData<T> {
  const cache = habillagesAffichage[sombre ? "sombre" : "clair"];
  const deja = cache.get(g);
  if (deja) return deja as ChartData<T>;

  const encres = sombre ? ENCRES_SOMBRE : ENCRES_CLAIR;
  const teinte = (c: unknown): unknown =>
    Array.isArray(c) ? c.map(teinte) : typeof c === "string" ? (c.toLowerCase() === "#ffffff" ? encres.surface : sombre ? versSombre(c) : c) : c;
  const circulaire = estCirculaire(g.type);
  const nbSeries = (g.datasets || []).length;
  const nbPoints = g.labels?.length || 0;

  const datasets = (g.datasets as unknown as JeuAffiche[]).map((d) => {
    const jeu: JeuAffiche = { ...d, backgroundColor: teinte(d.backgroundColor), borderColor: teinte(d.borderColor) };
    if (circulaire) return { ...jeu, borderWidth: 2, hoverOffset: 6 };
    const enLigne = d.type === "line" || ((g.type === "Courbe" || g.type === "Aires") && d.type !== "bar");
    if (enLigne) {
      const couleur = String(jeu.borderColor);
      // Une seule courbe : dégradé dessous ; plusieurs : lignes seules (les aires se masqueraient entre elles), sauf « Aires »
      const remplir = g.type === "Aires" || (nbSeries === 1 && d.fill !== false);
      return {
        ...jeu,
        borderWidth: 2,
        tension: 0.35,
        cubicInterpolationMode: "monotone",
        fill: remplir ? "origin" : false,
        backgroundColor: remplir ? degradeSousCourbe(couleur) : couleur,
        pointBackgroundColor: couleur,
        pointBorderColor: encres.surface,
        pointBorderWidth: 2,
        pointRadius: nbPoints > 24 ? 0 : 3.5,
        pointHoverRadius: 5,
      };
    }
    // Barres : bout arrondi, base droite, fine séparation entre barres empilées
    return { ...jeu, borderRadius: g.empile ? 0 : 4, borderSkipped: "start", borderWidth: g.empile ? { top: 2 } : 0, borderColor: g.empile ? encres.surface : jeu.borderColor };
  });

  const habille = { ...g, datasets } as unknown as ChartData<T>;
  cache.set(g, habille);
  return habille;
}

/** Total affiché au centre d'un anneau (comme dans les tableaux de bord professionnels). */
/** Plugin du total au centre ; `sombre` imposé pour une image (sinon le thème affiché est lu au moment du dessin). */
export function creerTotalAuCentre(sombre?: boolean): Plugin<"doughnut"> {
  return {
  id: "datenzaTotalCentre",
  afterDraw(chart) {
    if (!chart.chartArea) return;
    const valeurs = (chart.data.datasets[0]?.data ?? []) as (number | null)[];
    const total = valeurs.reduce<number>((s, v) => s + (typeof v === "number" ? v : 0), 0);
    if (!total) return;
    const { left, right, top, bottom } = chart.chartArea;
    const x = (left + right) / 2;
    const y = (top + bottom) / 2;
    const encres = (sombre ?? themeSombreActif()) ? ENCRES_SOMBRE : ENCRES_CLAIR;
    const c = chart.ctx;
    c.save();
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = encres.texte;
    c.font = "700 20px Inter, system-ui, sans-serif";
    c.fillText(formaterCompact(total), x, y - 7);
    c.fillStyle = encres.texteSecondaire;
    c.font = "500 11px Inter, system-ui, sans-serif";
    c.fillText("Total", x, y + 12);
    c.restore();
  },
  };
}

/** Total au centre des anneaux affichés à l'écran. */
export const TOTAL_AU_CENTRE = creerTotalAuCentre();

/** Contexte de dessin : thème et largeur (une image d'export est toujours claire et large). */
export interface ContexteDessin {
  sombre?: boolean;
  etroit?: boolean;
}

export function creerOptionsChart<T extends TypeCartesienOuCirculaire>(
  g: GraphiqueEpingle,
  nbPoints: number,
  onSelection?: (index: number) => void,
  contexte: ContexteDessin = {}
): ChartOptions<T> {
  const circulaire = estCirculaire(g.type);
  const horizontal = !!g.horizontal && g.type === "Barres";
  const empile = !!g.empile && !circulaire;
  const cliquable = !!onSelection && (g.filtresClic ?? []).some(Boolean);
  // Sur téléphone, une légende à droite écrase le camembert : on la place dessous
  const ecranEtroit = contexte.etroit ?? (typeof window !== "undefined" && window.innerWidth < 640);
  const multi = (g.datasets || []).length > 1;
  const valeurs = (g.datasets?.[0]?.data ?? []) as (number | null)[];
  const total = valeurs.reduce<number>((s, v) => s + Math.abs(v ?? 0), 0);
  const pourcent = (v: number) => `${formaterComplet(Math.round((1000 * Math.abs(v)) / total) / 10)} %`;
  const encres = (contexte.sombre ?? themeSombreActif()) ? ENCRES_SOMBRE : ENCRES_CLAIR;
  const toutesValeurs = (g.datasets || []).flatMap((d) => (d.data as (number | null)[]).filter((x): x is number => typeof x === "number"));
  const minDonnees = toutesValeurs.length ? Math.min(...toutesValeurs) : 0;
  const maxDonnees = toutesValeurs.length ? Math.max(...toutesValeurs) : 0;
  const enLigne = g.type === "Courbe" || g.type === "Aires";
  // Courbe : seules la dernière valeur et la plus haute sont écrites (une valeur sur chaque point serait illisible)
  const indexMax = valeurs.reduce<number>((m, v, i) => (v !== null && (valeurs[m] === null || v > (valeurs[m] ?? -Infinity)) ? i : m), 0);
  const indexDernier = valeurs.reduce<number>((m, v, i) => (v !== null ? i : m), -1);
  const etiqueterBarres = !multi && !enLigne && (horizontal ? nbPoints <= 20 : nbPoints <= 12);

  const commun = {
    responsive: true,
    maintainAspectRatio: false,
    indexAxis: horizontal ? ("y" as const) : ("x" as const),
    interaction: { mode: circulaire ? ("nearest" as const) : ("index" as const), intersect: circulaire, axis: horizontal ? ("y" as const) : ("x" as const) },
    // Filtrage croisé : un clic sur une barre, un point ou un secteur filtre tous les graphiques
    onClick: (_evt: ChartEvent, elements: ActiveElement[]) => {
      if (cliquable && elements.length && g.filtresClic?.[elements[0].index]) onSelection!(elements[0].index);
    },
    onHover: (evt: ChartEvent, elements: ActiveElement[]) => {
      const cible = evt?.native?.target as HTMLElement | undefined;
      if (cible) cible.style.cursor = cliquable && elements.length && g.filtresClic?.[elements[0].index] ? "pointer" : "default";
    },
    elements: { line: { tension: 0.35 }, point: { hoverRadius: 5 } },
    // Place pour les valeurs écrites : au-dessus des courbes, au bout des barres horizontales, à droite du dernier point
    layout: { padding: { top: enLigne ? 20 : 8, right: horizontal ? 40 : enLigne ? 34 : 8 } },
    // Quelques barres ne s'étalent plus sur toute la largeur de l'écran ; celles d'un histogramme se touchent presque
    datasets: {
      bar: g.type === "Histogramme" ? { categoryPercentage: 1, barPercentage: 0.96 } : { maxBarThickness: horizontal ? 22 : 36, categoryPercentage: 0.72, barPercentage: 0.88 },
    },
    plugins: {
      legend: {
        display: circulaire || multi,
        position: circulaire ? (ecranEtroit ? ("bottom" as const) : ("right" as const)) : ("top" as const),
        align: circulaire ? ("center" as const) : ("start" as const),
        labels: {
          boxWidth: 8,
          boxHeight: 8,
          usePointStyle: true,
          pointStyle: "circle" as const,
          padding: 14,
          color: encres.texte,
          font: { size: 11, weight: 500 as const },
        },
      },
      datalabels: circulaire
        ? {
            display: (ctx: ContexteEtiquette) => total > 0 && Math.abs(Number(ctx.dataset.data[ctx.dataIndex] ?? 0)) / total >= 0.04,
            color: "#ffffff",
            font: { size: 11, weight: 600 as const },
            formatter: (v: number | null) => (v === null || !total ? "" : pourcent(v)),
          }
        : enLigne && !multi
          ? {
              display: (ctx: ContexteEtiquette) => ctx.dataIndex === indexDernier || (ctx.dataIndex === indexMax && indexMax !== indexDernier),
              anchor: "end" as const,
              align: "top" as const,
              offset: 4,
              clamp: true,
              color: encres.texte,
              font: { size: 11, weight: 600 as const },
              formatter: (v: number | null) => (v === null ? "" : formaterCompact(v)),
            }
          : {
              display: etiqueterBarres ? ("auto" as const) : false,
              anchor: "end" as const,
              align: horizontal ? ("right" as const) : ("end" as const),
              offset: 3,
              clamp: true,
              color: encres.texte,
              font: { size: 11, weight: 600 as const },
              formatter: (v: number | null) => (v === null ? "" : formaterCompact(v)),
            },
      tooltip: {
        enabled: true,
        backgroundColor: "#0f172a",
        titleColor: "#f8fafc",
        bodyColor: "#e2e8f0",
        borderColor: "#334155",
        borderWidth: 1,
        padding: 10,
        cornerRadius: 8,
        boxPadding: 4,
        usePointStyle: true,
        titleFont: { size: 12, weight: 600 as const },
        bodyFont: { size: 12 },
        callbacks: {
          label: (ctx: TooltipItem<TypeCartesienOuCirculaire>) => {
            // Camembert : un nombre ; barres et courbes : un point { x, y }
            const p = ctx.parsed as number | { x: number; y: number } | null;
            const v: number | null | undefined = typeof p === "number" ? p : horizontal ? p?.x : p?.y;
            if (v === null || v === undefined || Number.isNaN(v)) return `${ctx.dataset.label ?? ""} : aucune donnée`;
            const nom = circulaire ? ctx.label : ctx.dataset.label;
            return `${nom} : ${formaterComplet(v)}${circulaire && total ? ` (${pourcent(v)})` : ""}`;
          },
        },
      },
    },
  };

  // Options construites ci-dessus, communes aux quatre types : on les annonce pour le type demandé
  if (circulaire) return commun as unknown as ChartOptions<T>;

  const titreAxe = (texte?: string) => ({ display: !!texte, text: texte ?? "", color: encres.texteSecondaire, font: { size: 11, weight: 500 as const } });
  const axeValeurs = {
    title: titreAxe(g.axes?.y),
    // Courbe : départ à zéro quand les valeurs sont positives et pas trop resserrées (sinon l'axe descendrait sous zéro)
    beginAtZero: g.type !== "Courbe" || empile || (minDonnees >= 0 && minDonnees <= maxDonnees / 2),
    stacked: empile,
    grid: { color: encres.grille, lineWidth: 1, drawTicks: false },
    border: { display: false },
    ticks: { color: encres.texteSecondaire, font: { size: 11 }, padding: 8, maxTicksLimit: 6, callback: (v: number | string) => formaterCompact(Number(v)) },
    grace: "10%",
  };
  const axeCategories = {
    title: titreAxe(g.axes?.x),
    stacked: empile,
    grid: { display: false },
    border: { display: !horizontal, color: encres.grille },
    ticks: {
      color: horizontal ? encres.texte : encres.texteSecondaire,
      font: { size: 11 },
      padding: 6,
      // Dates et libellés à plat : on en saute quelques-uns plutôt que de les incliner
      maxRotation: 0,
      minRotation: 0,
      autoSkip: !horizontal,
      autoSkipPadding: 12,
    },
  };

  // Graphique combiné à deux échelles : l'axe de droite porte la courbe et ne trace pas de seconde grille
  const deuxAxes = g.type === "Combine" && (g.datasets || []).some((d) => d.yAxisID === "y1");
  const axeDroite = { ...axeValeurs, title: titreAxe(g.axes?.y2), position: "right" as const, grid: { drawOnChartArea: false } };

  return {
    ...commun,
    scales: horizontal
      ? { x: axeValeurs, y: axeCategories }
      : { y: axeValeurs, x: axeCategories, ...(deuxAxes ? { y1: axeDroite } : {}) },
  } as unknown as ChartOptions<T>;
}

/** Données Chart.js d'un nuage de points : une série par catégorie, puis la droite de tendance. */
type Point = { x: number; y: number };

export function donneesNuage(g: GraphiqueEpingle): ChartData<"scatter", Point[]> {
  const n = g.nuage;
  if (!n) return { datasets: [] };
  const dense = n.series.reduce((t, s) => t + s.points.length, 0) > 400;
  // Les points d'une série, puis la droite de tendance tracée en ligne par-dessus le nuage
  const datasets: ChartDataset<"scatter" | "line", Point[]>[] = n.series.map((s, i) => {
    const couleur = /^Autres \(\d+\)$/.test(s.nom) ? COULEUR_AUTRES : couleurSerie(i);
    return {
      label: s.nom || g.axes?.y || "Lignes",
      data: s.points,
      backgroundColor: `${couleur}${dense ? "80" : "b3"}`,
      borderColor: "#ffffff",
      borderWidth: dense ? 0 : 1,
      pointRadius: dense ? 3 : 4.5,
      pointHoverRadius: 7,
    };
  });
  if (n.droite) {
    datasets.push({
      type: "line",
      label: "Droite de tendance",
      data: [
        { x: n.droite.x1, y: n.droite.y1 },
        { x: n.droite.x2, y: n.droite.y2 },
      ],
      borderColor: COULEUR_REPERE,
      backgroundColor: COULEUR_REPERE,
      borderWidth: 2,
      borderDash: [6, 4],
      pointRadius: 0,
      pointHoverRadius: 0,
      pointHitRadius: 0,
      pointStyle: "line",
    });
  }
  return { datasets: datasets as ChartDataset<"scatter", Point[]>[] };
}

export function creerOptionsNuage(g: GraphiqueEpingle, sombre: boolean = themeSombreActif()): ChartOptions<"scatter"> {
  const encresNuage = sombre ? ENCRES_SOMBRE : ENCRES_CLAIR;
  const axe = (texte?: string) => ({
    type: "linear" as const,
    title: { display: !!texte, text: texte ?? "", color: encresNuage.texteSecondaire, font: { size: 11, weight: 500 as const } },
    grid: { color: encresNuage.grille },
    border: { display: false },
    ticks: { color: encresNuage.texteSecondaire, font: { size: 11 }, callback: (v: number | string) => formaterCompact(Number(v)) },
  });
  return {
    responsive: true,
    maintainAspectRatio: false,
    // Des milliers de points : pas d'animation, l'affichage reste immédiat
    animation: false,
    interaction: { mode: "nearest" as const, intersect: true },
    plugins: {
      legend: {
        display: (g.nuage?.series.length ?? 0) > 1 || !!g.nuage?.droite,
        position: "top" as const,
        labels: { boxWidth: 8, boxHeight: 8, usePointStyle: true, pointStyle: "circle" as const, padding: 14, color: encresNuage.texte, font: { size: 11, weight: 500 as const } },
      },
      datalabels: { display: false },
      tooltip: {
        filter: (item: TooltipItem<"scatter">) => (item.dataset as { type?: string }).type !== "line",
        callbacks: {
          title: (items: TooltipItem<"scatter">[]) => (items[0]?.dataset?.label && (g.nuage?.series.length ?? 0) > 1 ? items[0].dataset.label : ""),
          label: (ctx: TooltipItem<"scatter">) => [`${g.axes?.x ?? "X"} : ${ctx.parsed.x === null ? "—" : formaterComplet(ctx.parsed.x)}`, `${g.axes?.y ?? "Y"} : ${ctx.parsed.y === null ? "—" : formaterComplet(ctx.parsed.y)}`],
        },
      },
    },
    scales: { x: axe(g.axes?.x), y: axe(g.axes?.y) },
  };
}


