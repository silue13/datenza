"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import dynamic from "next/dynamic";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import ModulePrevisions from "../components/ModulePrevisions";
import GraphiqueGenerateur from "../components/GraphiqueGenerateur";
import TableauCroiseDynamique from "../components/TableauCroiseDynamique";
import BarreOutilsDonnees from "../components/BarreOutilsDonnees";
import BandeauSource from "../components/BandeauSource";
import TestsStatistiques from "../components/TestsStatistiques";
import PanneauRecette from "../components/PanneauRecette";
import AnalysesMetier from "../components/AnalysesMetier";
import BlocSecurise from "../components/BlocSecurise";
import { ETAPES_ANALYSE, PanneauEtape, RailEtapes } from "../components/EtapesAnalyse";
import { estVersionPerimee, rechargerPourNouvelleVersion } from "../../lib/erreurs";
import { formaterP } from "../../lib/analyse/inference";
import { preparerImpression, terminerImpression } from "../../lib/analyse/impression";
import ModeleDonnees from "../components/ModeleDonnees";
import { exporterRapportPowerPoint, type BlocRapportExport, type DonneesExportPptx, type GraphiqueExport } from "../../lib/analyse/exportPptx";
import { exporterExcelExecutive } from "../../lib/analyse/exportExcel";
import { useData, type GraphiqueEpingle } from "../context/DataContext";
import {
  parseNombre,
  estValeurVide,
  arrondir,
  estColonneIdentifiant,
  estColonneTemporelle,
  type Cellule,
  percentile,
} from "../../lib/analyse/utils";
import { analyserColonnes } from "../../lib/analyse/analyse";
import { lireFournisseur } from "../../lib/prefs";
import Link from "next/link";
import BoutonSupprimerDonnees from "../components/BoutonSupprimerDonnees";
import {
  Presentation,
  Printer,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  BarChart3,
  TrendingUp,
  Database,
  PieChart,
  Scale,
  Lightbulb,
  ChevronDown,
  Link2,
  FileText,
  Sparkles,
  Loader2,
  RefreshCw,
  FlaskConical,
  Download,
  PenLine,
} from "lucide-react";
import { appelerIAEnFlux } from "../../lib/ia/appelIA";

// Import dynamique sans SSR pour éviter le conflit d'instance DOM de Leaflet
const CarteGeographique = dynamic(
  () => import("../components/CarteGeographique"),
  {
    ssr: false,
    loading: () => (
      <div className="h-96 w-full rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 animate-pulse flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
        Chargement de la carte géographique...
      </div>
    ),
  }
);

interface Cat {
  total: number;
  nbCategoriesDistinctes: number;
  topValeurs: { valeur: string; effectif: number; pourcentage: number }[];
}
interface Num {
  n: number;
  moyenne: number | null;
  mediane: number | null;
  min: number | null;
  max: number | null;
  atypiques: number;
}
interface Boo {
  vrai: number;
  faux: number;
}
interface Dat {
  n: number;
  min: string | null;
  max: string | null;
}
interface Ident {
  distincts: number;
  unicite: number;
}

const carteStyle =
  "bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm";
const fmt = (v: number | null | undefined) =>
  v === null || v === undefined || Number.isNaN(v) ? "—" : v.toLocaleString("fr-FR");

function nettoyerNomAffichage(nom?: string): string {
  if (!nom) return "";
  let s = String(nom).trim();
  s = s.replace(/\.(xlsx|xls|csv|json)/gi, "");
  s = s.replace(/RGPH\d{4}_region_/gi, "").replace(/rgph\d{4}_/gi, "");
  s = s.replace(/_sous_prefectures/gi, " (Sous-préf.)");
  s = s.replace(/taille_moyenne_menage/gi, "Taille moyenne ménage");
  s = s.replace(/rapport_masculinite/gi, "Rapport masculinité");
  s = s.replace(/population_totale/gi, "Population totale");
  s = s.replace(/sous_prefecture/gi, "Sous-préfecture");
  s = s.replace(/departement/gi, "Département");
  s = s.replace(/_/g, " ");
  s = s.replace(/([a-z])([A-Z])/g, "$1 $2").trim();
  // Majuscule après le nettoyage : couper le reste (.slice(1).trim()) mangeait l'espace de « 8 valeur(s)… »
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const H_CORR = ({ children }: { children?: ReactNode }) => (
  <h6 className="text-[11px] font-bold mt-2 mb-1 text-slate-900 dark:text-slate-100 uppercase tracking-wide">
    {children}
  </h6>
);

const MD_CORR: Components = {
  h1: H_CORR,
  h2: H_CORR,
  h3: H_CORR,
  h4: H_CORR,
  p: ({ children }) => <p className="my-1 leading-relaxed text-slate-700 dark:text-slate-300">{children}</p>,
  ul: ({ children }) => <ul className="list-disc pl-4 my-1 space-y-1 text-slate-700 dark:text-slate-300">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal pl-4 my-1 space-y-1 text-slate-700 dark:text-slate-300">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold text-slate-900 dark:text-white">{children}</strong>,
};

function calculerPearson(x: number[], y: number[]): number | null {
  const n = Math.min(x.length, y.length);
  // Moins de 5 paires : un coefficient n'a aucune valeur (2 points donnent toujours r = ±1)
  if (n < 5) return null;
  const moyX = x.reduce((a, b) => a + b, 0) / n;
  const moyY = y.reduce((a, b) => a + b, 0) / n;

  let num = 0;
  let denX = 0;
  let denY = 0;

  for (let i = 0; i < n; i++) {
    const dx = x[i] - moyX;
    const dy = y[i] - moyY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }

  const denom = Math.sqrt(denX * denY);
  // Colonne constante : la corrélation n'est pas définie (ce n'est pas « aucune liaison »)
  if (denom === 0) return null;
  const r = num / denom;
  return Math.round(Math.max(-1, Math.min(1, r)) * 100) / 100;
}

function calculerStatsComplet(nums: number[]) {
  if (!nums.length) {
    return { n: 0, moy: null, med: null, min: null, max: null, somme: 0, atypiques: 0 };
  }
  const tri = [...nums].sort((a, b) => a - b);
  const n = tri.length;
  const somme = tri.reduce((a, b) => a + b, 0);
  const moy = somme / n;
  const med = n % 2 === 1 ? tri[Math.floor(n / 2)] : (tri[n / 2 - 1] + tri[n / 2]) / 2;
  const min = tri[0];
  const max = tri[n - 1];

  // Mêmes quartiles (interpolés) que le reste de l'application
  const q1 = percentile(tri, 0.25);
  const q3 = percentile(tri, 0.75);
  const iqr = q3 - q1;
  const atypiques = iqr > 0 ? tri.filter((x) => x < q1 - 1.5 * iqr || x > q3 + 1.5 * iqr).length : 0;

  return {
    n,
    moy: arrondir(moy),
    med: arrondir(med),
    min: arrondir(min),
    max: arrondir(max),
    somme: arrondir(somme),
    atypiques,
  };
}

/**
 * Taux de remplissage arrondi à deux décimales, sans jamais afficher 100 % tant qu'une cellule est vide :
 * 8 cellules vides sur 52 696 donnaient « 100 % · aucune cellule vide » alors que la synthèse les signalait.
 */
function arrondirCompletude(pourcentage: number): number {
  if (pourcentage >= 100) return 100;
  return Math.min(99.99, Math.round(pourcentage * 100) / 100);
}

function expliquerCorrelationSimple(colA: string, colB: string, r: number): string {
  // Mots entiers : « Montant » ou « Quantité » contiennent « an » sans être des axes de temps
  const MOTS_TEMPS = ["annee", "annees", "date", "mois", "trimestre", "semaine", "exercice", "an", "periode", "indicateur"];
  const estTemps = (nom: string) =>
    nom.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).some((m) => MOTS_TEMPS.includes(m));

  if (Math.abs(r) >= 0.98 && !estTemps(colA) && !estTemps(colB)) {
    return `Liaison quasi parfaite : « ${colA} » et « ${colB} » varient ensemble. L'une est probablement une composante ou un calcul de l'autre ; ce n'est pas une découverte en soi.`;
  }

  if (estTemps(colA) || estTemps(colB)) {
    const colTemps = estTemps(colA) ? colA : colB;
    const colMesure = estTemps(colA) ? colB : colA;
    if (r >= 0.5) return `Tendance haussière : au fil de « ${colTemps} », « ${colMesure} » enregistre une croissance régulière.`;
    if (r <= -0.5) return `Tendance baissière : au fil de « ${colTemps} », « ${colMesure} » subit une érosion continue.`;
    return `Trajectoire neutre : « ${colMesure} » ne présente pas de dynamique linéaire nette au cours de « ${colTemps} ».`;
  }

  // Mêmes seuils que l'étiquette affichée sur la carte (« forte » dès 0,6)
  if (r >= 0.6) {
    return `Forte synergie directe : lorsque « ${colA} » augmente, « ${colB} » progresse presque proportionnellement.`;
  }
  if (r >= 0.3) {
    return `Liaison positive modérée : « ${colA} » et « ${colB} » ont tendance à évoluer dans la même direction.`;
  }
  if (r > -0.3) {
    return `Indépendance statistique : les variations de « ${colA} » n'ont pas d'impact linéaire perceptible sur « ${colB} ».`;
  }
  if (r > -0.6) {
    return `Liaison négative modérée : une hausse de « ${colA} » s'accompagne d'un recul de « ${colB} ».`;
  }
  return `Forte relation inverse : une progression de « ${colA} » entraîne une baisse systématique de « ${colB} ».`;
}

function expliquerEvolutionCorrelation(
  colA: string,
  colB: string,
  r1: number | null,
  r2: number | null,
  nom1: string,
  nom2: string
): { diagnostic: string; detail: string; alerte: boolean } {
  if (r1 === null || r2 === null) {
    return {
      diagnostic: "Données insuffisantes",
      detail: "Pas assez d'observations communes.",
      alerte: false,
    };
  }

  const diff = Math.round((r2 - r1) * 100) / 100;

  if ((r1 < -0.15 && r2 > 0.15) || (r1 > 0.15 && r2 < -0.15)) {
    return {
      diagnostic: "Inversion de dynamique",
      detail: `Liaison passée de ${r1} dans ${nom1} à ${r2 > 0 ? `+${r2}` : r2} dans ${nom2}.`,
      alerte: true,
    };
  }

  if (Math.abs(r1) >= 0.4 && Math.abs(r2) < 0.25) {
    return {
      diagnostic: "Découplage",
      detail: `Lien fort (${r1}) retombé à (${r2}). Les variables sont devenues indépendantes.`,
      alerte: false,
    };
  }

  if (Math.abs(r2) - Math.abs(r1) >= 0.25) {
    return {
      diagnostic: "Intensification",
      detail: `Lien nettement raffermi dans ${nom2}. Sensibilité accrue.`,
      alerte: false,
    };
  }

  if (Math.abs(diff) < 0.15) {
    return {
      diagnostic: "Comportement stable",
      detail: `Structure inchangée (variation marginale de ${diff >= 0 ? `+${diff}` : diff}).`,
      alerte: false,
    };
  }

  if (diff > 0) {
    return {
      diagnostic: "Gain de synergie",
      detail: `Coefficient gagne +${diff} points dans ${nom2}.`,
      alerte: false,
    };
  }

  return {
    diagnostic: "Antagonisme accru",
    detail: `Coefficient recule de ${diff} points dans ${nom2}.`,
    alerte: false,
  };
}

export default function AnalysePage() {
  const {
    nomFichier,
    entetes,
    corps,
    resultat,
    rapport,
    graphiquesEpingles,
    graphiquesAffiches,
    graphiquesExclus,
    epinglerGraphique,
  } = useData();

  const [exportExcelEnCours, setExportExcelEnCours] = useState(false);
  const [exportWordEnCours, setExportWordEnCours] = useState(false);
  const [exportPptxEnCours, setExportPptxEnCours] = useState(false);

  const [syntheseCorrIA, setSyntheseCorrIA] = useState<string | null>(null);
  const [chargementCorrIA, setChargementCorrIA] = useState(false);
  const [erreurCorrIA, setErreurCorrIA] = useState<string | null>(null);

  // Étape affichée : lue dans l'adresse (#graphiques…), pour qu'un rechargement ou un lien partagé y ramène
  const etape = useSyncExternalStore(abonnerEtape, lireEtape, () => ETAPES_ANALYSE[0].id);
  const [carteDemandee, setCarteDemandee] = useState(false);
  const choisirEtape = (id: string) => {
    if (id === "graphiques") setCarteDemandee(true);
    window.history.replaceState(null, "", `#${id}`);
    window.dispatchEvent(new Event(EVENEMENT_ETAPE));
    const debut = document.getElementById("debut-etapes");
    if (debut && debut.getBoundingClientRect().top < 0) debut.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const resultatActif = useMemo(() => {
    if (resultat && resultat.statistiques) return resultat;
    if (entetes.length > 0 && corps.length > 0) {
      return analyserColonnes(entetes, corps, entetes);
    }
    return null;
  }, [resultat, entetes, corps]);

  const rapportActif = useMemo(() => {
    if (Array.isArray(rapport) && rapport.length > 0) return rapport;
    if (!resultatActif) return [];
    return Object.entries(resultatActif.statistiques)
      .filter(([h]) => h !== "Fichier Source")
      .slice(0, 8)
      .map(([col, info]) => ({
        type: info.type === "numerique" ? "numerique" : "categorie",
        texte: `Indicateur « ${col} » : profilé avec succès (${info.type}).`,
      }));
  }, [rapport, resultatActif]);

  const estModeComparaison = entetes.includes("Fichier Source");
  const idxSource = entetes.indexOf("Fichier Source");

  const sourcesFichiers = useMemo(() => {
    if (!estModeComparaison || idxSource === -1) return [];
    return Array.from(new Set(corps.map((l) => String(l[idxSource] ?? "").trim()).filter(Boolean)));
  }, [estModeComparaison, idxSource, corps]);

  const estBenchmarkActif = estModeComparaison && sourcesFichiers.length >= 2;

  const [sourceRefChoisie, setSourceRefChoisie] = useState<string>("");
  const refSource = sourcesFichiers.includes(sourceRefChoisie)
    ? sourceRefChoisie
    : sourcesFichiers[0] || "";

  const autresSources = useMemo(() => {
    return sourcesFichiers.filter((s) => s !== refSource);
  }, [sourcesFichiers, refSource]);

  const noms = useMemo(() => {
    if (!resultatActif?.statistiques) return [];
    return Object.keys(resultatActif.statistiques).filter((h) => h !== "Fichier Source");
  }, [resultatActif]);

  const corpsParSource = useMemo(() => {
    const map = new Map<string, Cellule[][]>();
    sourcesFichiers.forEach((src) => {
      map.set(src, corps.filter((l) => String(l[idxSource] ?? "").trim() === src));
    });
    return map;
  }, [sourcesFichiers, corps, idxSource]);

  const { colonnesMesurables, colonnesTemporelles, colonnesIdentifiants } = useMemo(() => {
    const mesurables: string[] = [];
    const temporelles: string[] = [];
    const identifiants: string[] = [];

    noms.forEach((nom) => {
      const idx = entetes.indexOf(nom);
      const vals = corps.map((l) => l[idx]).filter((v) => !estValeurVide(v));
      if (!vals.length) return;

      if (estColonneIdentifiant(nom, vals)) {
        identifiants.push(nom);
        return;
      }

      if (estColonneTemporelle(nom, vals)) {
        temporelles.push(nom);
        return;
      }

      const nums = vals.map(parseNombre).filter((n): n is number => n !== null);
      if (nums.length / vals.length >= 0.6) {
        mesurables.push(nom);
      }
    });

    return { colonnesMesurables: mesurables, colonnesTemporelles: temporelles, colonnesIdentifiants: identifiants };
  }, [noms, entetes, corps]);

  const colonnesPourCorrelations = useMemo(() => {
    const list = [...colonnesMesurables];
    if (colonnesTemporelles.length > 0) {
      list.unshift(colonnesTemporelles[0]);
    }
    return list;
  }, [colonnesMesurables, colonnesTemporelles]);

  const completudeGlobale = useMemo(() => {
    if (!corps.length || !noms.length) return 100;
    let totalCellules = 0;
    let totalRemplies = 0;

    corps.forEach((ligne) => {
      noms.forEach((nom) => {
        const idx = entetes.indexOf(nom);
        if (idx !== -1) {
          totalCellules++;
          if (!estValeurVide(ligne[idx])) totalRemplies++;
        }
      });
    });

    return totalCellules ? arrondirCompletude((totalRemplies / totalCellules) * 100) : 100;
  }, [corps, noms, entetes]);

  const statsGlobalesMulti = useMemo(() => {
    if (!estBenchmarkActif) return null;

    const resumeSources = sourcesFichiers.map((src) => {
      const lignesSrc = corpsParSource.get(src) || [];
      let vides = 0;
      lignesSrc.forEach((ligne) => {
        noms.forEach((col) => {
          const i = entetes.indexOf(col);
          if (i !== -1 && estValeurVide(ligne[i])) vides++;
        });
      });
      const totalCell = lignesSrc.length * noms.length || 1;
      const completude = Math.round(((totalCell - vides) / totalCell) * 100);

      return {
        nom: src,
        nbLignes: lignesSrc.length,
        completude,
      };
    });

    const refInfo = resumeSources.find((s) => s.nom === refSource) || resumeSources[0];

    return {
      totalSources: sourcesFichiers.length,
      resumeSources,
      refInfo,
    };
  }, [estBenchmarkActif, sourcesFichiers, corpsParSource, noms, entetes, refSource]);

  const syntheseComparativeCards = useMemo(() => {
    if (!estBenchmarkActif || !statsGlobalesMulti) return [];

    const cartes: {
      type: "numerique" | "categorie" | "qualite";
      titre: string;
      detail: string;
      deltaBadge?: string;
      estHausse?: boolean;
    }[] = [];

    if (sourcesFichiers.length === 2) {
      const s1 = sourcesFichiers[0];
      const s2 = sourcesFichiers[1];
      const l1 = corpsParSource.get(s1)?.length || 0;
      const l2 = corpsParSource.get(s2)?.length || 0;
      const delta = l2 - l1;
      const pct = l1 > 0 ? Math.round((delta / l1) * 1000) / 10 : 0;
      cartes.push({
        type: "qualite",
        titre: "Écart de volumétrie",
        detail: `« ${nettoyerNomAffichage(s2)} » compte ${l2} lignes contre ${l1} dans « ${nettoyerNomAffichage(s1)} » (${delta >= 0 ? "+" : ""}${pct} %).`,
        deltaBadge: `${delta >= 0 ? "+" : ""}${delta} lig.`,
        estHausse: delta >= 0,
      });
    } else {
      const plusGros = [...statsGlobalesMulti.resumeSources].sort((a, b) => b.nbLignes - a.nbLignes)[0];
      const plusPetit = [...statsGlobalesMulti.resumeSources].sort((a, b) => a.nbLignes - b.nbLignes)[0];
      cartes.push({
        type: "qualite",
        titre: `Volumétrie (${sourcesFichiers.length} fichiers)`,
        detail: `Dominance : « ${nettoyerNomAffichage(plusGros.nom)} » (${plusGros.nbLignes} lig.) vs « ${nettoyerNomAffichage(plusPetit.nom)} » (${plusPetit.nbLignes} lig.). Réf : « ${nettoyerNomAffichage(refSource)} » (${statsGlobalesMulti.refInfo.nbLignes} lig.).`,
        deltaBadge: `${sourcesFichiers.length} sources`,
        estHausse: true,
      });
    }

    colonnesMesurables.forEach((nomCol) => {
      const idx = entetes.indexOf(nomCol);
      const perfParSource = sourcesFichiers.map((src) => {
        const lignes = corpsParSource.get(src) || [];
        const nums = lignes.map((l) => parseNombre(l[idx])).filter((n): n is number => n !== null);
        const sum = nums.reduce((a, b) => a + b, 0);
        const moy = nums.length ? sum / nums.length : 0;
        return { src, sum, moy, n: nums.length };
      });

      const leaderSomme = [...perfParSource].sort((a, b) => b.sum - a.sum)[0];
      const refData = perfParSource.find((p) => p.src === refSource) || perfParSource[0];

      if (leaderSomme && refData) {
        const deltaRefLeader = leaderSomme.sum - refData.sum;
        const pctDiff = refData.sum > 0 ? Math.round((deltaRefLeader / refData.sum) * 1000) / 10 : 0;

        cartes.push({
          type: "numerique",
          titre: `Volume : ${nettoyerNomAffichage(nomCol)}`,
          detail: `Leader : « ${nettoyerNomAffichage(leaderSomme.src)} » (${fmt(arrondir(leaderSomme.sum))}). Réf « ${nettoyerNomAffichage(refSource)} » : ${fmt(
            arrondir(refData.sum)
          )} (moy. ${fmt(arrondir(leaderSomme.moy))} vs ${fmt(arrondir(refData.moy))}).`,
          deltaBadge: leaderSomme.src === refSource ? "Réf leader" : `+${pctDiff}% vs Réf`,
          estHausse: deltaRefLeader >= 0,
        });
      }
    });

    const categorielles = noms.filter(
      (nom) => !colonnesMesurables.includes(nom) && !colonnesTemporelles.includes(nom) && !colonnesIdentifiants.includes(nom)
    );

    categorielles.forEach((nomCol) => {
      const idx = entetes.indexOf(nomCol);
      const topParSource = sourcesFichiers.map((src) => {
        const lignes = corpsParSource.get(src) || [];
        const vals = lignes.map((l) => String(l[idx] ?? "").trim()).filter(Boolean);
        const freq: Record<string, number> = {};
        vals.forEach((v) => (freq[v] = (freq[v] || 0) + 1));
        const premier = Object.entries(freq).sort((a, b) => b[1] - a[1])[0];
        return {
          src,
          premierVal: premier ? premier[0] : "—",
          effectif: premier ? premier[1] : 0,
          pct: vals.length && premier ? Math.round((premier[1] / vals.length) * 100) : 0,
        };
      });

      const tousIdentiques = topParSource.every((t) => t.premierVal === topParSource[0].premierVal);

      cartes.push({
        type: "categorie",
        titre: `Dominance : ${nettoyerNomAffichage(nomCol)}`,
        detail: tousIdentiques
          ? `Convergence unanime : « ${topParSource[0].premierVal} » arrive en tête dans tous les fichiers.`
          : `Dispersion : ${topParSource.map((t) => `${nettoyerNomAffichage(t.src)}: « ${t.premierVal} » (${t.pct}%)`).join(", ")}.`,
        deltaBadge: tousIdentiques ? "Unanime" : "Dispersion",
        estHausse: tousIdentiques,
      });
    });

    return cartes;
  }, [
    estBenchmarkActif,
    statsGlobalesMulti,
    sourcesFichiers,
    refSource,
    colonnesMesurables,
    colonnesTemporelles,
    colonnesIdentifiants,
    noms,
    entetes,
    corpsParSource,
  ]);

  const correlationsBenchmark = useMemo(() => {
    if (!estBenchmarkActif || colonnesPourCorrelations.length < 2) return [];

    const couples: {
      colA: string;
      colB: string;
      rRef: number | null;
      comparaisons: {
        source: string;
        r: number | null;
        diff: number;
        expl: ReturnType<typeof expliquerEvolutionCorrelation>;
      }[];
      maxDiffAbs: number;
    }[] = [];

    for (let i = 0; i < colonnesPourCorrelations.length; i++) {
      for (let j = i + 1; j < colonnesPourCorrelations.length; j++) {
        const colA = colonnesPourCorrelations[i];
        const colB = colonnesPourCorrelations[j];

        if (colonnesTemporelles.includes(colA) && colonnesTemporelles.includes(colB)) {
          continue;
        }

        const idxA = entetes.indexOf(colA);
        const idxB = entetes.indexOf(colB);

        const lignesRef = corpsParSource.get(refSource) || [];
        const pairesRef = lignesRef
          .map((l) => [parseNombre(l[idxA]), parseNombre(l[idxB])])
          .filter((p): p is [number, number] => p[0] !== null && p[1] !== null);
        const rRef = calculerPearson(
          pairesRef.map((p) => p[0]),
          pairesRef.map((p) => p[1])
        );

        const comparaisons = autresSources.map((src) => {
          const lignesSrc = corpsParSource.get(src) || [];
          const pairesSrc = lignesSrc
            .map((l) => [parseNombre(l[idxA]), parseNombre(l[idxB])])
            .filter((p): p is [number, number] => p[0] !== null && p[1] !== null);
          const rSrc = calculerPearson(
            pairesSrc.map((p) => p[0]),
            pairesSrc.map((p) => p[1])
          );
          const diff = Math.round(((rSrc ?? 0) - (rRef ?? 0)) * 100) / 100;
          const expl = expliquerEvolutionCorrelation(colA, colB, rRef, rSrc, refSource, src);
          return { source: src, r: rSrc, diff, expl };
        });

        const maxDiffAbs = Math.max(...comparaisons.map((c) => Math.abs(c.diff)), 0);
        couples.push({ colA, colB, rRef, comparaisons, maxDiffAbs });
      }
    }

    return couples.sort((a, b) => b.maxDiffAbs - a.maxDiffAbs);
  }, [estBenchmarkActif, colonnesPourCorrelations, colonnesTemporelles, entetes, corpsParSource, refSource, autresSources]);

  const imprimerRapport = () => {
    setCarteDemandee(true);
    document.querySelectorAll("details").forEach((el) => el.setAttribute("open", "true"));
    // Laisse à la carte le temps de se dessiner avant l'impression
    setTimeout(() => {
      // Thème clair et graphiques figés en image juste avant l'impression (voir lib/analyse/impression.ts)
      preparerImpression();
      window.print();
    }, 700);
  };

  // Ctrl+P / menu du navigateur : même préparation que le bouton, puis retour à l'état d'origine
  useEffect(() => {
    window.addEventListener("beforeprint", preparerImpression);
    window.addEventListener("afterprint", terminerImpression);
    return () => {
      window.removeEventListener("beforeprint", preparerImpression);
      window.removeEventListener("afterprint", terminerImpression);
    };
  }, []);

  // Liste exacte des graphiques du PowerPoint : même contenu et même ordre qu'à l'écran
  const graphiquesPourPptx = useMemo(() => {
    const affiches = (graphiquesAffiches || []).filter((g) => !(graphiquesExclus || []).includes(String(g.id)));
    const ids = new Set(affiches.map((g) => String(g.id)));
    const titres = new Set(affiches.map((g) => g.titre));
    // Un ancien graphique épinglé identique à un graphique affiché ne doit pas apparaître deux fois
    const autres = (graphiquesEpingles || []).filter((g) => !ids.has(String(g.id)) && !titres.has(g.titre));
    return [...affiches, ...autres];
  }, [graphiquesAffiches, graphiquesExclus, graphiquesEpingles]);

  const telechargerWord = async () => {
    if (!entetes.length || !corps.length || !resultatActif || exportWordEnCours) return;
    setExportWordEnCours(true);
    try {
      // Chargés au clic seulement : la génération Word et le rendu des graphiques n'alourdissent pas la page
      const [{ telechargerRapportWord }, { rendreGraphiques }] = await Promise.all([
        import("../../lib/analyse/exportWord"),
        import("../../lib/analyse/imagesRapport"),
      ]);
      const images = await rendreGraphiques(graphiquesPourPptx);
      await telechargerRapportWord({
        nomProjet: nomFichier || "Analyse",
        entetes,
        corps,
        analyse: resultatActif,
        rapport: estBenchmarkActif
          ? syntheseComparativeCards.map((c) => ({ type: c.type, texte: `${c.titre} : ${c.detail}` }))
          : rapportActif,
        images,
      });
    } catch (error) {
      console.error("Erreur lors de l'export Word :", error);
      // Module d'export introuvable après une mise en ligne : la nouvelle version est rechargée
      if (estVersionPerimee(error)) rechargerPourNouvelleVersion();
    } finally {
      setExportWordEnCours(false);
    }
  };

  const telechargerExcelPropre = async () => {
    if (!entetes.length || !corps.length || exportExcelEnCours) return;
    setExportExcelEnCours(true);
    await new Promise((r) => setTimeout(r, 50));
    try {
      await exporterExcelExecutive(
        nomFichier || "Analyse",
        entetes,
        corps,
        resultatActif,
        estBenchmarkActif
          ? syntheseComparativeCards.map((c) => ({ type: c.type, texte: `${c.titre} : ${c.detail}` }))
          : rapportActif
      );
    } catch (error) {
      console.error("Erreur lors de l'export Excel :", error);
    } finally {
      setExportExcelEnCours(false);
    }
  };

  const telechargerPowerPoint = async () => {
    if (!entetes.length || !corps.length || exportPptxEnCours) return;
    setExportPptxEnCours(true);
    await new Promise((r) => setTimeout(r, 50));

    try {
      const rapportFinal: BlocRapportExport[] = estBenchmarkActif
        ? syntheseComparativeCards.map((c) => ({
            type: c.type,
            texte: `${c.titre} : ${c.detail}`,
          }))
        : rapportActif;

      let tdcManuelExport: DonneesExportPptx["tdcManuel"] = undefined;
      if (estBenchmarkActif && colonnesMesurables.length > 0) {
        const colCat = noms.find((n) => {
          const idx = entetes.indexOf(n);
          const vals = Array.from(new Set(corps.map((l) => String(l[idx] ?? "").trim()).filter(Boolean)));
          return vals.length >= 2 && vals.length <= 10 && !colonnesMesurables.includes(n) && !colonnesTemporelles.includes(n);
        });

        const metriquePrincipale = colonnesMesurables[0];
        const idxMetrique = entetes.indexOf(metriquePrincipale);

        if (colCat && idxMetrique !== -1) {
          const idxCat = entetes.indexOf(colCat);
          const modalites = Array.from(new Set(corps.map((l) => String(l[idxCat] ?? "").trim()).filter(Boolean))).slice(0, 8);

          const entetesTdc = [
            `${nettoyerNomAffichage(colCat)} \\ Fichier`,
            `${nettoyerNomAffichage(refSource)} (Réf)`,
            ...autresSources.map((s) => nettoyerNomAffichage(s)),
            "Écart",
            "Variation %",
          ];

          let totalRef = 0;
          let totalAutre = 0;

          const lignesTdc = modalites.map((mod) => {
            const lRef = (corpsParSource.get(refSource) || []).filter((l) => String(l[idxCat] ?? "").trim() === mod);
            const sumRef = lRef.map((l) => parseNombre(l[idxMetrique])).filter((n): n is number => n !== null).reduce((a, b) => a + b, 0);

            const row: (string | number)[] = [mod, arrondir(sumRef)];
            totalRef += sumRef;

            autresSources.forEach((src) => {
              const lSrc = (corpsParSource.get(src) || []).filter((l) => String(l[idxCat] ?? "").trim() === mod);
              const sumSrc = lSrc.map((l) => parseNombre(l[idxMetrique])).filter((n): n is number => n !== null).reduce((a, b) => a + b, 0);
              row.push(arrondir(sumSrc));
              totalAutre += sumSrc;
            });

            const ecart = arrondir((Number(row[2]) || 0) - sumRef);
            const pctVar = sumRef > 0 ? `${ecart >= 0 ? "+" : ""}${Math.round((ecart / sumRef) * 1000) / 10} %` : "—";

            row.push(ecart >= 0 ? `+${fmt(ecart)}` : fmt(ecart));
            row.push(pctVar);
            return row;
          });

          const ecartTotal = arrondir(totalAutre - totalRef);
          const pctTotal = totalRef > 0 ? `${ecartTotal >= 0 ? "+" : ""}${Math.round((ecartTotal / totalRef) * 1000) / 10} %` : "—";

          lignesTdc.push([
            "Total Général",
            arrondir(totalRef),
            arrondir(totalAutre),
            ecartTotal >= 0 ? `+${fmt(ecartTotal)}` : fmt(ecartTotal),
            pctTotal,
          ]);

          tdcManuelExport = {
            titre: "TABLEAU CROISÉ DYNAMIQUE COMPARATIF",
            sousTitre: `Confrontation ${nettoyerNomAffichage(metriquePrincipale)} par ${nettoyerNomAffichage(colCat)} (${sourcesFichiers.length} fichiers)`,
            entetes: entetesTdc,
            lignes: lignesTdc,
          };
        }
      }

      // Le PowerPoint reprend les graphiques de l'écran (automatiques puis créés à la main, sauf ceux retirés),
      // suivis des éléments ajoutés depuis les autres modules (prévision, carte, tableau croisé).
      const graphiquesExport: GraphiqueExport[] = [...graphiquesPourPptx];
      if (graphiquesExport.length === 0 && estBenchmarkActif) {
        const colCat = noms.find((n) => {
          const idx = entetes.indexOf(n);
          const vals = Array.from(new Set(corps.map((l) => String(l[idx] ?? "").trim()).filter(Boolean)));
          return vals.length >= 2 && vals.length <= 8 && !colonnesMesurables.includes(n) && !colonnesTemporelles.includes(n);
        });

        if (colCat) {
          const idxCat = entetes.indexOf(colCat);
          const categories = Array.from(new Set(corps.map((l) => String(l[idxCat] ?? "").trim()).filter(Boolean))).slice(0, 6);

          colonnesMesurables.slice(0, 2).forEach((colMesure, idxChart) => {
            const idxMes = entetes.indexOf(colMesure);
            const datasets = sourcesFichiers.map((src) => {
              const lignesSrc = corpsParSource.get(src) || [];
              const data = categories.map((cat) => {
                const sousLignes = lignesSrc.filter((l) => String(l[idxCat] ?? "").trim() === cat);
                const nums = sousLignes.map((l) => parseNombre(l[idxMes])).filter((n): n is number => n !== null);
                const sum = nums.reduce((a, b) => a + b, 0);
                return nums.length ? Math.round(sum / nums.length) : 0;
              });
              return {
                label: `${nettoyerNomAffichage(src)} (Moy.)`,
                data,
              };
            });

            graphiquesExport.push({
              id: idxChart + 1,
              titre: `Benchmark : ${nettoyerNomAffichage(colMesure)} par ${nettoyerNomAffichage(colCat)}`,
              type: "bar",
              labels: categories,
              datasets,
            });
          });
        }
      }

      // Chaque graphique entre dans le PowerPoint tel qu'il est à l'écran (même dessin, en image haute résolution).
      // Un graphique que ce dessin ne sait pas reproduire garde le graphique PowerPoint natif.
      const { rendreImageGraphique, hauteurPour } = await import("../../lib/analyse/imagesRapport");
      const graphiquesAvecImages = await Promise.all(
        graphiquesExport.map(async (g) => {
          if (g.image) return g;
          const epingle = g as unknown as GraphiqueEpingle;
          const image = await rendreImageGraphique(epingle, 760, hauteurPour(epingle, 523));
          return image ? { ...g, image: image.base64 } : g;
        })
      );

      await exporterRapportPowerPoint({
        nomProjet: nomFichier || "Analyse Datenza",
        entetes: entetes,
        corps: corps,
        analyse: resultatActif,
        rapport: rapportFinal,
        graphiquesEpingles: graphiquesAvecImages,
        tdcManuel: tdcManuelExport,
        syntheseCorrelationsIA: syntheseCorrIA ?? undefined,
      });
    } catch (error) {
      console.error("Erreur lors de l'export PowerPoint :", error);
    } finally {
      setExportPptxEnCours(false);
    }
  };


  const correlationsStandard = useMemo(() => {
    return [...(resultatActif?.correlations ?? [])]
      .filter((c) => {
        if (c.colonneA === "Fichier Source" || c.colonneB === "Fichier Source") return false;
        if (colonnesIdentifiants.includes(c.colonneA) || colonnesIdentifiants.includes(c.colonneB)) return false;
        if (colonnesTemporelles.includes(c.colonneA) && colonnesTemporelles.includes(c.colonneB)) return false;
        return true;
      })
      .sort((a, b) => Math.abs(b.coefficient) - Math.abs(a.coefficient));
  }, [resultatActif, colonnesIdentifiants, colonnesTemporelles]);

  // À l'écran : seulement les liaisons qui disent quelque chose (|r| ≥ 0,3), les plus fortes d'abord.
  // S'il n'y en a aucune, on montre les trois moins faibles pour ne pas laisser la section vide.
  const correlationsAffichees = useMemo(() => {
    const notables = correlationsStandard.filter((c) => Math.abs(c.coefficient) >= 0.3);
    return (notables.length ? notables : correlationsStandard.slice(0, 3)).slice(0, 9);
  }, [correlationsStandard]);

  async function genererSyntheseCorrelationsIA() {
    setChargementCorrIA(true);
    setErreurCorrIA(null);
    try {
      // Deux formes de corrélation selon le mode : comparaison de fichiers ou fichier unique
      const topRelations = estBenchmarkActif
        ? correlationsBenchmark.slice(0, 5).map((c) => ({
            relation: `${c.colA} ↔ ${c.colB}`,
            reference: `${nettoyerNomAffichage(refSource)} (r = ${c.rRef})`,
            comparaisons: c.comparaisons.map(
              (comp) => `${nettoyerNomAffichage(comp.source)}: r = ${comp.r} (${comp.diff > 0 ? "+" : ""}${comp.diff})`
            ),
          }))
        : correlationsStandard.slice(0, 6).map((c) => ({
            relation: `${c.colonneA} ↔ ${c.colonneB}`,
            coefficient_r: c.coefficient,
            intensite: c.interpretation,
          }));

      const question = `Interprète de façon managériale et opérationnelle ces corrélations statistiques dominantes :
${JSON.stringify(topRelations)}

Rédige une synthèse directe et percutante articulée autour de 3 puces :
- Le levier moteur : la relation clé qui stimule directement l'activité.
- Le point de vigilance ou paradoxe : corrélation inverse, stagnation temporelle ou risque sous-jacent.
- La recommandation concrète : décision managériale à prendre sur la base de ces interactions.
Ne mets ni introduction ni conclusion.`;

      const moteurPref = typeof window !== "undefined" ? lireFournisseur() : "auto";

      // Le texte s'affiche au fur et à mesure qu'il arrive
      const data = await appelerIAEnFlux(
        {
          question,
          contexte: JSON.stringify({ fichier: nomFichier, nbLignes: corps.length, topRelations }),
          fournisseur: moteurPref || "auto",
          langueConversation: "fr",
          langueApp: "fr",
        },
        (texteRecu) => setSyntheseCorrIA(texteRecu),
      );

      setSyntheseCorrIA(data.reponse);
    } catch (err) {
      setErreurCorrIA(err instanceof Error ? err.message : "Erreur de connexion.");
    } finally {
      setChargementCorrIA(false);
    }
  }

  if (corps.length === 0) {
    return (
      <div className="max-w-4xl mx-auto py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-slate-800 dark:text-white">Analyse des données</h1>
        <p className="text-slate-500 dark:text-slate-400 text-sm">
          Aucun fichier actif n&apos;est chargé. Veuillez importer des fichiers sur l&apos;accueil ou effectuer une consolidation.
        </p>
        <Link
          href="/"
          className="inline-block rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 transition"
        >
          Retour à l&apos;accueil
        </Link>
      </div>
    );
  }

  const tauxCompletude =
    estBenchmarkActif && statsGlobalesMulti
      ? arrondirCompletude(statsGlobalesMulti.resumeSources.reduce((a, b) => a + b.completude, 0) / (sourcesFichiers.length || 1))
      : completudeGlobale;
  const detailCompletude =
    tauxCompletude >= 100 ? "aucune cellule vide" : `${(Math.round((100 - tauxCompletude) * 100) / 100).toLocaleString("fr-FR")} % de cellules vides`;
  const nbFaits = estBenchmarkActif
    ? syntheseComparativeCards.length
    : rapportActif.filter((b) => !(b.type === "mesure" && (resultatActif?.mesures?.length ?? 0) > 0)).length;
  const indicationsEtapes: Record<string, string> = {
    donnees: `${fmt(corps.length)} lignes`,
    synthese: `${nbFaits} faits marquants`,
    statistiques: `${noms.length} colonnes`,
    graphiques: `${graphiquesPourPptx.length} dans le rapport`,
  };

  return (
    <div className="conteneur-page mx-auto space-y-5 pb-16 text-slate-800 dark:text-slate-100 font-sans">
      {/* EN-TÊTE DU PDF (l'en-tête de l'écran n'est pas imprimé) */}
      <div className="print-only mb-4 pb-3 border-b-2 border-slate-900">
        <div className="flex justify-between items-end">
          <div>
            <p className="text-xs font-bold text-blue-700">Rapport d&apos;analyse DATENZA</p>
            <p className="text-xl font-black text-slate-900 mt-0.5">Analyse de « {nettoyerNomAffichage(nomFichier) || "vos données"} »</p>
            <p className="text-xs text-slate-600">
              {fmt(corps.length)} lignes et {noms.length} colonnes. Étapes : {ETAPES_ANALYSE.slice(0, 5).map((e, i) => `${i + 1}. ${e.titre}`).join(", ")}.
            </p>
          </div>
          <p className="text-right text-[10px] text-slate-500 font-medium">Édition du {new Date().toLocaleDateString("fr-FR")}</p>
        </div>
      </div>

      {/* EN-TÊTE : le fichier analysé, résumé en une phrase */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between print:hidden">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
            {estBenchmarkActif ? `Comparaison de ${sourcesFichiers.length} fichiers` : `Analyse de « ${nettoyerNomAffichage(nomFichier) || "vos données"} »`}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {fmt(corps.length)} lignes et {noms.length} colonnes, {detailCompletude}.
          </p>
          {estBenchmarkActif && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {sourcesFichiers.map((src) => (
                <span
                  key={src}
                  title={src}
                  className={`px-2 py-0.5 rounded-md border text-[11px] ${
                    src === refSource
                      ? "bg-blue-50 border-blue-300 text-blue-800 font-semibold dark:bg-blue-950/50 dark:border-blue-700 dark:text-blue-200"
                      : "bg-white border-slate-200 text-slate-700 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300"
                  }`}
                >
                  {nettoyerNomAffichage(src)}
                  {src === refSource && " (référence)"}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {estBenchmarkActif && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              Fichier de référence
              <select
                value={refSource}
                onChange={(e) => setSourceRefChoisie(e.target.value)}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-lg px-2 py-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                {sourcesFichiers.map((src) => (
                  <option key={src} value={src}>{nettoyerNomAffichage(src)}</option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            onClick={() => choisirEtape("rapport")}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-300 hover:text-blue-700 dark:hover:text-blue-300 transition cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Exporter le rapport
          </button>
        </div>
      </header>

      <div id="debut-etapes" className="scroll-mt-2">
        <RailEtapes etapes={ETAPES_ANALYSE} actif={etape} onChoisir={choisirEtape} indications={indicationsEtapes} />
      </div>

      <PanneauEtape
        etape={ETAPES_ANALYSE[0]}
        numero={1}
        actif={etape === ETAPES_ANALYSE[0].id}
        description="Vérifiez l'état du fichier, puis filtrez, ajoutez des colonnes calculées ou reliez d'autres tables."
        suivante={ETAPES_ANALYSE[1]}
        onChoisir={choisirEtape}
      >
            {/* État du jeu de données, en une bande */}
            <div className={`${carteStyle} grid grid-cols-2 ${estBenchmarkActif ? "lg:grid-cols-4" : "sm:grid-cols-3"} divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800`}>
              <Indicateur
                libelle={estBenchmarkActif ? "Lignes au total" : "Lignes"}
                valeur={fmt(corps.length)}
                detail={estBenchmarkActif ? `dont ${fmt(corpsParSource.get(refSource)?.length || 0)} dans la référence` : "enregistrements analysés"}
              />
              <Indicateur
                libelle="Colonnes"
                valeur={String(noms.length)}
                detail={`${colonnesMesurables.length} mesure${colonnesMesurables.length > 1 ? "s" : ""}, ${Math.max(0, noms.length - colonnesMesurables.length)} autre${noms.length - colonnesMesurables.length > 1 ? "s" : ""}`}
              />
              <Indicateur
                libelle="Remplissage"
                valeur={`${tauxCompletude.toLocaleString("fr-FR")} %`}
                detail={detailCompletude}
                ton={tauxCompletude >= 100 ? "bon" : "alerte"}
                action={
                  tauxCompletude < 100 ? (
                    <Link
                      href="/#valeurs-manquantes"
                      title="Compléter les cellules vides sur l'accueil, sans parcourir les pages"
                      className="print:hidden inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-2 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition"
                    >
                      <PenLine className="w-3 h-3" aria-hidden="true" />
                      Remplir
                    </Link>
                  ) : undefined
                }
              />
              {estBenchmarkActif && <Indicateur libelle="Fichiers comparés" valeur={String(sourcesFichiers.length)} detail={`référence : ${nettoyerNomAffichage(refSource)}`} />}
            </div>
            <BandeauSource />

            <div className="print:hidden">
              <BlocSecurise nom="Filtres et colonnes calculées"><BarreOutilsDonnees /></BlocSecurise>
              <BlocSecurise nom="Étapes de préparation"><PanneauRecette /></BlocSecurise>
            </div>

            <BlocSecurise nom="Modèle de données"><ModeleDonnees /></BlocSecurise>


            <div className="flex justify-end print:hidden">
              <BoutonSupprimerDonnees />
            </div>
      </PanneauEtape>

      <PanneauEtape
        etape={ETAPES_ANALYSE[1]}
        numero={2}
        actif={etape === ETAPES_ANALYSE[1].id}
        description="Les chiffres clés et les faits marquants, calculés sur toutes les lignes."
        precedente={ETAPES_ANALYSE[0]}
        suivante={ETAPES_ANALYSE[2]}
        onChoisir={choisirEtape}
      >
            {/* 4. DÉPLIANT 1 : SYNTHÈSE EXÉCUTIVE (2 COLONNES SUR MOBILE) */}
            <BlocSecurise nom="Synthèse">
            <div id="sec-synthese">
              <div className="space-y-4">
                {estBenchmarkActif && (
                  <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-xs text-blue-950 dark:text-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
                    <div>
                      <p className="font-bold text-xs sm:text-sm text-blue-900 dark:text-blue-100 flex items-center gap-1.5">
                        <Scale className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        Pivot : {nettoyerNomAffichage(refSource)}
                      </p>
                      <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Écarts mesurés entre vos {sourcesFichiers.length} fichiers.
                      </p>
                    </div>
                    <div className="text-left sm:text-right shrink-0">
                      <span className="inline-block px-2.5 py-0.5 rounded-full font-bold text-[10px] sm:text-xs bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-200">
                        {fmt(corps.length)} lignes
                      </span>
                    </div>
                  </div>
                )}

                {!estBenchmarkActif && resultatActif && resultatActif.mesures.length > 0 && (
                  <RepartitionsVisuelles mesures={resultatActif.mesures} />
                )}

                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Faits marquants</h3>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 -mt-1">
                  {estBenchmarkActif
                    ? syntheseComparativeCards.map((c, i) => (
                        <div key={i} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl sm:rounded-2xl p-2.5 sm:p-4 flex flex-col justify-between shadow-xs">
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-1 mb-1.5 sm:mb-2">
                              <div className="p-1 sm:p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800">
                                {c.type === "numerique" && <BarChart3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-600 dark:text-blue-400" />}
                                {c.type === "categorie" && <PieChart className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-600" />}
                                {c.type === "qualite" && <Scale className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-700" />}
                              </div>
                              {c.deltaBadge && (
                                <span className={`text-[9px] sm:text-[10px] font-bold px-1.5 py-0.5 rounded-full ${c.estHausse ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"}`}>
                                  {c.deltaBadge}
                                </span>
                              )}
                            </div>
                            <h4 className="font-bold text-[11px] sm:text-xs text-slate-800 dark:text-slate-200 mb-0.5 sm:mb-1 truncate">{c.titre}</h4>
                            <p className="text-[10px] sm:text-xs text-slate-600 dark:text-slate-400 leading-snug line-clamp-3 sm:line-clamp-none">{c.detail}</p>
                          </div>
                        </div>
                      ))
                    : rapportActif
                        .filter((bloc) => !bloc.texte.includes("Fichier Source"))
                        // Les répartitions sont dessinées en barres juste au-dessus : inutile de les répéter en phrases
                        .filter((bloc) => !(bloc.type === "mesure" && (resultatActif?.mesures?.length ?? 0) > 0))
                        .map((bloc, index) => (
                          <CarteSyntheseItem key={index} bloc={bloc} index={index} />
                        ))}
                </div>
              </div>
            </div>
            </BlocSecurise>

      </PanneauEtape>

      <PanneauEtape
        etape={ETAPES_ANALYSE[2]}
        numero={3}
        actif={etape === ETAPES_ANALYSE[2].id}
        description="Le profil de chaque colonne, les liens entre mesures et les écarts statistiquement démontrés."
        precedente={ETAPES_ANALYSE[1]}
        suivante={ETAPES_ANALYSE[3]}
        onChoisir={choisirEtape}
      >
            <div className="space-y-3">
              {/* DÉPLIANT 2 : STATISTIQUES PAR COLONNE (2 COLONNES SUR MOBILE) */}
              <BlocSecurise nom="Statistiques">
              <Depliant
                id="sec-stats"
                titre={estBenchmarkActif ? `Statistiques par colonne (vs ${nettoyerNomAffichage(refSource)})` : "Statistiques par colonne"}
                detail={`${noms.length} colonnes profilées`}
                parDefautOuvert={true}
              >
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
                  {noms.map((nom) => {
                    const info = resultatActif?.statistiques?.[nom];
                    if (!info) return null;
                    const colIdx = entetes.indexOf(nom);

                    if (estBenchmarkActif && colIdx !== -1) {
                      const estNum = info.type === "numerique";
                      const lignesRef = corpsParSource.get(refSource) || [];
                      const valsRef = lignesRef.map((l) => l[colIdx]).filter((v) => !estValeurVide(v));
                      const completudeRef = lignesRef.length ? Math.round((valsRef.length / lignesRef.length) * 100) : 0;

                      if (estNum) {
                        const numsRef = valsRef.map(parseNombre).filter((n): n is number => n !== null);
                        const statsRef = calculerStatsComplet(numsRef);

                        return (
                          <div key={nom} className={`${carteStyle} p-2.5 sm:p-4 space-y-2 sm:space-y-3`}>
                            <div className="flex justify-between items-center gap-1 border-b pb-1.5 border-slate-100 dark:border-slate-800">
                              <span className="font-bold text-xs sm:text-sm truncate text-slate-900 dark:text-slate-100">{nettoyerNomAffichage(nom)}</span>
                              <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0">
                                Num
                              </span>
                            </div>

                            <div className="p-2 sm:p-3 rounded-xl bg-blue-50/50 dark:bg-blue-950/30 border border-blue-200/50 dark:border-blue-800/40 text-[10px] sm:text-xs space-y-1">
                              <div className="flex justify-between font-bold text-blue-900 dark:text-blue-200 pb-1 border-b border-blue-200/40 truncate">
                                <span>Réf : {nettoyerNomAffichage(refSource)}</span>
                                <span className="font-mono">{fmt(statsRef.moy)}</span>
                              </div>
                              <Ligne l="Médiane" v={fmt(statsRef.med)} />
                              <Ligne l="Min/Max" v={`${fmt(statsRef.min)}/${fmt(statsRef.max)}`} />
                              <Ligne l="Somme" v={fmt(statsRef.somme)} />
                              <Ligne l="Rempli" v={`${completudeRef}%`} />
                            </div>

                            <div className="space-y-1.5 text-[10px] sm:text-xs">
                              {autresSources.map((src) => {
                                const lignesSrc = corpsParSource.get(src) || [];
                                const valsSrc = lignesSrc.map((l) => l[colIdx]).filter((v) => !estValeurVide(v));
                                const numsSrc = valsSrc.map(parseNombre).filter((n): n is number => n !== null);
                                const statsSrc = calculerStatsComplet(numsSrc);

                                const deltaMoy = statsSrc.moy !== null && statsRef.moy !== null ? arrondir(statsSrc.moy - statsRef.moy) : 0;
                                const pctMoy = statsRef.moy && statsRef.moy > 0 ? Math.round((deltaMoy / statsRef.moy) * 1000) / 10 : 0;

                                return (
                                  <div key={src} className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 space-y-0.5">
                                    <div className="flex justify-between items-center font-bold text-slate-800 dark:text-slate-200 pb-0.5 border-b border-slate-200/40">
                                      <span className="truncate max-w-[80px] sm:max-w-[120px]">{nettoyerNomAffichage(src)}</span>
                                      <span className={deltaMoy >= 0 ? "text-emerald-700 font-mono text-[10px]" : "text-rose-600 font-mono text-[10px]"}>
                                        {deltaMoy >= 0 ? "+" : ""}{pctMoy}%
                                      </span>
                                    </div>
                                    <Ligne l="Moyenne" v={fmt(statsSrc.moy)} />
                                    <Ligne l="Somme" v={fmt(statsSrc.somme)} />
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      }

                      const freqRef: Record<string, number> = {};
                      valsRef.forEach((v) => (freqRef[String(v).trim()] = (freqRef[String(v).trim()] || 0) + 1));
                      const topRef = Object.entries(freqRef).sort((a, b) => b[1] - a[1])[0];
                      const setRef = new Set(valsRef.map((v) => String(v).trim()));

                      return (
                        <div key={nom} className={`${carteStyle} p-2.5 sm:p-4 space-y-2 sm:space-y-3`}>
                          <div className="flex justify-between items-center gap-1 border-b pb-1.5 border-slate-100 dark:border-slate-800">
                            <span className="font-bold text-xs sm:text-sm truncate text-slate-900 dark:text-slate-100">{nettoyerNomAffichage(nom)}</span>
                            <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 px-1.5 py-0.5 rounded shrink-0">
                              Cat
                            </span>
                          </div>

                          <div className="p-2 sm:p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/50 dark:border-slate-700/40 text-[10px] sm:text-xs space-y-1">
                            <div className="flex justify-between font-bold text-slate-900 dark:text-slate-200 pb-1 border-b border-slate-200/40">
                              <span>Réf : {nettoyerNomAffichage(refSource)}</span>
                              <span>{setRef.size} cat.</span>
                            </div>
                            {topRef && (
                              <Ligne
                                l="Dominant"
                                v={`${topRef[0]} (${Math.round((topRef[1] / (valsRef.length || 1)) * 100)}%)`}
                                fort
                              />
                            )}
                            <Ligne l="Rempli" v={`${completudeRef}%`} />
                          </div>

                          <div className="space-y-1.5 text-[10px] sm:text-xs">
                            {autresSources.map((src) => {
                              const lignesSrc = corpsParSource.get(src) || [];
                              const valsSrc = lignesSrc.map((l) => l[colIdx]).filter((v) => !estValeurVide(v));
                              const freqSrc: Record<string, number> = {};
                              valsSrc.forEach((v) => (freqSrc[String(v).trim()] = (freqSrc[String(v).trim()] || 0) + 1));
                              const topSrc = Object.entries(freqSrc).sort((a, b) => b[1] - a[1])[0];

                              return (
                                <div key={src} className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 space-y-0.5">
                                  <div className="flex justify-between items-center font-bold text-slate-800 dark:text-slate-200 pb-0.5 border-b border-slate-200/40">
                                    <span className="truncate max-w-[80px] sm:max-w-[120px]">{nettoyerNomAffichage(src)}</span>
                                    <span>{new Set(valsSrc.map((v) => String(v).trim())).size} cat.</span>
                                  </div>
                                  {topSrc && (
                                    <Ligne
                                      l="Dominant"
                                      v={`${topSrc[0]} (${Math.round((topSrc[1] / (valsSrc.length || 1)) * 100)}%)`}
                                    />
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    }

                    return <CarteStatistique key={nom} nom={nom} info={info} />;
                  })}
                </div>
              </Depliant>
              </BlocSecurise>

              {/* DÉPLIANT 3 : CORRÉLATIONS (2 COLONNES SUR MOBILE) */}
              <BlocSecurise nom="Corrélations">
              <Depliant
                id="sec-correlations"
                titre={estBenchmarkActif ? `Corrélations (${sourcesFichiers.length} fichiers)` : "Corrélations significatives"}
                detail={estBenchmarkActif ? `${correlationsBenchmark.length} relations` : `${correlationsStandard.length} relations`}
              >
                <div className="space-y-4">
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                    {estBenchmarkActif
                      ? `Transformation des liens mathématiques par rapport au pivot « ${nettoyerNomAffichage(refSource)} ».`
                      : "Mesure de la force du lien linéaire entre deux variables."}
                  </p>

                  <div className="space-y-3">
                    <div className="no-print print:hidden bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 rounded-xl sm:rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h5 className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                          <span>Synthèse transversale</span>
                        </h5>
                        <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Leviers moteurs et vigilances opérationnelles.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={genererSyntheseCorrelationsIA}
                        disabled={chargementCorrIA}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-blue-700 bg-blue-100 hover:bg-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 transition cursor-pointer self-start sm:self-auto disabled:opacity-50"
                      >
                        {chargementCorrIA ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                            <span>Analyse...</span>
                          </>
                        ) : syntheseCorrIA ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Actualiser</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                            <span>Générer</span>
                          </>
                        )}
                      </button>
                    </div>

                    {syntheseCorrIA && (
                      <div className="print-eviter-coupure bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 rounded-xl sm:rounded-2xl shadow-sm space-y-2">
                        <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100 text-xs border-b border-slate-100 dark:border-slate-800 pb-2">
                          <span className="w-2 h-2 rounded-full bg-blue-600"></span>
                          <span className="uppercase tracking-wider">Interactions Décisionnelles</span>
                        </div>
                        <div className="text-[11px] sm:text-xs text-slate-700 dark:text-slate-300 pt-1">
                          <ReactMarkdown remarkPlugins={[remarkGfm]} components={MD_CORR}>
                            {syntheseCorrIA}
                          </ReactMarkdown>
                        </div>
                      </div>
                    )}

                    {erreurCorrIA && (
                      <p className="no-print print:hidden text-[10px] text-rose-600 font-medium px-2">
                        ⚠ {erreurCorrIA}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
                    {estBenchmarkActif
                      ? correlationsBenchmark.map((c) => (
                          <div
                            key={`${c.colA}|${c.colB}`}
                            className="p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-2 flex flex-col justify-between"
                          >
                            <div>
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-slate-100 dark:border-slate-800 pb-1.5">
                                <span className="font-bold text-slate-900 dark:text-slate-100 text-[11px] sm:text-xs truncate">
                                  {nettoyerNomAffichage(c.colA)} <span className="text-blue-500 font-normal">↔</span> {nettoyerNomAffichage(c.colB)}
                                </span>
                                <span className="font-mono text-[9px] sm:text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 font-bold border border-blue-200/50 self-start sm:self-auto">
                                  r = {c.rRef ?? "—"}
                                </span>
                              </div>

                              <div className="space-y-1.5 pt-1.5">
                                {c.comparaisons.map((comp) => (
                                  <div
                                    key={comp.source}
                                    className="p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 space-y-1"
                                  >
                                    <div className="flex items-center justify-between text-[10px] font-mono">
                                      <span className="text-slate-600 dark:text-slate-300 truncate max-w-[80px] sm:max-w-none">
                                        {nettoyerNomAffichage(comp.source)}
                                      </span>
                                      <span
                                        className={`font-bold px-1 py-0.2 rounded text-[9px] ${
                                          comp.diff > 0
                                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40"
                                            : comp.diff < 0
                                            ? "bg-rose-50 text-rose-700 dark:bg-rose-950/40"
                                            : "bg-slate-100 text-slate-500 dark:text-slate-400"
                                        }`}
                                      >
                                        {comp.diff > 0 ? `+${comp.diff}` : comp.diff}
                                      </span>
                                    </div>

                                    <p className="text-[10px] text-slate-600 dark:text-slate-400 leading-tight line-clamp-2">
                                      {comp.expl.diagnostic}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        ))
                      : correlationsAffichees.map((c) => {
                          const explTexte = expliquerCorrelationSimple(nettoyerNomAffichage(c.colonneA), nettoyerNomAffichage(c.colonneB), c.coefficient);
                          return (
                            <div
                              key={`${c.colonneA}|${c.colonneB}`}
                              className="p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-1.5 sm:space-y-2 flex flex-col justify-between"
                            >
                              <div>
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-slate-100 dark:border-slate-800 pb-1.5">
                                  <span className="font-bold text-slate-900 dark:text-slate-100 text-[11px] sm:text-xs truncate">
                                    {nettoyerNomAffichage(c.colonneA)} <span className="text-blue-500 font-normal">↔</span> {nettoyerNomAffichage(c.colonneB)}
                                  </span>
                                  <span className="font-mono font-bold bg-slate-50 dark:bg-slate-800 px-1.5 py-0.5 rounded text-[10px] sm:text-xs border border-slate-200/60 dark:border-slate-700 self-start sm:self-auto shrink-0">
                                    r = {c.coefficient}
                                  </span>
                                </div>

                                <JaugeCorrelation r={c.coefficient} />

                                {"pValeur" in c && typeof c.pValeur === "number" && (
                                  <p className={`text-[9px] sm:text-[10px] font-mono pt-1 ${c.significative ? "text-emerald-700 dark:text-emerald-400" : "text-slate-500 dark:text-slate-400"}`}>
                                    {formaterP(c.pValeur)} · {c.significative ? "significative" : "non significative (peut venir du hasard)"}
                                  </p>
                                )}

                                <div className="text-[10px] sm:text-[11px] flex items-start gap-1 pt-1">
                                  <Lightbulb className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                                  <p className="text-slate-600 dark:text-slate-400 leading-snug line-clamp-3 sm:line-clamp-none">
                                    {explTexte}
                                  </p>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                  </div>
                  {!estBenchmarkActif && correlationsStandard.length > correlationsAffichees.length && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {correlationsStandard.length - correlationsAffichees.length} autre(s) paire(s) sans liaison notable (|r| &lt; 0,3) ne sont pas affichées.
                    </p>
                  )}
                </div>
              </Depliant>
              </BlocSecurise>

              {/* DÉPLIANT 4 : TESTS STATISTIQUES */}
              <BlocSecurise nom="Tests statistiques">
              <Depliant
                id="sec-tests"
                titre="Tests statistiques"
                detail={(() => {
                  const t = resultatActif?.tests ?? [];
                  const n = t.filter((x) => x.significatif && !x.prudences.includes("redondant")).length;
                  return t.length ? `${n} résultat(s) démontré(s) sur ${t.length} test(s)` : "Aucun test applicable";
                })()}
              >
                <TestsStatistiques tests={resultatActif?.tests ?? []} />
              </Depliant>
              </BlocSecurise>

            </div>
      </PanneauEtape>

      <PanneauEtape
        etape={ETAPES_ANALYSE[3]}
        numero={4}
        actif={etape === ETAPES_ANALYSE[3].id}
        description="Les graphiques recommandés pour vos données, vos graphiques personnalisés et la carte."
        precedente={ETAPES_ANALYSE[2]}
        suivante={ETAPES_ANALYSE[4]}
        onChoisir={choisirEtape}
      >
            <div id="sec-graphiques">
              <BlocSecurise nom="Graphiques"><GraphiqueGenerateur key={`g-${nomFichier}`} entetes={entetes} corps={corps} onEpingler={epinglerGraphique} /></BlocSecurise>
            </div>
            {/* La carte se charge à la première visite de l'étape : Leaflet se dessine mal dans un bloc masqué */}
            <div id="sec-carte">
              {(carteDemandee || etape === "graphiques") && (
                <BlocSecurise nom="Carte"><CarteGeographique key={`c-${nomFichier}`} entetes={entetes} corps={corps} /></BlocSecurise>
              )}
            </div>
      </PanneauEtape>

      <PanneauEtape
        etape={ETAPES_ANALYSE[4]}
        numero={5}
        actif={etape === ETAPES_ANALYSE[4].id}
        description="Projections dans le temps, analyses métier et tableau croisé dynamique."
        precedente={ETAPES_ANALYSE[3]}
        suivante={ETAPES_ANALYSE[5]}
        onChoisir={choisirEtape}
      >
            <div id="sec-previsions">
              <BlocSecurise nom="Prévisions"><ModulePrevisions entetes={entetes} corps={corps} /></BlocSecurise>
            </div>
            {resultatActif && (
              <BlocSecurise nom="Analyses métier">
              <Depliant id="sec-metier" titre="Analyses métier" detail="Pareto / ABC · évolution · segments clients · fidélité">
                <AnalysesMetier
                  entetes={entetes}
                  corps={corps}
                  statistiques={resultatActif.statistiques}
                  mesures={(resultatActif.mesures ?? []).map((m) => m.colonne)}
                />
              </Depliant>
              </BlocSecurise>
            )}

            <div id="sec-tdc">
              <BlocSecurise nom="Tableau croisé"><TableauCroiseDynamique key={`t-${nomFichier}`} entetes={entetes} corps={corps} /></BlocSecurise>
            </div>
      </PanneauEtape>

      <PanneauEtape
        etape={ETAPES_ANALYSE[5]}
        numero={6}
        actif={etape === ETAPES_ANALYSE[5].id}
        description="Récupérez votre analyse dans le format qui vous convient."
        imprimer={false}
        precedente={ETAPES_ANALYSE[4]}
        onChoisir={choisirEtape}
      >
            <div className="grid gap-3 sm:grid-cols-2">
              <ChoixExport
                icone={<Presentation className="w-5 h-5 text-blue-600 dark:text-blue-400" />}
                titre="Présentation PowerPoint"
                description={`La synthèse et ${graphiquesPourPptx.length} graphique${graphiquesPourPptx.length > 1 ? "s" : ""}, une diapositive par graphique. Choisissez-les à l'étape 4 avec « Dans le PPTX ».`}
                action={exportPptxEnCours ? "Création de la présentation…" : "Télécharger le PowerPoint"}
                enCours={exportPptxEnCours}
                onClick={telechargerPowerPoint}
                principal
              />
              <ChoixExport
                icone={<FileText className="w-5 h-5 text-sky-600 dark:text-sky-400" />}
                titre="Rapport Word"
                description="Le rapport rédigé : synthèse, statistiques et graphiques, modifiable dans Word."
                action={exportWordEnCours ? "Rédaction du rapport…" : "Télécharger le rapport Word"}
                enCours={exportWordEnCours}
                onClick={telechargerWord}
              />
              <ChoixExport
                icone={<FileSpreadsheet className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />}
                titre="Classeur Excel"
                description="Vos données préparées (filtres et colonnes calculées appliqués), prêtes à réutiliser."
                action={exportExcelEnCours ? "Export en cours…" : "Télécharger le classeur Excel"}
                enCours={exportExcelEnCours}
                onClick={telechargerExcelPropre}
              />
              <ChoixExport
                icone={<Printer className="w-5 h-5 text-slate-600 dark:text-slate-300" />}
                titre="Document PDF"
                description="Toutes les étapes de l'analyse sur une page imprimable, à enregistrer en PDF."
                action="Imprimer ou enregistrer en PDF"
                onClick={imprimerRapport}
              />
            </div>
      </PanneauEtape>
    </div>
  );
}

/**
 * Répartitions des principales mesures, dessinées : un chiffre clé par mesure, puis un classement en barres
 * par dimension (valeur et part du total). Remplace les longues phrases « A (12, 30 %), B (8, 20 %)… ».
 */
function RepartitionsVisuelles({
  mesures,
}: {
  mesures: {
    colonne: string;
    operation: "somme" | "moyenne";
    totalGlobal: number | null;
    repartitions: { dimension: string; nbCategories: number; lignes: { valeur: string; total: number; part: number | null }[] }[];
  }[];
}) {
  const nombre = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 2 });
  const avecTotal = mesures.filter((m) => m.totalGlobal !== null);
  const cartes = mesures.flatMap((m) => m.repartitions.filter((r) => r.lignes.length > 0).map((r) => ({ m, r })));

  return (
    <div className="space-y-3 sm:space-y-4">
      {avecTotal.length > 0 && (
        <div className={`${carteStyle} flex flex-wrap divide-x divide-slate-100 dark:divide-slate-800`}>
          {avecTotal.map((m) => (
            <div key={m.colonne} className="flex-1 min-w-[9rem] px-4 py-3 sm:px-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                {nettoyerNomAffichage(m.colonne)}, au total
              </p>
              <p className="text-xl sm:text-2xl font-bold tabular-nums text-blue-700 dark:text-blue-300 leading-tight">
                {nombre(m.totalGlobal as number)}
              </p>
            </div>
          ))}
        </div>
      )}

      {cartes.length > 0 && (
        <div className="grid gap-2.5 sm:gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))]">
          {cartes.map(({ m, r }) => {
            const max = Math.max(...r.lignes.map((l) => Math.abs(l.total)), 0) || 1;
            return (
              <div
                key={`${m.colonne}-${r.dimension}`}
                className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl sm:rounded-2xl p-3 sm:p-4 shadow-xs"
              >
                <div className="flex items-baseline justify-between gap-2 mb-2.5">
                  <h2 className="font-bold text-xs sm:text-[13px] text-slate-800 dark:text-slate-100 leading-snug">
                    {nettoyerNomAffichage(m.colonne)}
                    <span className="font-medium text-slate-500 dark:text-slate-400"> par {nettoyerNomAffichage(r.dimension)}</span>
                  </h2>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">{m.operation === "somme" ? "total" : "moyenne"}</span>
                </div>
                <ul className="space-y-2">
                  {r.lignes.map((l) => (
                    <li key={l.valeur}>
                      <div className="flex items-baseline justify-between gap-2 text-[11px] sm:text-xs">
                        <span className="truncate text-slate-700 dark:text-slate-300" title={l.valeur}>{l.valeur}</span>
                        <span className="shrink-0 tabular-nums font-semibold text-slate-900 dark:text-white">
                          {nombre(l.total)}
                          {l.part !== null && (
                            <span className="ml-1.5 font-medium text-slate-500 dark:text-slate-400">{nombre(l.part)} %</span>
                          )}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-blue-600"
                          style={{ width: `${Math.max(2, (Math.abs(l.total) / max) * 100)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
                {r.nbCategories > r.lignes.length && (
                  <p className="mt-2.5 text-[10px] text-slate-500 dark:text-slate-400">
                    {r.lignes.length} premiers sur {r.nbCategories}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function CarteSyntheseItem({ bloc }: { bloc: { type: string; texte: string }; index: number }) {
  const textePropre = nettoyerNomAffichage(bloc.texte);
  const parties = textePropre.split(/:(.+)/);
  let titre = parties.length > 1 ? parties[0].trim() : "Point clé";
  const contenu = parties.length > 1 ? parties[1].trim() : textePropre;

  if (titre.toLowerCase() === "point cle" || titre.toLowerCase() === "point clé") {
    if (/lignes?|champ/i.test(contenu)) titre = "Périmètre audité";
    else if (/manquant|cellule|doublon/i.test(contenu)) titre = "Intégrité des données";
    else titre = "Constat analytique";
  }

  let icone = <TrendingUp className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />;
  let badgeTexte = "Indicateur";

  if (bloc.type === "categorie") {
    icone = <PieChart className="w-3.5 h-3.5 text-slate-600" />;
    badgeTexte = "Catégorie";
  } else if (bloc.type === "numerique") {
    icone = <BarChart3 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />;
    badgeTexte = "Chiffres";
  } else if (bloc.type === "intro") {
    icone = <Database className="w-3.5 h-3.5 text-slate-600" />;
    badgeTexte = "Périmètre";
  } else if (bloc.type === "qualite") {
    // L'alerte n'apparaît que s'il manque réellement des valeurs
    const complet = /^(aucune|no) /i.test(contenu);
    icone = complet ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" /> : <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />;
    badgeTexte = "Qualité";
  } else if (bloc.type === "correlation") {
    icone = <Link2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />;
    badgeTexte = "Relation";
  } else if (bloc.type === "test") {
    icone = <FlaskConical className="w-3.5 h-3.5 text-emerald-700" />;
    badgeTexte = "Test";
  }

  const partiesTexte = contenu.split(/(\d+(?:[.,]\d+)?\s*%)/g);

  return (
    <div className="flex gap-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-50 dark:bg-slate-800" title={badgeTexte} aria-hidden="true">
        {icone}
      </span>
      <div className="min-w-0">
        <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">{titre}</h4>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-snug">
          {partiesTexte.map((morceau, i) =>
            /(\d+(?:[.,]\d+)?\s*%)/.test(morceau) ? (
              <strong key={i} className="font-semibold text-blue-700 dark:text-blue-300">
                {morceau}
              </strong>
            ) : (
              morceau
            )
          )}
        </p>
      </div>
    </div>
  );
}

const EVENEMENT_ETAPE = "datenza:etape";
function abonnerEtape(rappel: () => void) {
  window.addEventListener("hashchange", rappel);
  window.addEventListener(EVENEMENT_ETAPE, rappel);
  return () => {
    window.removeEventListener("hashchange", rappel);
    window.removeEventListener(EVENEMENT_ETAPE, rappel);
  };
}
function lireEtape(): string {
  const id = window.location.hash.slice(1);
  return ETAPES_ANALYSE.some((e) => e.id === id) ? id : ETAPES_ANALYSE[0].id;
}

/** Une case de la bande d'état du fichier : libellé, valeur, précision. */
function Indicateur({
  libelle,
  valeur,
  detail,
  ton,
  action,
}: {
  libelle: string;
  valeur: string;
  detail: string;
  ton?: "bon" | "alerte";
  /** Petit bouton à droite du chiffre (ex. « Remplir » quand des cellules sont vides). */
  action?: ReactNode;
}) {
  return (
    <div className="px-4 py-3 sm:px-5 sm:py-4 min-w-0">
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{libelle}</p>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xl sm:text-2xl font-bold tabular-nums text-slate-900 dark:text-white leading-tight">{valeur}</p>
        {action}
      </div>
      <p
        className={`text-[11px] truncate ${
          ton === "bon" ? "text-emerald-700 dark:text-emerald-400" : ton === "alerte" ? "text-amber-700 dark:text-amber-400" : "text-slate-500 dark:text-slate-400"
        }`}
      >
        {detail}
      </p>
    </div>
  );
}

/** Un format d'export : ce qu'il contient et le bouton pour l'obtenir. */
function ChoixExport({
  icone,
  titre,
  description,
  action,
  onClick,
  enCours = false,
  principal = false,
}: {
  icone: ReactNode;
  titre: string;
  description: string;
  action: string;
  onClick: () => void;
  enCours?: boolean;
  principal?: boolean;
}) {
  return (
    <div className={`${carteStyle} p-4 sm:p-5 flex flex-col gap-3 ${principal ? "ring-1 ring-blue-200 dark:ring-blue-900" : ""}`}>
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-800" aria-hidden="true">
          {icone}
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{titre}</h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{description}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onClick}
        disabled={enCours}
        aria-busy={enCours}
        className={`mt-auto inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition cursor-pointer disabled:opacity-60 disabled:cursor-wait ${
          principal
            ? "bg-blue-600 text-white hover:bg-blue-700 shadow-sm"
            : "border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-blue-300 hover:text-blue-700 dark:hover:text-blue-300"
        }`}
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        {action}
      </button>
    </div>
  );
}

function Depliant({
  id,
  titre,
  detail,
  children,
  parDefautOuvert = false,
}: {
  id?: string;
  titre: string;
  detail: string;
  children: ReactNode;
  parDefautOuvert?: boolean;
}) {
  return (
    <details id={id} className={`group ${carteStyle} scroll-mt-24`} open={parDefautOuvert}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-2xl px-4 sm:px-5 py-3 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-500 [&::-webkit-details-marker]:hidden">
        <span className="flex flex-col sm:flex-row sm:items-baseline gap-0.5 sm:gap-3">
          <span className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white leading-tight">
            {titre}
          </span>
          <span className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium">{detail}</span>
        </span>
        <ChevronDown
          className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 text-slate-500 dark:text-slate-400 transition-transform group-open:rotate-180 print:hidden"
          aria-hidden
        />
      </summary>
      <div className="border-t border-slate-100 px-3 sm:px-6 py-3.5 sm:py-5 dark:border-slate-800">{children}</div>
    </details>
  );
}

const LIBELLES_TYPE: Record<string, { texte: string; classe: string }> = {
  numerique: { texte: "Nombre", classe: "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300" },
  categorielle: { texte: "Catégorie", classe: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300" },
  date: { texte: "Temps", classe: "bg-cyan-50 text-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-300" },
  booleen: { texte: "Oui / Non", classe: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300" },
  identifiant: { texte: "Identifiant", classe: "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300" },
};

/**
 * Fiche d'une colonne : ce qu'elle contient, dessiné.
 *  - nombre : moyenne et médiane en avant, puis l'étendue min → max avec la zone où se trouve la moitié des valeurs ;
 *  - catégorie : les valeurs les plus fréquentes en barres ;
 *  - temps : la période couverte ; oui/non : la proportion ; identifiant : l'unicité.
 * Le taux de remplissage est une fine barre en bas de fiche.
 */
function CarteStatistique({
  nom,
  info,
}: {
  nom: string;
  info: { type: string; tauxRemplissage: number; nbVides: number; stats: Record<string, unknown> };
}) {
  const type = LIBELLES_TYPE[info.type] ?? LIBELLES_TYPE.categorielle;
  const s = info.stats;
  const nombre = (v: number | null | undefined) =>
    v === null || v === undefined || Number.isNaN(v)
      ? "—"
      : v.toLocaleString("fr-FR", { maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : 2 });

  let corpsFiche: ReactNode = null;

  if (info.type === "numerique") {
    const n = s as unknown as Num & { q1?: number | null; q3?: number | null; somme?: number | null };
    const min = n.min ?? 0;
    const max = n.max ?? 0;
    const etendue = max - min;
    const pos = (v: number | null | undefined) => (etendue > 0 && v !== null && v !== undefined ? Math.min(100, Math.max(0, ((v - min) / etendue) * 100)) : 0);
    corpsFiche = (
      <>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <p className="text-[9px] sm:text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">Moyenne</p>
            <p className="text-sm sm:text-base font-black tabular-nums text-slate-900 dark:text-white leading-tight">{nombre(n.moyenne)}</p>
          </div>
          <div>
            <p className="text-[9px] sm:text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">Médiane</p>
            <p className="text-sm sm:text-base font-black tabular-nums text-slate-900 dark:text-white leading-tight">{nombre(n.mediane)}</p>
          </div>
        </div>
        {etendue > 0 && (
          <div title="Trait : médiane. Zone foncée : la moitié centrale des valeurs.">
            <div className="relative h-2 rounded-full bg-slate-100 dark:bg-slate-800">
              {n.q1 !== null && n.q1 !== undefined && n.q3 !== null && n.q3 !== undefined && (
                <div
                  className="absolute top-0 h-full rounded-full bg-blue-500/70"
                  style={{ left: `${pos(n.q1)}%`, width: `${Math.max(1.5, pos(n.q3) - pos(n.q1))}%` }}
                />
              )}
              <div className="absolute -top-0.5 h-3 w-0.5 bg-slate-900 dark:bg-white" style={{ left: `${pos(n.mediane)}%` }} />
            </div>
            <div className="flex justify-between text-[9px] sm:text-[10px] text-slate-500 dark:text-slate-400 tabular-nums mt-1">
              <span>min {nombre(n.min)}</span>
              <span>max {nombre(n.max)}</span>
            </div>
          </div>
        )}
        {n.atypiques > 0 && (
          <p className="text-[10px] sm:text-[11px] font-semibold text-amber-700 dark:text-amber-400">
            {n.atypiques} valeur{n.atypiques > 1 ? "s" : ""} très éloignée{n.atypiques > 1 ? "s" : ""} des autres
          </p>
        )}
      </>
    );
  } else if (info.type === "categorielle") {
    const c = s as unknown as Cat;
    corpsFiche =
      c.nbCategoriesDistinctes === 1 ? (
        <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
          Valeur unique : <strong className="text-slate-900 dark:text-white">{c.topValeurs[0]?.valeur}</strong>
        </p>
      ) : (
        <>
          <p className="text-[10px] text-slate-500 dark:text-slate-400">
            {nombre(c.nbCategoriesDistinctes)} valeurs différentes
          </p>
          <ul className="space-y-1.5">
            {c.topValeurs.slice(0, 3).map((t) => (
              <li key={t.valeur}>
                <div className="flex justify-between gap-2 text-[10px] sm:text-xs">
                  <span className="truncate text-slate-700 dark:text-slate-300" title={t.valeur}>{t.valeur}</span>
                  <span className="shrink-0 tabular-nums font-semibold text-slate-900 dark:text-white">
                    {nombre(t.effectif)} <span className="font-medium text-slate-500 dark:text-slate-400">{nombre(t.pourcentage)} %</span>
                  </span>
                </div>
                <div className="mt-0.5 h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full rounded-full bg-blue-600" style={{ width: `${Math.max(2, t.pourcentage)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </>
      );
  } else if (info.type === "date") {
    const d = s as unknown as Dat;
    const jour = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
    corpsFiche = d.n ? (
      <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
        Du <strong className="text-slate-900 dark:text-white tabular-nums">{jour(d.min)}</strong> au{" "}
        <strong className="text-slate-900 dark:text-white tabular-nums">{jour(d.max)}</strong>
      </p>
    ) : (
      <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">Périodes (mois, trimestres, rangs…)</p>
    );
  } else if (info.type === "booleen") {
    const b = s as unknown as Boo;
    const total = b.vrai + b.faux || 1;
    corpsFiche = (
      <>
        <div className="flex h-2 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800">
          <div className="h-full bg-emerald-500" style={{ width: `${(b.vrai / total) * 100}%` }} />
        </div>
        <div className="flex justify-between text-[10px] sm:text-xs tabular-nums">
          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Oui {nombre(b.vrai)}</span>
          <span className="text-slate-500 dark:text-slate-400">Non {nombre(b.faux)}</span>
        </div>
      </>
    );
  } else {
    const d = s as unknown as Ident;
    corpsFiche = (
      <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
        <strong className="text-slate-900 dark:text-white tabular-nums">{nombre(d.distincts)}</strong> valeurs différentes
        {d.unicite >= 100 ? " — aucune répétition" : ` — ${nombre(d.unicite)} % d'unicité`}
      </p>
    );
  }

  const rempli = info.tauxRemplissage;
  return (
    <div className={`${carteStyle} p-3 sm:p-4 flex flex-col gap-2.5`}>
      <div className="flex justify-between items-center gap-2">
        <span className="font-bold text-xs sm:text-sm truncate text-slate-900 dark:text-slate-100" title={nom}>
          {nettoyerNomAffichage(nom)}
        </span>
        <span className={`text-[9px] sm:text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${type.classe}`}>{type.texte}</span>
      </div>
      <div className="space-y-2 flex-1">{corpsFiche}</div>
      <div title={`${rempli} % de cellules remplies`}>
        <div className="h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div className={`h-full rounded-full ${rempli >= 100 ? "bg-emerald-500" : rempli >= 80 ? "bg-amber-400" : "bg-rose-500"}`} style={{ width: `${rempli}%` }} />
        </div>
        <p className="text-[9px] sm:text-[10px] text-slate-500 dark:text-slate-400 mt-1">
          {rempli >= 100 ? "Entièrement remplie" : `${nombre(info.nbVides)} cellule${info.nbVides > 1 ? "s" : ""} vide${info.nbVides > 1 ? "s" : ""} (${nombre(100 - rempli)} %)`}
        </p>
      </div>
    </div>
  );
}

/** Jauge de -1 à +1 : la barre part du centre, vers la droite (bleu) si positif, vers la gauche (rose) si négatif. */
function JaugeCorrelation({ r }: { r: number }) {
  const a = Math.min(1, Math.abs(r));
  const force = a >= 0.8 ? "très forte" : a >= 0.6 ? "forte" : a >= 0.4 ? "modérée" : a >= 0.2 ? "faible" : "quasi nulle";
  return (
    <div className="pt-2">
      <div className="relative h-1.5 rounded-full bg-slate-100 dark:bg-slate-800">
        <div
          className={`absolute top-0 h-full rounded-full ${r >= 0 ? "bg-blue-600" : "bg-rose-500"}`}
          style={r >= 0 ? { left: "50%", width: `${a * 50}%` } : { right: "50%", width: `${a * 50}%` }}
        />
        <div className="absolute -top-0.5 left-1/2 h-2.5 w-px bg-slate-400" />
      </div>
      <div className="flex justify-between text-[9px] text-slate-500 dark:text-slate-400 mt-1">
        <span>−1 inverse</span>
        <span className={`font-semibold ${r >= 0 ? "text-blue-700 dark:text-blue-400" : "text-rose-600 dark:text-rose-400"}`}>
          {force}, {r >= 0 ? "dans le même sens" : "en sens inverse"}
        </span>
        <span>+1 directe</span>
      </div>
    </div>
  );
}

function Ligne({ l, v, fort }: { l: string; v: string; fort?: boolean }) {
  return (
    <div
      className={`flex justify-between items-center gap-1.5 text-[10px] sm:text-xs ${
        fort ? "font-bold text-blue-600 dark:text-blue-400" : "text-slate-600 dark:text-slate-400"
      }`}
    >
      <span className="truncate">{l}</span>
      <span className="whitespace-nowrap font-semibold font-mono shrink-0">{v}</span>
    </div>
  );
}