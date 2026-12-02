import pptxgen from "pptxgenjs";
import { PALETTE_SERIES } from "./themeGraphique";
import { ETAPES_RAPPORT, titreEtape, type IdEtapeRapport } from "./etapes";
import { trierChronologiquement } from "./dates";
import { expliquerGraphique } from "./graphique";
import { parseNombre } from "./utils";
import {
  AVERTISSEMENT_TESTS,
  detailTechnique,
  interpreterTest,
  resumeTest,
  LIBELLES_VERDICT,
  questionTest,
  trierTests,
  verdictTest,
  type ComparaisonGroupes,
  type TestStatistique,
} from "./testsStatistiques";

// =========================================================================
// INTERFACES & TYPES EXPORTÉS
// =========================================================================
export interface ElementPptxExport {
  id: string | number;
  typeVisuel?: "graphique" | "tdc" | "carte" | "prevision";
  titre: string;
  sousTitre?: string;
  image?: string; // Capture Base64 haute résolution (Carte, Recharts, TCD)
  chartType?: "bar" | "line" | "pie" | "doughnut";
  labels?: string[];
  datasets?: {
    label: string;
    data: number[];
    backgroundColor?: string | string[];
    borderColor?: string;
  }[];
  donneesTableau?: {
    entetes: string[];
    lignes: (string | number)[][];
  };
  interpretation?: string;
}

export interface GraphiqueExport {
  id: number | string;
  titre: string;
  type: string;
  image?: string; // Capture Base64
  labels: string[];
  datasets: {
    label: string;
    data: (number | null)[];
    backgroundColor?: string | string[];
    borderColor?: string;
  }[];
  interpretation?: string;
  /** Champs des graphiques avancés (voir GraphiqueEpingle) : nuage, titres d'axes, constats et indicateurs calculés. */
  nuage?: { series: { nom: string; points: { x: number; y: number }[] }[] };
  axes?: { x?: string; y?: string; y2?: string };
  constats?: { titre: string; texte: string }[];
  indicateurs?: { titre: string; valeur: string; detail: string }[];
}

/**
 * Ce qu'une diapositive « analyse visuelle » sait afficher : un graphique épinglé (GraphiqueExport) ou un élément
 * ajouté depuis un module (ElementPptxExport), avec les options de présentation transmises par l'écran.
 */
interface ElementDiapo {
  id: number | string;
  titre: string;
  sousTitre?: string;
  type?: string;
  typeVisuel?: ElementPptxExport["typeVisuel"];
  chartType?: string;
  image?: string;
  labels?: string[];
  datasets?: {
    label: string;
    data: (number | null)[];
    backgroundColor?: string | string[];
    borderColor?: string;
    /** Graphique combiné : nature de la série et axe des valeurs. */
    type?: "bar" | "line";
    yAxisID?: string;
  }[];
  donneesTableau?: ElementPptxExport["donneesTableau"];
  interpretation?: string;
  nuage?: GraphiqueExport["nuage"];
  axes?: GraphiqueExport["axes"];
  constats?: GraphiqueExport["constats"];
  indicateurs?: GraphiqueExport["indicateurs"];
  horizontal?: boolean;
  empile?: boolean;
}

export interface BlocRapportExport {
  type: string;
  texte: string;
}

export interface DonneesExportPptx {
  nomProjet: string;
  entetes: string[];
  corps: (string | number | boolean | null | undefined)[][];
  analyse?: {
    statistiques?: Record<string, unknown>;
    correlations?: { colonneA: string; colonneB: string; coefficient: number; interpretation?: string; pValeur?: number; significative?: boolean }[];
    tests?: TestStatistique[];
    lignesInitiales?: number;
    colonnesInitiales?: number;
    doublonsPures?: number;
    tauxRemplissage?: number;
  } | null;
  rapport?: BlocRapportExport[];
  graphiquesEpingles?: GraphiqueExport[];
  elementsSelectionnes?: ElementPptxExport[];
  syntheseCorrelationsIA?: string;
  tdcManuel?: {
    entetes: string[];
    lignes: (string | number)[][];
    titre?: string;
    sousTitre?: string;
    /** Mise en page calculée pour un tableau généré automatiquement (largeurs en pouces). */
    colWidths?: number[];
    tableWidthTotal?: number;
    posX?: number;
  };
}

// Charte Cobalt Executive (Norme Rapport de Direction)
const COULEURS = {
  fondSombre: "0F172A",       // Slate 900
  fondCartouche: "1E293B",    // Slate 800
  fondClair: "F8FAFC",        // Slate 50
  fondCarte: "FFFFFF",        // Blanc pur
  fondSubtil: "F1F5F9",       // Slate 100
  textePrincipal: "0F172A",   // Slate 900
  texteSecondaire: "475569",  // Slate 600
  texteDiscret: "64748B",     // Slate 500
  texteBlanc: "FFFFFF",
  bleuCobalt: "1D4ED8",       // Cobalt Institutionnel
  bleuAccent: "2563EB",       // Cobalt lumineux
  bleuLeger: "EFF6FF",        // Tint bleu clair
  cyan: "0284C7",             // Cyan profond
  vert: "059669",             // Émeraude corporate
  vertLeger: "ECFDF5",
  ambre: "D97706",            // Ambre corporate
  ambreLeger: "FFFBEB",
  rose: "DC2626",             // Rouge alerte
  roseLeger: "FEF2F2",
  bordure: "E2E8F0",          // Ligne séparatrice
  bordureForte: "CBD5E1",
};

// Même palette que l'écran (lib/analyse/themeGraphique.ts), sans le « # » attendu par PowerPoint
const PALETTE_CHARTS = PALETTE_SERIES.map((c) => c.slice(1).toUpperCase());

function parserNombreLocal(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  if (typeof val === "number") return isNaN(val) ? null : val;
  return parseNombre(val);
}

/** Nettoie en profondeur les noms de variables, fichiers et colonnes */
export function nettoyerNomMetier(nom?: string): string {
  if (!nom) return "";
  let s = String(nom).trim();

  // Supprimer les extensions de fichiers et préfixes techniques
  s = s.replace(/\.(xlsx|xls|csv|json)/gi, "");
  s = s.replace(/^(datenza\s*audit|datenza_audit)[\s_]*/gi, "");
  s = s.replace(/RGPH\d{4}_region_/gi, "").replace(/rgph\d{4}_/gi, "");
  
  if (/^comparatif\s*\(/i.test(s)) {
    s = s.replace(/^comparatif\s*\(/i, "").replace(/\)\s*$/, "");
  }

  s = s.replace(/_sous_prefectures/gi, " (Sous-préf.)");
  s = s.replace(/_/g, " ");

  // Décoller les mots attachés (CamelCase ou PascalCase)
  s = s.replace(/([a-z])([A-Z])/g, "$1 $2");

  // Dictionnaire de correspondances soignées
  const mapping: Record<string, string> = {
    "taillemoyennemenage": "Taille moyenne du ménage",
    "taille moyenne menage": "Taille moyenne du ménage",
    "rapportmasculinite": "Rapport de masculinité",
    "rapport masculinite": "Rapport de masculinité",
    "populationtotale": "Population totale",
    "population totale": "Population totale",
    "sousprefecture": "Sous-préfecture",
    "sous prefecture": "Sous-préfecture",
    "departement": "Département",
    "fichier source": "Fichier source",
    "fichiersource": "Fichier source",
    "poro": "Région du Poro",
    "gbeke": "Région de Gbêkê",
    "gbeke (sous-préf.)": "Région de Gbêkê (Sous-préf.)",
    "poro (sous-préf.)": "Région du Poro (Sous-préf.)",
  };

  const cle = s.toLowerCase().replace(/\s+/g, " ").trim();
  if (mapping[cle]) return mapping[cle];

  return s.charAt(0).toUpperCase() + s.slice(1).trim();
}

/** Nettoie tout résidu de syntaxe Markdown ou format brut pour document institutionnel */
function nettoyerTexteProfessionnel(texte?: string): string {
  if (!texte) return "";
  const t = texte
    .replace(/^#+\s+/gm, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/_{1,2}(.*?)_{1,2}/g, "$1")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/✨|🤖|💡|🎯|🔥|⚠/g, "")
    .replace(/\.xlsx|\.csv/gi, "")
    .replace(/RGPH2021region([a-zA-Z]+)sousprefectures/gi, "$1")
    .replace(/Taillemoyennemenage/gi, "Taille moyenne du ménage")
    .replace(/Rapport_masculinite/gi, "Rapport de masculinité")
    .replace(/Population_totale/gi, "Population totale")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return t;
}

/**
 * En-tête de diapositive : l'étape de l'analyse (« 3. Statistiques », comme dans l'application), le titre,
 * et à droite le rappel des cinq étapes, celle en cours en bleu.
 */
function ajouterEnteteSlide(slide: pptxgen.Slide, etape: IdEtapeRapport, titre: string, pptx: pptxgen, complement?: string) {
  slide.addShape(pptx.ShapeType.rect, {
    x: 0, y: 0, w: 13.33, h: 0.08, fill: { color: COULEURS.bleuCobalt }, line: { color: COULEURS.bleuCobalt },
  });

  slide.addText(complement ? `${titreEtape(etape)}, ${complement}` : titreEtape(etape), {
    x: 0.8, y: 0.38, w: 5.2, h: 0.26, fontFace: "Calibri", fontSize: 11, bold: true, color: COULEURS.bleuCobalt,
  });

  slide.addText(
    ETAPES_RAPPORT.map((e, i) => ({
      text: `${i + 1}. ${e.titre}${i < ETAPES_RAPPORT.length - 1 ? "     " : ""}`,
      options: { bold: e.id === etape, color: e.id === etape ? COULEURS.bleuCobalt : "94A3B8" },
    })),
    { x: 6.0, y: 0.38, w: 6.53, h: 0.26, fontFace: "Calibri", fontSize: 8.5, align: "right" as const }
  );

  slide.addText(titre, {
    x: 0.8, y: 0.68, w: 11.73, h: 0.45, fontFace: "Calibri", fontSize: 19, bold: true, color: COULEURS.textePrincipal, fit: "shrink",
  });

  slide.addShape(pptx.ShapeType.line, {
    x: 0.8, y: 1.22, w: 11.73, h: 0, line: { color: COULEURS.bordure, width: 1 },
  });
}

const COULEUR_VERDICT = { demontre: COULEURS.vert, faible: COULEURS.ambre, nonDemontre: COULEURS.texteDiscret, redondant: COULEURS.texteDiscret } as const;
const MAX_LIGNES_TABLE_TESTS = 8;
const MAX_SLIDES_ECARTS = 2;

const nfPptx = (x: number) => x.toLocaleString("fr-FR", { maximumFractionDigits: Math.abs(x) >= 100 ? 0 : 2 });

/** Une corrélation lue en mots simples : force, sens, et ce que ça veut dire concrètement. */
function lireCorrelation(c: { colonneA: string; colonneB: string; coefficient: number; pValeur?: number }) {
  const a = Math.abs(c.coefficient);
  const A = `« ${nettoyerNomMetier(c.colonneA)} »`, B = `« ${nettoyerNomMetier(c.colonneB)} »`;
  const nonProuve = typeof c.pValeur === "number" && c.pValeur >= 0.05;
  if (a < 0.2 || nonProuve) {
    return { force: "Aucun", couleur: COULEURS.texteDiscret, phrase: `Pas de rapport : connaître ${A} ne dit rien sur ${B}.` };
  }
  const force = a >= 0.7 ? "Fort" : a >= 0.4 ? "Moyen" : "Faible";
  const degre = a >= 0.7 ? "presque toujours" : a >= 0.4 ? "en général" : "un peu, sans régularité";
  if (c.coefficient > 0) {
    return { force, couleur: a >= 0.7 ? COULEURS.vert : COULEURS.bleuCobalt, phrase: `Quand ${A} augmente, ${B} augmente aussi (${degre}).` };
  }
  return { force, couleur: COULEURS.rose, phrase: `Quand ${A} augmente, ${B} baisse (${degre}).` };
}

/** Tableau des tests, puis une diapositive par écart démontré (boîtes à moustaches dessinées en formes). */
function ajouterSlidesTests(pptx: pptxgen, testsBruts: TestStatistique[]) {
  if (!testsBruts.length) return;
  const tests = trierTests(testsBruts);

  // --- Diapositive de synthèse : question, verdict, preuve ---
  const slide = pptx.addSlide();
  slide.background = { color: COULEURS.fondClair };
  ajouterEnteteSlide(slide, "statistiques", "Ce que les données prouvent, et ce qu'elles ne prouvent pas", pptx, "tests");

  const entete = (text: string, align: "left" | "center" = "left") => ({
    text, options: { bold: true, fill: { color: COULEURS.fondSombre }, color: COULEURS.texteBlanc, fontSize: 10, align },
  });
  const visibles = tests.slice(0, MAX_LIGNES_TABLE_TESTS);
  const lignes = [
    [entete("Question posée"), entete("Réponse", "center"), entete("Ce que ça veut dire")],
    ...visibles.map((t, i) => {
      const v = verdictTest(t);
      const fond = { color: i % 2 === 0 ? COULEURS.fondCarte : COULEURS.fondClair };
      return [
        { text: questionTest(t), options: { bold: true, fill: fond, fontSize: 9.5 } },
        { text: LIBELLES_VERDICT[v], options: { bold: true, align: "center" as const, fill: fond, color: COULEUR_VERDICT[v], fontSize: 9.5 } },
        { text: resumeTest(t), options: { fill: fond, fontSize: 9, color: COULEURS.textePrincipal } },
      ];
    }),
  ];
  slide.addTable(lignes, {
    x: 0.8, y: 1.45, w: 7.6, colW: [2.9, 1.3, 3.4], fontFace: "Calibri", border: { pt: 0.75, color: COULEURS.bordure },
  });
  if (tests.length > visibles.length) {
    slide.addText(`${tests.length - visibles.length} autre(s) question(s) sans réponse prouvée. Le détail des calculs est dans l'export Excel.`, {
      x: 0.8, y: 6.55, w: 7.6, h: 0.3, fontFace: "Calibri", fontSize: 9, italic: true, color: COULEURS.texteDiscret,
    });
  }

  // Panneau « À retenir »
  slide.addShape(pptx.ShapeType.roundRect, {
    x: 8.65, y: 1.45, w: 3.85, h: 5.4, rectRadius: 0.08, fill: { color: COULEURS.fondCarte }, line: { color: COULEURS.bordure, width: 1 },
  });
  slide.addShape(pptx.ShapeType.rect, {
    x: 8.65, y: 1.45, w: 3.85, h: 0.45, fill: { color: COULEURS.fondCartouche }, line: { color: COULEURS.fondCartouche },
  });
  slide.addText("À retenir", {
    x: 8.9, y: 1.55, w: 3.4, h: 0.25, fontFace: "Calibri", fontSize: 9, bold: true, color: COULEURS.texteBlanc, charSpacing: 1,
  });
  const demontres = tests.filter((t) => verdictTest(t) === "demontre").slice(0, 2);
  const retenir = demontres.length
    ? demontres.map((t) => `• ${interpreterTest(t)}`).join("\n\n")
    : "• Rien n'est prouvé : les différences visibles dans les tableaux et graphiques peuvent venir du hasard. Ne pas fonder de décision sur elles seules.";
  slide.addText(retenir, {
    x: 8.9, y: 2.05, w: 3.4, h: 3.55, fontFace: "Calibri", fontSize: 9.5, color: COULEURS.textePrincipal, lineSpacingMultiple: 1.2, valign: "top", fit: "shrink",
  });
  slide.addText(AVERTISSEMENT_TESTS.fr, {
    x: 8.9, y: 5.65, w: 3.4, h: 1.1, fontFace: "Calibri", fontSize: 8, italic: true, color: COULEURS.texteDiscret, valign: "bottom", fit: "shrink",
  });

  // --- Une diapositive par écart démontré : boîtes à moustaches ---
  const ecarts = tests.filter((t): t is ComparaisonGroupes => t.type === "comparaison" && verdictTest(t) === "demontre").slice(0, MAX_SLIDES_ECARTS);
  for (const t of ecarts) {
    const sl = pptx.addSlide();
    sl.background = { color: COULEURS.fondClair };
    ajouterEnteteSlide(sl, "statistiques", `${t.mesure} selon ${t.dimension}`, pptx, "écart prouvé");

    const groupes = t.groupes;
    const min = Math.min(...groupes.map((g) => g.moustacheBasse));
    const max = Math.max(...groupes.map((g) => g.moustacheHaute));
    const etendue = max - min || 1;
    const x0 = 2.9, largeur = 5.4;
    const X = (v: number) => x0 + ((v - min) / etendue) * largeur;
    const pas = Math.min(1.0, 4.3 / groupes.length);
    const hBoite = pas * 0.55;

    sl.addShape(pptx.ShapeType.roundRect, {
      x: 0.8, y: 1.45, w: 7.75, h: 5.4, rectRadius: 0.08, fill: { color: COULEURS.fondCarte }, line: { color: COULEURS.bordure, width: 1 },
    });
    groupes.forEach((g, i) => {
      const yc = 1.8 + i * pas + pas / 2;
      sl.addText(`${g.nom} (${g.n})`, {
        x: 0.95, y: yc - 0.15, w: 1.85, h: 0.3, fontFace: "Calibri", fontSize: 9, color: COULEURS.textePrincipal, align: "right" as const, fit: "shrink",
      });
      const trait = { color: COULEURS.texteDiscret, width: 1 };
      sl.addShape(pptx.ShapeType.line, { x: X(g.moustacheBasse), y: yc, w: Math.max(X(g.moustacheHaute) - X(g.moustacheBasse), 0.001), h: 0, line: trait });
      sl.addShape(pptx.ShapeType.line, { x: X(g.moustacheBasse), y: yc - hBoite / 3, w: 0, h: (2 * hBoite) / 3, line: trait });
      sl.addShape(pptx.ShapeType.line, { x: X(g.moustacheHaute), y: yc - hBoite / 3, w: 0, h: (2 * hBoite) / 3, line: trait });
      sl.addShape(pptx.ShapeType.rect, {
        x: X(g.q1), y: yc - hBoite / 2, w: Math.max(X(g.q3) - X(g.q1), 0.02), h: hBoite,
        fill: { color: COULEURS.bleuLeger }, line: { color: COULEURS.bleuAccent, width: 1 },
      });
      sl.addShape(pptx.ShapeType.line, { x: X(g.mediane), y: yc - hBoite / 2, w: 0, h: hBoite, line: { color: COULEURS.bleuCobalt, width: 2 } });
      sl.addShape(pptx.ShapeType.ellipse, {
        x: X(g.moyenne) - 0.05, y: yc - 0.05, w: 0.1, h: 0.1, fill: { color: COULEURS.ambre }, line: { color: COULEURS.fondCarte, width: 0.5 },
      });
    });
    const yAxe = 1.8 + groupes.length * pas + 0.05;
    sl.addText(nfPptx(min), { x: x0 - 0.5, y: yAxe, w: 1, h: 0.25, fontFace: "Calibri", fontSize: 8, color: COULEURS.texteDiscret, align: "center" as const });
    sl.addText(nfPptx(max), { x: x0 + largeur - 0.5, y: yAxe, w: 1, h: 0.25, fontFace: "Calibri", fontSize: 8, color: COULEURS.texteDiscret, align: "center" as const });
    sl.addText(`← valeurs de « ${t.mesure} » plus basses · plus hautes →`, {
      x: x0, y: yAxe, w: largeur, h: 0.25, fontFace: "Calibri", fontSize: 8, color: COULEURS.texteDiscret, align: "center" as const,
    });
    sl.addText(
      `Comment lire : une ligne par groupe (entre parenthèses, son nombre de lignes). La boîte bleue contient la moitié des valeurs du groupe : plus elle est à droite, plus « ${t.mesure} » est élevé. Trait bleu : valeur du milieu. Point orange : moyenne.`,
      { x: 0.95, y: 6.1, w: 7.45, h: 0.6, fontFace: "Calibri", fontSize: 8, italic: true, color: COULEURS.texteDiscret, valign: "top", fit: "shrink" }
    );

    sl.addShape(pptx.ShapeType.roundRect, {
      x: 8.75, y: 1.45, w: 3.75, h: 5.4, rectRadius: 0.08, fill: { color: COULEURS.fondCarte }, line: { color: COULEURS.bordure, width: 1 },
    });
    sl.addShape(pptx.ShapeType.rect, { x: 8.75, y: 1.45, w: 0.1, h: 5.4, fill: { color: COULEURS.vert }, line: { color: COULEURS.vert } });
    sl.addText("En clair", {
      x: 9.05, y: 1.6, w: 3.3, h: 0.25, fontFace: "Calibri", fontSize: 9, bold: true, color: COULEURS.vert, charSpacing: 1,
    });
    sl.addText(interpreterTest(t), {
      x: 9.05, y: 1.95, w: 3.3, h: 3.6, fontFace: "Calibri", fontSize: 10.5, color: COULEURS.textePrincipal, lineSpacingMultiple: 1.25, valign: "top", fit: "shrink",
    });
    sl.addText(`Détail technique : ${detailTechnique(t)} · ${t.nbLignes.toLocaleString("fr-FR")} lignes.`, {
      x: 9.05, y: 5.7, w: 3.3, h: 1.0, fontFace: "Calibri", fontSize: 8, color: COULEURS.texteDiscret, valign: "bottom",
    });
  }
}

/** MOTEUR D'AUTO-AJUSTEMENT DU TABLEAU CROISÉ DYNAMIQUE (TDC) */
function genererTdcAutoAjuste(entetes: string[], corps: DonneesExportPptx["corps"]) {
  const metaColonnes = entetes
    .map((nom, idx) => {
      const nomBas = nom.toLowerCase();
      if (nomBas === "fichier source" || /id|code|dossier|numero|numéro|index/i.test(nomBas)) {
        return null;
      }
      const vals = corps
        .map((l) => l[idx])
        .filter((v) => v !== null && v !== undefined && String(v).trim() !== "" && String(v) !== "nan");
      const nums = vals.map(parserNombreLocal).filter((n): n is number => n !== null);
      const estNum = vals.length > 0 && nums.length / vals.length >= 0.75;
      const estTemps = /mois|date|periode|période|annee|année/i.test(nomBas);
      const distincts = Array.from(new Set(vals.map((v) => String(v).trim())));

      return { idx, nom, estNum, estTemps, nbDistincts: distincts.length, distincts };
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);

  const colonnesNum = metaColonnes.filter((c) => c.estNum);
  const colonnesCat = metaColonnes.filter((c) => !c.estNum && !c.estTemps);
  const colonnesTemps = metaColonnes.filter((c) => c.estTemps);

  const scorerMetrique = (c: typeof colonnesNum[0]) => {
    const n = c.nom.toLowerCase();
    if (/population|habitant|total/i.test(n)) return 12;
    if (/homme|femme/i.test(n)) return 11;
    if (/chiffre|ca|vente/i.test(n)) return 10;
    if (/quantit|volume/i.test(n)) return 9;
    if (/superficie|surface|montant/i.test(n)) return 8;
    return 5;
  };
  const metrique = [...colonnesNum].sort((a, b) => scorerMetrique(b) - scorerMetrique(a))[0] || null;

  const scorerLigne = (c: typeof colonnesCat[0]) => {
    const n = c.nom.toLowerCase();
    if (/departement|sous_prefecture/i.test(n)) return 15;
    if (/region|région/i.test(n)) return 12;
    if (/cat|activit/i.test(n)) return 10;
    return 5;
  };
  const catPourLigne = colonnesCat.filter((c) => c.nbDistincts >= 2 && c.nbDistincts <= 12);
  const dimLigne = [...catPourLigne].sort((a, b) => scorerLigne(b) - scorerLigne(a))[0] || colonnesCat.find((c) => c.nbDistincts >= 2) || colonnesCat[0] || null;

  let dimCol = colonnesTemps.find((c) => c.nbDistincts >= 2 && c.nbDistincts <= 8) || null;
  if (!dimCol) {
    dimCol = colonnesCat.find((c) => c.nom !== dimLigne?.nom && c.nbDistincts >= 2 && c.nbDistincts <= 6) || null;
  }

  if (!dimLigne || !dimCol) return null;

  const entetesColonnes = dimCol.distincts.slice(0, 8).sort();
  const entetesLignes = dimLigne.distincts.slice(0, 10).sort();

  const matrice: Record<string, Record<string, number>> = {};
  entetesLignes.forEach((l) => {
    matrice[l] = {};
    entetesColonnes.forEach((c) => (matrice[l][c] = 0));
  });

  corps.forEach((ligne) => {
    const valL = String(ligne[dimLigne.idx] ?? "").trim();
    const valC = String(ligne[dimCol.idx] ?? "").trim();
    const valM = metrique ? parserNombreLocal(ligne[metrique.idx]) ?? 0 : 1;
    if (matrice[valL] && matrice[valL][valC] !== undefined) {
      matrice[valL][valC] += valM;
    }
  });

  const totauxColonnes = new Array(entetesColonnes.length).fill(0);
  let totalGeneral = 0;

  const tableauLignes: (string | number)[][] = [];

  entetesLignes.forEach((l) => {
    let sommeLigne = 0;
    const rowValues: (string | number)[] = [nettoyerNomMetier(l)];

    entetesColonnes.forEach((c, idxC) => {
      const val = matrice[l][c];
      sommeLigne += val;
      totauxColonnes[idxC] += val;
      rowValues.push(Math.round(val));
    });

    totalGeneral += sommeLigne;
    rowValues.push(Math.round(sommeLigne));
    tableauLignes.push(rowValues);
  });

  const ligneTotaux: (string | number)[] = [
    "Total Général",
    ...totauxColonnes.map((v) => Math.round(v)),
    Math.round(totalGeneral),
  ];
  tableauLignes.push(ligneTotaux);

  const entetesFinales = [
    `${nettoyerNomMetier(dimLigne.nom)} \\ ${nettoyerNomMetier(dimCol.nom)}`,
    ...entetesColonnes.map(nettoyerNomMetier),
    "Total Général",
  ];

  const totalColonnesNb = entetesFinales.length;
  const col0Width = Math.min(Math.max(dimLigne.nom.length * 0.18, 2.5), 3.4);
  const remainingWidth = 11.6 - col0Width;
  const dataColWidth = Math.min(remainingWidth / (totalColonnesNb - 1), 1.8);
  const tableWidthTotal = col0Width + dataColWidth * (totalColonnesNb - 1);
  const colWidths = [col0Width, ...new Array(totalColonnesNb - 1).fill(dataColWidth)];

  return {
    titre: "TABLEAU CROISÉ DYNAMIQUE DE SYNTHÈSE",
    sousTitre: `${metrique ? nettoyerNomMetier(metrique.nom) : "Nombre de lignes"} par ${nettoyerNomMetier(dimLigne.nom)} et ${nettoyerNomMetier(dimCol.nom)}`,
    entetes: entetesFinales,
    lignes: tableauLignes,
    colWidths,
    tableWidthTotal,
    posX: Math.max((13.33 - tableWidthTotal) / 2, 0.8),
  };
}

// Moteur de graphiques de repli avec sélection intelligente de la diversité catégorielle
function autoGenererGraphiques(donnees: DonneesExportPptx): GraphiqueExport[] {
  const { entetes, corps } = donnees;
  const graphiques: GraphiqueExport[] = [];
  if (!entetes.length || !corps.length) return graphiques;

  const colonnesNum: string[] = [];
  const colonnesCat: { nom: string; nbDistincts: number }[] = [];
  let colTemps: string | null = null;

  entetes.forEach((col, idx) => {
    if (col === "Fichier Source" || /id|code|dossier/i.test(col)) return;
    const nomBas = col.toLowerCase();
    const estTemps = /mois|date|periode|période/i.test(nomBas);
    const valeurs = corps.map((l) => l[idx]).filter((v) => v !== null && v !== undefined && String(v).trim() !== "");
    const nums = valeurs.map(parserNombreLocal).filter((n): n is number => n !== null);

    if (estTemps && !colTemps) {
      colTemps = col;
    } else if (valeurs.length > 0 && nums.length / valeurs.length >= 0.8) {
      colonnesNum.push(col);
    } else {
      const distincts = new Set(valeurs.map((v) => String(v).trim()));
      colonnesCat.push({ nom: col, nbDistincts: distincts.size });
    }
  });

  // Prioriser les métriques d'envergure
  colonnesNum.sort((a, b) => {
    const score = (nom: string) => {
      const n = nom.toLowerCase();
      if (/population|habitant|total/i.test(n)) return 10;
      if (/chiffre|ca|vente|montant|volume/i.test(n)) return 9;
      if (/homme|femme/i.test(n)) return 8;
      return 5;
    };
    return score(b) - score(a);
  });

  // 1. Évolution chronologique si dimension temporelle
  if (colTemps && colonnesNum.length > 0) {
    const idxTemps = entetes.indexOf(colTemps);
    const colMesure = colonnesNum[0];
    const idxMesure = entetes.indexOf(colMesure);

    const mapTemps: Record<string, number[]> = {};
    corps.forEach((ligne) => {
      const cle = String(ligne[idxTemps] ?? "").slice(0, 10).trim();
      const num = parserNombreLocal(ligne[idxMesure]);
      if (cle && num !== null) {
        if (!mapTemps[cle]) mapTemps[cle] = [];
        mapTemps[cle].push(num);
      }
    });

    const labelsTries = Object.keys(mapTemps).sort().slice(0, 10);
    const valeurs = labelsTries.map((k) => {
      const arr = mapTemps[k];
      return Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
    });

    if (labelsTries.length >= 2) {
      graphiques.push({
        id: 1,
        titre: `Évolution : ${nettoyerNomMetier(colMesure)} par ${nettoyerNomMetier(colTemps)}`,
        type: "line",
        labels: labelsTries,
        datasets: [{ label: `${nettoyerNomMetier(colMesure)} (Moyenne)`, data: valeurs }],
      });
    }
  }

  // 2. Barres catégorielles avec exclusion formelle des colonnes à modalité unique
  if (colonnesCat.length > 0 && colonnesNum.length > 0) {
    // Sélectionne en priorité une colonne ayant du relief (2 à 15 valeurs distinctes, ex: Département)
    const meilleureCat =
      colonnesCat.find((c) => c.nbDistincts >= 2 && c.nbDistincts <= 15) ||
      colonnesCat.find((c) => c.nbDistincts >= 2) ||
      colonnesCat[0];

    const colSeg = meilleureCat.nom;
    const colMesure = colonnesNum[0];
    const idxSeg = entetes.indexOf(colSeg);
    const idxMesure = entetes.indexOf(colMesure);

    const agregat: Record<string, number> = {};
    corps.forEach((ligne) => {
      const cat = String(ligne[idxSeg] ?? "Autre").trim();
      const val = parserNombreLocal(ligne[idxMesure]);
      if (cat && val !== null) {
        agregat[cat] = (agregat[cat] || 0) + val;
      }
    });

    const classes = Object.entries(agregat).sort((a, b) => b[1] - a[1]).slice(0, 8);
    if (classes.length > 0) {
      graphiques.push({
        id: graphiques.length + 1,
        titre: `Volumes consolidés : ${nettoyerNomMetier(colMesure)} par ${nettoyerNomMetier(colSeg)}`,
        type: "bar",
        labels: classes.map((c) => nettoyerNomMetier(c[0])),
        datasets: [{ label: nettoyerNomMetier(colMesure), data: classes.map((c) => Math.round(c[1])) }],
      });
    }

    // Deuxième graphique de comparaison si une autre métrique existe (ex: Femmes ou Hommes)
    if (colonnesNum.length > 1) {
      const colMesure2 = colonnesNum[1];
      const idxMesure2 = entetes.indexOf(colMesure2);
      const agregat2: Record<string, number> = {};

      corps.forEach((ligne) => {
        const cat = String(ligne[idxSeg] ?? "Autre").trim();
        const val = parserNombreLocal(ligne[idxMesure2]);
        if (cat && val !== null) {
          agregat2[cat] = (agregat2[cat] || 0) + val;
        }
      });

      const classes2 = Object.entries(agregat2).sort((a, b) => b[1] - a[1]).slice(0, 8);
      if (classes2.length > 0) {
        graphiques.push({
          id: graphiques.length + 1,
          titre: `Volumes consolidés : ${nettoyerNomMetier(colMesure2)} par ${nettoyerNomMetier(colSeg)}`,
          type: "bar",
          labels: classes2.map((c) => nettoyerNomMetier(c[0])),
          datasets: [{ label: nettoyerNomMetier(colMesure2), data: classes2.map((c) => Math.round(c[1])) }],
        });
      }
    }
  }

  return graphiques;
}

export async function exporterRapportPowerPoint(donnees: DonneesExportPptx): Promise<void> {
  const pptx = new pptxgen();

  // Toute la mise en page est dessinée pour 13,33 × 7,5 pouces. Avec LAYOUT_16x9 (10 × 5,63 pouces),
  // un tiers de chaque diapositive débordait à droite et en bas.
  pptx.layout = "LAYOUT_WIDE";
  pptx.author = "DATENZA Executive";
  pptx.company = "DATENZA Business Intelligence";
  pptx.title = `Analyse de ${nettoyerNomMetier(donnees.nomProjet) || "vos données"}`;

  const dateAujourdhui = new Date().toLocaleDateString("fr-FR", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  // ==========================================
  // SLIDE 1 : COUVERTURE EXECUTIVE
  // ==========================================
  const slideGarde = pptx.addSlide();
  slideGarde.background = { color: COULEURS.fondSombre };

  slideGarde.addShape(pptx.ShapeType.rect, {
    x: 0, y: 0, w: 13.33, h: 0.12, fill: { color: COULEURS.bleuCobalt }, line: { color: COULEURS.bleuCobalt },
  });

  const nomProjetPropre = nettoyerNomMetier(donnees.nomProjet || "vos données");
  slideGarde.addText("Rapport d'analyse DATENZA", {
    x: 1.0, y: 1.5, w: 8.0, h: 0.35, fontFace: "Calibri", fontSize: 13, bold: true, color: "7DD3FC",
  });
  slideGarde.addText(`Analyse de « ${nomProjetPropre} »`, {
    x: 1.0, y: 1.95, w: 11.33, h: 1.3, fontFace: "Calibri", fontSize: 36, bold: true, color: COULEURS.texteBlanc, fit: "shrink", valign: "top",
  });
  slideGarde.addText(`${donnees.corps.length.toLocaleString("fr-FR")} lignes et ${donnees.entetes.length} colonnes, édition du ${dateAujourdhui}`, {
    x: 1.0, y: 3.3, w: 11.33, h: 0.4, fontFace: "Calibri", fontSize: 14, color: "CBD5E1",
  });
  slideGarde.addShape(pptx.ShapeType.line, {
    x: 1.0, y: 4.35, w: 11.33, h: 0, line: { color: COULEURS.fondCartouche, width: 1 },
  });
  // Sommaire : les mêmes étapes que dans l'application
  ETAPES_RAPPORT.forEach((e, i) => {
    const x = 1.0 + i * 2.27;
    slideGarde.addText(String(i + 1), {
      x, y: 4.65, w: 0.42, h: 0.42, shape: pptx.ShapeType.ellipse, fill: { color: COULEURS.bleuAccent }, align: "center" as const, valign: "middle" as const,
      fontFace: "Calibri", fontSize: 12, bold: true, color: COULEURS.texteBlanc,
    });
    slideGarde.addText(e.titre, { x: x + 0.52, y: 4.6, w: 1.7, h: 0.28, fontFace: "Calibri", fontSize: 12, bold: true, color: COULEURS.texteBlanc });
    slideGarde.addText(e.resume, { x: x + 0.52, y: 4.88, w: 1.7, h: 0.25, fontFace: "Calibri", fontSize: 9.5, color: "94A3B8" });
  });

  // ==========================================
  // SLIDE 2 : VOLUMÉTRIE & QUALITÉ DES DONNÉES
  // ==========================================
  const slideKpis = pptx.addSlide();
  slideKpis.background = { color: COULEURS.fondClair };
  ajouterEnteteSlide(slideKpis, "donnees", "État du fichier et colonnes analysées", pptx);

  const totalLignes = donnees.corps.length;
  const totalColonnes = donnees.entetes.length;
  const doublons = donnees.analyse?.doublonsPures ?? 0;
  const completude = donnees.analyse?.tauxRemplissage ? `${donnees.analyse.tauxRemplissage} %` : "100 %";

  const cartesMetrics = [
    { titre: "Lignes", valeur: totalLignes.toLocaleString("fr-FR"), sub: "enregistrements analysés", color: COULEURS.bleuCobalt },
    { titre: "Colonnes", valeur: totalColonnes.toString(), sub: "champs du fichier", color: COULEURS.bleuCobalt },
    { titre: "Remplissage", valeur: completude, sub: completude === "100 %" ? "aucune cellule vide" : "des cellules sont remplies", color: COULEURS.vert },
    { titre: "Doublons retirés", valeur: doublons.toString(), sub: doublons === 0 ? "aucun doublon" : "lignes identiques", color: doublons > 0 ? COULEURS.rose : COULEURS.texteDiscret },
  ];

  cartesMetrics.forEach((m, idx) => {
    const posX = 0.8 + idx * 2.95;
    slideKpis.addShape(pptx.ShapeType.roundRect, {
      x: posX, y: 1.45, w: 2.8, h: 1.35, rectRadius: 0.08, fill: { color: COULEURS.fondCarte }, line: { color: COULEURS.bordure, width: 1 },
    });
    slideKpis.addText(m.titre, { x: posX + 0.2, y: 1.6, w: 2.4, h: 0.24, fontFace: "Calibri", fontSize: 10, bold: true, color: COULEURS.texteDiscret });
    slideKpis.addText(m.valeur, { x: posX + 0.2, y: 1.86, w: 2.4, h: 0.5, fontFace: "Calibri", fontSize: 24, bold: true, color: m.color });
    slideKpis.addText(m.sub, { x: posX + 0.2, y: 2.38, w: 2.4, h: 0.24, fontFace: "Calibri", fontSize: 9.5, color: COULEURS.texteSecondaire });
  });

  // Une ligne par colonne : nature et remplissage (deux tableaux côte à côte au-delà de 8 colonnes)
  const LIBELLES_NATURE: Record<string, string> = { numerique: "Nombre", categorielle: "Catégorie", date: "Date", booleen: "Oui / non", identifiant: "Identifiant", texte: "Texte" };
  const stats = (donnees.analyse?.statistiques ?? {}) as Record<string, { type?: string; tauxRemplissage?: number }>;
  const colonnes = donnees.entetes.filter((c) => c.toLowerCase() !== "fichier source");
  const MAX_PAR_TABLEAU = 8;
  const affichees = colonnes.slice(0, MAX_PAR_TABLEAU * 2);
  const enTeteColonnes = ["Colonne", "Nature", "Remplissage"].map((t, i) => ({
    text: t, options: { bold: true, fill: { color: COULEURS.fondSombre }, color: COULEURS.texteBlanc, fontSize: 10, align: (i === 0 ? "left" : "center") as "left" | "center" },
  }));
  const groupes = affichees.length > MAX_PAR_TABLEAU ? [affichees.slice(0, Math.ceil(affichees.length / 2)), affichees.slice(Math.ceil(affichees.length / 2))] : [affichees];
  groupes.forEach((groupe, g) => {
    const largeur = groupes.length > 1 ? 5.7 : 11.73;
    slideKpis.addTable(
      [
        enTeteColonnes,
        ...groupe.map((c, i) => {
          const fond = { color: i % 2 === 0 ? COULEURS.fondCarte : COULEURS.fondClair };
          const st = stats[c];
          return [
            { text: nettoyerNomMetier(c), options: { bold: true, fill: fond, fontSize: 10 } },
            { text: LIBELLES_NATURE[st?.type ?? ""] ?? "—", options: { fill: fond, fontSize: 10, align: "center" as const } },
            { text: typeof st?.tauxRemplissage === "number" ? `${st.tauxRemplissage} %` : "—", options: { fill: fond, fontSize: 10, align: "center" as const } },
          ];
        }),
      ],
      { x: 0.8 + g * 6.03, y: 3.05, w: largeur, colW: [largeur * 0.5, largeur * 0.25, largeur * 0.25], rowH: 0.36, fontFace: "Calibri", border: { pt: 0.75, color: COULEURS.bordure } }
    );
  });
  if (colonnes.length > affichees.length) {
    slideKpis.addText(`et ${colonnes.length - affichees.length} autre(s) colonne(s), détaillées dans le classeur Excel.`, {
      x: 0.8, y: 6.75, w: 11.73, h: 0.3, fontFace: "Calibri", fontSize: 9.5, italic: true, color: COULEURS.texteDiscret,
    });
  }

  // ==========================================
  // SLIDE 3 : DIAGNOSTIC EXÉCUTIF
  // ==========================================
  if (donnees.rapport && donnees.rapport.length > 0) {
    const slideDiag = pptx.addSlide();
    slideDiag.background = { color: COULEURS.fondClair };
    ajouterEnteteSlide(slideDiag, "synthese", "Faits marquants", pptx);

    const libellesTypes: Record<string, { titre: string; couleur: string }> = {
      mesure: { titre: "Chiffre clé", couleur: COULEURS.cyan },
      categorie: { titre: "Répartition", couleur: COULEURS.ambre },
      anomalie: { titre: "Point de vigilance", couleur: COULEURS.rose },
    };

    // L'état du fichier (étape 1), les chiffres par colonne, corrélations et tests (étape 3) ont leurs diapositives
    const exclus = new Set(["intro", "qualite", "numerique", "correlation", "test"]);
    const faits = donnees.rapport.filter((b) => !exclus.has(b.type.toLowerCase()) && !b.texte.includes("Fichier Source")).slice(0, 6);
    const faitsAffiches = faits.length ? faits : donnees.rapport.slice(0, 4);
    faitsAffiches.forEach((bloc, idx) => {
      const posX = 0.8 + (idx % 2) * 5.95;
      const posY = 1.45 + Math.floor(idx / 2) * 1.8;
      slideDiag.addShape(pptx.ShapeType.roundRect, {
        x: posX, y: posY, w: 5.78, h: 1.62, rectRadius: 0.08, fill: { color: COULEURS.fondCarte }, line: { color: COULEURS.bordure, width: 1 },
      });

      const meta = libellesTypes[bloc.type.toLowerCase()] || { titre: "Constat", couleur: COULEURS.bleuCobalt };

      slideDiag.addShape(pptx.ShapeType.rect, {
        x: posX, y: posY, w: 0.08, h: 1.62, fill: { color: meta.couleur }, line: { color: meta.couleur },
      });
      slideDiag.addText(meta.titre, {
        x: posX + 0.28, y: posY + 0.14, w: 5.3, h: 0.24, fontFace: "Calibri", fontSize: 10, bold: true, color: meta.couleur,
      });
      slideDiag.addText(nettoyerTexteProfessionnel(bloc.texte), {
        x: posX + 0.28, y: posY + 0.42, w: 5.3, h: 1.1, fontFace: "Calibri", fontSize: 10.5, color: COULEURS.textePrincipal, lineSpacingMultiple: 1.2, valign: "top", fit: "shrink",
      });
    });
  }

  // ==========================================
  // SLIDE 4 : CORRÉLATIONS & MATRICE STRATÉGIQUE
  // ==========================================
  const correlations = (donnees.analyse?.correlations || [])
    .filter((c) => c.colonneA !== "Fichier Source" && c.colonneB !== "Fichier Source")
    .slice(0, 6);

  if (correlations.length > 0 || donnees.syntheseCorrelationsIA) {
    const slideCorr = pptx.addSlide();
    slideCorr.background = { color: COULEURS.fondClair };
    ajouterEnteteSlide(slideCorr, "statistiques", "Liens entre les mesures", pptx, "corrélations");

    const lignesCorr = [
      [
        { text: "Mesures comparées", options: { bold: true, fill: { color: COULEURS.fondSombre }, color: COULEURS.texteBlanc, fontSize: 10 } },
        { text: "Force du lien", options: { bold: true, fill: { color: COULEURS.fondSombre }, color: COULEURS.texteBlanc, align: "center" as const, fontSize: 10 } },
        { text: "Ce que ça veut dire", options: { bold: true, fill: { color: COULEURS.fondSombre }, color: COULEURS.texteBlanc, fontSize: 10 } },
      ],
      ...correlations.map((c, i: number) => {
        const lecture = lireCorrelation(c);
        const fond = { color: i % 2 === 0 ? COULEURS.fondCarte : COULEURS.fondClair };
        return [
          { text: `${nettoyerNomMetier(c.colonneA)} ↔ ${nettoyerNomMetier(c.colonneB)}`, options: { bold: true, fill: fond, fontSize: 9.5 } },
          { text: `${lecture.force}\n(r = ${nfPptx(Math.abs(c.coefficient) < 0.005 ? 0 : c.coefficient)})`, options: { bold: true, align: "center" as const, fill: fond, color: lecture.couleur, fontSize: 9.5 } },
          { text: lecture.phrase, options: { fill: fond, fontSize: 9 } },
        ];
      }),
    ];

    // Le panneau « À retenir » prend la hauteur du tableau (3 pouces au moins pour son texte)
    const hauteurCorr = Math.max(3.2, Math.min(correlations.length * 0.65 + 0.6, 5.2));
    slideCorr.addTable(lignesCorr, {
      x: 0.8, y: 1.45, w: 7.2, h: Math.min(correlations.length * 0.65 + 0.6, 5.2),
      fontSize: 9.5, fontFace: "Calibri", border: { pt: 0.75, color: COULEURS.bordure },
    });

    slideCorr.addShape(pptx.ShapeType.roundRect, {
      x: 8.3, y: 1.45, w: 4.15, h: hauteurCorr, rectRadius: 0.08, fill: { color: COULEURS.fondCarte }, line: { color: COULEURS.bordure, width: 1 },
    });

    slideCorr.addShape(pptx.ShapeType.rect, {
      x: 8.3, y: 1.45, w: 4.15, h: 0.45, fill: { color: COULEURS.fondCartouche }, line: { color: COULEURS.fondCartouche },
    });
    slideCorr.addText("À retenir", {
      x: 8.55, y: 1.55, w: 3.65, h: 0.25, fontFace: "Calibri", fontSize: 10, bold: true, color: COULEURS.texteBlanc,
    });

    if (donnees.syntheseCorrelationsIA) {
      slideCorr.addText(nettoyerTexteProfessionnel(donnees.syntheseCorrelationsIA), {
        x: 8.55, y: 2.1, w: 3.65, h: hauteurCorr - 0.8, fontFace: "Calibri", fontSize: 10, color: COULEURS.textePrincipal, lineSpacingMultiple: 1.3, valign: "top", fit: "shrink",
      });
    } else {
      const fiables = correlations.filter((c) => c.pValeur === undefined || c.pValeur < 0.05);
      const parForce = [...fiables].sort((x, y) => Math.abs(y.coefficient) - Math.abs(x.coefficient));
      const plusFort = parForce.find((c) => c.coefficient >= 0.4);
      const inverse = parForce.find((c) => c.coefficient <= -0.3);
      const aucun = correlations.find((c) => Math.abs(c.coefficient) < 0.2);
      const nom = (x: string) => `« ${nettoyerNomMetier(x)} »`;
      const puces: string[] = [];

      if (plusFort) {
        puces.push(`• Lien le plus net : quand ${nom(plusFort.colonneA)} augmente, ${nom(plusFort.colonneB)} augmente aussi.`);
      }
      if (inverse) {
        puces.push(`• Lien inverse : quand ${nom(inverse.colonneA)} augmente, ${nom(inverse.colonneB)} a tendance à baisser.`);
      }
      if (aucun) {
        puces.push(`• Aucun rapport entre ${nom(aucun.colonneA)} et ${nom(aucun.colonneB)} : connaître l'une ne dit rien sur l'autre.`);
      }
      if (!plusFort && !inverse) {
        puces.unshift("• Pas de lien marqué : aucune paire de mesures ne bouge nettement ensemble. Chaque indicateur se suit séparément.");
      }
      puces.push("• Attention : aller ensemble ne veut pas dire que l'une provoque l'autre. Une troisième cause peut faire bouger les deux.");
      const texteSynthese = puces.join("\n\n");

      slideCorr.addText(texteSynthese, {
        x: 8.55, y: 2.1, w: 3.65, h: hauteurCorr - 0.8, fontFace: "Calibri", fontSize: 10.5, color: COULEURS.textePrincipal, lineSpacingMultiple: 1.25, valign: "top", fit: "shrink",
      });
    }
  }

  // ==========================================
  // SLIDES 4 bis : TESTS STATISTIQUES
  // ==========================================
  ajouterSlidesTests(pptx, donnees.analyse?.tests ?? []);

  // ==========================================
  // ÉTAPE 4 (GRAPHIQUES) : UNE DIAPOSITIVE PAR GRAPHIQUE
  // ==========================================
  let listeGraphiques: ElementDiapo[] = [
    ...(donnees.elementsSelectionnes || []),
    ...(donnees.graphiquesEpingles || []),
  ];
  if (listeGraphiques.length === 0) {
    listeGraphiques = autoGenererGraphiques(donnees);
  }

  // Une diapositive n'a de sens que s'il y a quelque chose à montrer (une carte épinglée sans image n'a pas de données)
  listeGraphiques = listeGraphiques.filter(
    (g) => g?.image || g?.donneesTableau?.entetes?.length || g?.nuage?.series?.length || ((g?.labels || []).length > 0 && (g?.datasets || []).length > 0)
  );

  if (listeGraphiques.length > 0) {
    listeGraphiques.forEach((graphique, idx) => {
      const slideGraph = pptx.addSlide();
      slideGraph.background = { color: COULEURS.fondClair };

      ajouterEnteteSlide(
        slideGraph,
        "graphiques",
        nettoyerNomMetier(graphique.titre || "Graphique"),
        pptx,
        listeGraphiques.length > 1 ? `${idx + 1} sur ${listeGraphiques.length}` : undefined
      );

      // Tableau croisé ajouté depuis l'écran TDC : rendu en vrai tableau (il n'était pas dessiné jusqu'ici)
      if (!graphique.image && graphique.donneesTableau?.entetes?.length) {
        const t = graphique.donneesTableau as { entetes: string[]; lignes: (string | number)[][] };
        const MAX_COLS = 9;
        const MAX_LIGNES = 14;
        const nbCols = t.entetes.length;
        // On garde toujours la première colonne (libellés) et la dernière (total)
        const cols = nbCols > MAX_COLS ? [...Array.from({ length: MAX_COLS - 1 }, (_, i) => i), nbCols - 1] : t.entetes.map((_, i) => i);
        const lignesT = t.lignes.length > MAX_LIGNES ? [...t.lignes.slice(0, MAX_LIGNES - 1), t.lignes[t.lignes.length - 1]] : t.lignes;
        const texteCellule = (v: string | number | undefined) =>
          typeof v === "number" ? v.toLocaleString("fr-FR", { maximumFractionDigits: 2 }) : nettoyerNomMetier(String(v ?? ""));
        const rows: pptxgen.TableRow[] = [
          cols.map((j) => ({
            text: nettoyerNomMetier(String(t.entetes[j] ?? "")),
            options: { bold: true, color: COULEURS.texteBlanc, fill: { color: COULEURS.fondSombre }, align: "center" as const, fontSize: 9.5, fontFace: "Calibri" },
          })),
          ...lignesT.map((l, i) =>
            cols.map((j, k) => ({
              text: texteCellule(l[j]),
              options: {
                bold: k === 0 || i === lignesT.length - 1,
                color: COULEURS.textePrincipal,
                fill: { color: i % 2 ? COULEURS.fondSubtil : COULEURS.texteBlanc },
                align: k === 0 ? ("left" as const) : ("right" as const),
                fontSize: 9.5,
                fontFace: "Calibri",
              },
            }))
          ),
        ];
        slideGraph.addTable(rows, {
          x: 0.8,
          y: 1.55,
          w: 11.73,
          border: { type: "solid", color: COULEURS.bordure, pt: 0.75 },
          autoPage: false,
        });
        const notes = [graphique.sousTitre ? nettoyerNomMetier(graphique.sousTitre) : ""];
        if (nbCols > MAX_COLS || t.lignes.length > MAX_LIGNES) {
          notes.push(`Extrait : ${Math.min(t.lignes.length, MAX_LIGNES)} lignes sur ${t.lignes.length}, ${cols.length} colonnes sur ${nbCols}.`);
        }
        slideGraph.addText(notes.filter(Boolean).join("  —  "), {
          x: 0.8, y: 6.95, w: 11.73, h: 0.3, fontFace: "Calibri", fontSize: 9, color: COULEURS.texteDiscret,
        });
        return;
      }

      const typeStr = String(graphique.chartType || graphique.type || "").toLowerCase();
      const estAire = typeStr.includes("aire") || typeStr === "area";
      const estLigne = typeStr.includes("courbe") || typeStr === "line" || estAire;
      const estCirculaire = typeStr.includes("camembert") || typeStr === "pie" || typeStr.includes("anneau") || typeStr === "doughnut";
      const multiSeries = (graphique.datasets || []).length > 1;
      const estNuage = typeStr === "nuage" && !!graphique.nuage;
      const estCombine = typeStr === "combine" && (graphique.datasets || []).length === 2;
      const estHistogramme = typeStr === "histogramme";

      const tousLabels: string[] = (graphique.labels || []).map((l: unknown) => nettoyerNomMetier(String(l ?? "")));
      // Une série dans le temps garde ses périodes les plus récentes ; un classement garde ses premiers
      const maxPoints = estLigne ? 36 : estCirculaire ? 8 : estHistogramme || estCombine ? 24 : 15;
      const debut = estLigne ? Math.max(0, tousLabels.length - maxPoints) : 0;
      const chartLabels = tousLabels.slice(debut, debut + maxPoints);
      // PowerPoint dessine les barres horizontales de bas en haut : on inverse l'ordre pour garder le premier en haut
      const inverser = Boolean(graphique.horizontal) && !estLigne && !estCirculaire;
      const ordonner = <T,>(liste: T[]) => (inverser ? [...liste].reverse() : liste);
      const etiquettes = ordonner(chartLabels);
      const chartData = (graphique.datasets || []).map((ds) => ({
        name: nettoyerNomMetier(ds.label || "Valeur"),
        labels: etiquettes,
        values: ordonner((ds.data || []).slice(debut, debut + maxPoints).map((v) => Number(v) || 0)),
      }));
      // Libellés longs sous des barres verticales : inclinés pour ne pas se chevaucher
      const libellesLongs = chartLabels.length > 5 && chartLabels.reduce((t, l) => t + l.length, 0) / chartLabels.length > 9;

      // Valeurs complètes (non tronquées) pour les indicateurs : total par libellé si plusieurs séries s'additionnent
      const nonAdditif = /(moyenne|m[ée]diane|minimum|maximum|average|median)/i.test(
        `${graphique.titre ?? ""} ${graphique.datasets?.[0]?.label ?? ""}`
      );
      const nombreOuNull = (v: unknown): number | null =>
        v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? null : Number(v);
      const serieIndicateurs: { nom: string; v: number }[] = tousLabels
        .map((nom, i) => {
          const vals = (graphique.datasets || []).map((ds) => nombreOuNull(ds.data?.[i]));
          const v = multiSeries && !nonAdditif
            ? (vals.some((x: number | null) => x !== null) ? vals.reduce((a: number, x: number | null) => a + (x ?? 0), 0) : null)
            : vals[0] ?? null;
          return { nom, v };
        })
        .filter((x): x is { nom: string; v: number } => x.v !== null);
      const estTemporel = estLigne || (tousLabels.length >= 2 && trierChronologiquement(tousLabels, (x) => x) !== null);

      // 1. Zone visuelle à gauche (7.7 pouces)
      if (graphique.image) {
        slideGraph.addImage({
          data: graphique.image,
          x: 0.8,
          y: 1.45,
          w: 7.7,
          h: 5.3,
          sizing: { type: "contain", w: 7.7, h: 5.3 },
        });
      } else if (estNuage) {
        // Nuage de points : un échantillon régulier de 400 points au plus, pour un fichier PowerPoint léger
        const tous = (graphique.nuage?.series ?? []).flatMap((s) => s.points);
        const pasNuage = Math.max(1, Math.ceil(tous.length / 400));
        const pts = tous.filter((_, i) => i % pasNuage === 0);
        slideGraph.addChart(
          pptx.ChartType.scatter,
          [
            { name: nettoyerNomMetier(graphique.axes?.x || "X"), values: pts.map((pt) => pt.x) },
            { name: nettoyerNomMetier(graphique.axes?.y || "Y"), values: pts.map((pt) => pt.y) },
          ],
          {
            x: 0.8, y: 1.45, w: 7.7, h: 5.3,
            showLegend: false,
            showTitle: false,
            chartColors: [PALETTE_CHARTS[0]],
            lineSize: 0,
            lineDataSymbolSize: 5,
            showCatAxisTitle: true,
            catAxisTitle: nettoyerNomMetier(graphique.axes?.x || "X"),
            catAxisTitleFontSize: 10,
            showValAxisTitle: true,
            valAxisTitle: nettoyerNomMetier(graphique.axes?.y || "Y"),
            valAxisTitleFontSize: 10,
            catAxisLabelFontSize: 10,
            valAxisLabelFontSize: 10,
          } as pptxgen.IChartOpts
        );
      } else if (estCombine && chartLabels.length > 0) {
        // Barres + courbe ; la courbe prend l'axe de droite quand elle a sa propre échelle à l'écran
        const deuxAxes = graphique.datasets?.[1]?.yAxisID === "y1";
        // Graphique combiné : pptxgenjs prend la liste des graphiques puis les options, alors que ses déclarations
        // TypeScript annoncent un paramètre de données en plus. On type l'appel tel que la bibliothèque l'exécute.
        const ajouterCombine = slideGraph.addChart.bind(slideGraph) as unknown as (
          graphiques: pptxgen.IChartMulti[],
          options: pptxgen.IChartOpts
        ) => pptxgen.Slide;
        ajouterCombine(
          [
            { type: pptx.ChartType.bar, data: [chartData[0]], options: { chartColors: [PALETTE_CHARTS[0]], barDir: "col" } },
            {
              type: pptx.ChartType.line,
              data: [chartData[1]],
              options: { chartColors: [PALETTE_CHARTS[1]], lineSize: 2, lineDataSymbolSize: 6, ...(deuxAxes ? { secondaryValAxis: true, secondaryCatAxis: true } : {}) },
            },
          ],
          {
            x: 0.8, y: 1.45, w: 7.7, h: 5.3,
            showLegend: true,
            legendPos: "b",
            legendFontSize: 10,
            showTitle: false,
            catAxisLabelFontSize: chartLabels.length > 15 ? 8 : 10,
            valAxisLabelFontSize: 10,
            ...(libellesLongs || chartLabels.length > 12 ? { catAxisLabelRotate: 45 } : {}),
            ...(deuxAxes
              ? {
                  valAxes: [
                    { showValAxisTitle: true, valAxisTitle: chartData[0].name, valAxisTitleFontSize: 9, valAxisLabelFontSize: 10 },
                    { showValAxisTitle: true, valAxisTitle: chartData[1].name, valAxisTitleFontSize: 9, valAxisLabelFontSize: 10, valGridLine: { style: "none" } },
                  ],
                  catAxes: [{ catAxisLabelFontSize: chartLabels.length > 15 ? 8 : 10 }, { catAxisHidden: true }],
                }
              : {}),
          } as pptxgen.IChartOpts
        );
      } else if (chartData.length > 0 && chartLabels.length > 0) {
        let typePptx = pptx.ChartType.bar;
        if (estLigne) typePptx = estAire ? pptx.ChartType.area : pptx.ChartType.line;
        if (typeStr.includes("camembert") || typeStr === "pie") typePptx = pptx.ChartType.pie;
        if (typeStr.includes("anneau") || typeStr === "doughnut") typePptx = pptx.ChartType.doughnut;

        const toutesValeurs = chartData.flatMap((d: { values: number[] }) => d.values);
        const maxAbs = toutesValeurs.reduce((m: number, v: number) => Math.max(m, Math.abs(v)), 0);
        const aDecimales = toutesValeurs.some((v: number) => !Number.isInteger(v));
        const nbEtiquettes = chartLabels.length * chartData.length;

        slideGraph.addChart(typePptx, chartData, {
          x: 0.8,
          y: 1.45,
          w: 7.7,
          h: 5.3,
          showLegend: multiSeries || estCirculaire,
          legendPos: "b",
          showTitle: false,
          // Une seule série en barres ou en courbe : une seule couleur (sinon PowerPoint colore chaque barre différemment)
          chartColors: estCirculaire || multiSeries ? PALETTE_CHARTS : [PALETTE_CHARTS[0]],
          // Étiquettes seulement si elles restent lisibles ; les décimales sont gardées pour les petites valeurs
          showValue: !estCirculaire && nbEtiquettes <= 15,
          showPercent: estCirculaire,
          dataLabelFormatCode: estCirculaire ? "0.0%" : maxAbs >= 1e6 ? '#,##0.0,," M"' : maxAbs >= 1e4 ? '#,##0.0," k"' : aDecimales && maxAbs < 1000 ? "#,##0.0#" : "#,##0",
          // Axe des valeurs compact (« 40 M », « 250 k ») comme à l'écran
          valAxisLabelFormatCode: maxAbs >= 1e6 ? '#,##0,," M"' : maxAbs >= 1e4 ? '#,##0," k"' : aDecimales && maxAbs < 10 ? "#,##0.0#" : "#,##0",
          catAxisLabelFontSize: 10,
          valAxisLabelFontSize: 10,
          legendFontSize: 10,
          dataLabelFontSize: 9,
          catAxisLabelColor: "5B6472",
          valAxisLabelColor: "5B6472",
          dataLabelColor: estCirculaire ? "FFFFFF" : "1E293B",
          // Grille fine et discrète, pas de grille verticale ni de trait d'axe des valeurs
          valGridLine: { color: "E7EAF0", size: 0.75 },
          catGridLine: { style: "none" },
          valAxisLineShow: false,
          catAxisLineShow: !graphique.horizontal,
          ...(typePptx === pptx.ChartType.bar && !graphique.horizontal && libellesLongs ? { catAxisLabelRotate: 45 } : {}),
          // Courbes et aires : dates à plat, une sur n, ligne de 2 pt, aire transparente
          ...(estLigne
            ? {
                lineSize: 2,
                lineDataSymbol: chartLabels.length > 24 ? "none" : "circle",
                lineDataSymbolSize: 5,
                catAxisLabelFrequency: chartLabels.length > 12 ? Math.ceil(chartLabels.length / 8) : 1,
                ...(estAire ? { chartColorsOpacity: 30 } : {}),
              }
            : {}),
          ...(typePptx === pptx.ChartType.bar ? { barGapWidthPct: graphique.horizontal ? 60 : 80 } : {}),
          ...(typePptx === pptx.ChartType.doughnut ? { holeSize: 62 } : {}),
          ...(typePptx === pptx.ChartType.bar
            ? {
                barDir: graphique.horizontal ? "bar" : "col",
                barGrouping: graphique.empile && multiSeries ? "stacked" : "clustered",
              }
            : {}),
          // Histogramme : barres presque jointives et axes nommés
          ...(estHistogramme
            ? {
                barGapWidthPct: 8,
                showCatAxisTitle: true,
                catAxisTitle: nettoyerNomMetier(graphique.axes?.x || ""),
                catAxisTitleFontSize: 10,
                showValAxisTitle: true,
                valAxisTitle: "Nombre de lignes",
                valAxisTitleFontSize: 10,
                catAxisLabelRotate: chartLabels.length > 8 ? 45 : 0,
              }
            : {}),
        } as pptxgen.IChartOpts);
      }

      // 2. Fiche Décisionnelle à droite (3.78 pouces de large)
      const cardX = 8.75;
      const cardW = 3.78;
      const cardY = 1.45;
      const cardH = 5.3;

      slideGraph.addShape(pptx.ShapeType.roundRect, {
        x: cardX, y: cardY, w: cardW, h: cardH, rectRadius: 0.08, fill: { color: COULEURS.fondCarte }, line: { color: COULEURS.bordure, width: 1 },
      });

      slideGraph.addShape(pptx.ShapeType.rect, {
        x: cardX, y: cardY, w: cardW, h: 0.52, fill: { color: COULEURS.fondSombre }, line: { color: COULEURS.fondSombre },
      });
      slideGraph.addText("Lecture", {
        x: cardX + 0.2, y: cardY + 0.14, w: cardW - 0.4, h: 0.25, fontFace: "Calibri", fontSize: 10, bold: true, color: COULEURS.texteBlanc, charSpacing: 1.2,
      });

      // Calcul des indicateurs (sur toutes les valeurs, pas seulement celles affichées)
      const datasetPremier = serieIndicateurs.map((x) => x.v);
      const totalVolume = datasetPremier.reduce((a: number, b: number) => a + b, 0);
      const moyenneVolume = datasetPremier.length > 0 ? Math.round((totalVolume / datasetPremier.length) * 10) / 10 : 0;
      const maxVolume = datasetPremier.length > 0 ? Math.max(...datasetPremier) : 0;
      const minVolume = datasetPremier.length > 0 ? Math.min(...datasetPremier) : 0;
      const nomLeader = serieIndicateurs[datasetPremier.indexOf(maxVolume)]?.nom || "—";
      const nomMin = serieIndicateurs[datasetPremier.indexOf(minVolume)]?.nom || "—";
      // Une part du total n'a de sens que pour des valeurs positives qui s'additionnent
      const partsValides = !nonAdditif && minVolume >= 0 && totalVolume > 0;
      const partLeader = partsValides ? Math.round((maxVolume / totalVolume) * 100) : 0;
      const fr = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: Math.abs(v) < 100 ? 2 : 0 });

      // Indicateurs propres au graphique (nuage, histogramme, combiné), sinon premier rang et total
      const ind: { titre: string; valeur: string; detail: string }[] | null =
        Array.isArray(graphique.indicateurs) && graphique.indicateurs.length >= 2 ? graphique.indicateurs : null;

      // Micro-KPIs
      const kpiW = (cardW - 0.4 - 0.15) / 2;
      const kpi1X = cardX + 0.2;
      const kpi2X = kpi1X + kpiW + 0.15;

      slideGraph.addShape(pptx.ShapeType.roundRect, {
        x: kpi1X, y: cardY + 0.68, w: kpiW, h: 0.95, rectRadius: 0.06, fill: { color: COULEURS.fondSubtil }, line: { color: COULEURS.bordure, width: 1 },
      });
      slideGraph.addText(ind ? ind[0].titre : estTemporel ? "POINT HAUT" : "PREMIER RANG", {
        x: kpi1X + 0.1, y: cardY + 0.76, w: kpiW - 0.2, h: 0.18, fontFace: "Calibri", fontSize: 7.5, bold: true, color: COULEURS.texteDiscret, charSpacing: 0.5,
      });
      slideGraph.addText(ind ? ind[0].valeur : String(nomLeader), {
        x: kpi1X + 0.1, y: cardY + 0.94, w: kpiW - 0.2, h: 0.32, fontFace: "Calibri", fontSize: 11.5, bold: true, color: COULEURS.bleuCobalt,
      });
      slideGraph.addText(ind ? nettoyerNomMetier(ind[0].detail) : partsValides && !estTemporel ? `${fr(maxVolume)} (${partLeader} % du total)` : fr(maxVolume), {
        x: kpi1X + 0.1, y: cardY + 1.28, w: kpiW - 0.2, h: 0.25, fontFace: "Calibri", fontSize: 8.5, color: COULEURS.texteSecondaire,
      });

      slideGraph.addShape(pptx.ShapeType.roundRect, {
        x: kpi2X, y: cardY + 0.68, w: kpiW, h: 0.95, rectRadius: 0.06, fill: { color: COULEURS.fondSubtil }, line: { color: COULEURS.bordure, width: 1 },
      });
      slideGraph.addText(ind ? ind[1].titre : nonAdditif ? "NIVEAU MOYEN" : "TOTAL", {
        x: kpi2X + 0.1, y: cardY + 0.76, w: kpiW - 0.2, h: 0.18, fontFace: "Calibri", fontSize: 7.5, bold: true, color: COULEURS.texteDiscret, charSpacing: 0.5,
      });
      slideGraph.addText(ind ? ind[1].valeur : fr(nonAdditif ? moyenneVolume : totalVolume), {
        x: kpi2X + 0.1, y: cardY + 0.94, w: kpiW - 0.2, h: 0.32, fontFace: "Calibri", fontSize: 11.5, bold: true, color: COULEURS.textePrincipal,
      });
      slideGraph.addText(ind ? nettoyerNomMetier(ind[1].detail) : nonAdditif ? `${datasetPremier.length} valeurs comparées` : `Moyenne : ${fr(moyenneVolume)}`, {
        x: kpi2X + 0.1, y: cardY + 1.28, w: kpiW - 0.2, h: 0.25, fontFace: "Calibri", fontSize: 8.5, color: COULEURS.texteSecondaire,
      });

      slideGraph.addShape(pptx.ShapeType.line, {
        x: cardX + 0.2, y: cardY + 1.78, w: cardW - 0.4, h: 0, line: { color: COULEURS.bordure, width: 1 },
      });

      // Synthèse textuelle managériale et adaptée
      const explicationEcran = graphique.image
        ? null
        : expliquerGraphique({ titre: graphique.titre, type: typeStr, labels: graphique.labels, datasets: graphique.datasets, constats: graphique.constats });
      let texteFinal = "";
      if (graphique.interpretation && graphique.interpretation.length > 50) {
        texteFinal = nettoyerTexteProfessionnel(graphique.interpretation);
      } else if (explicationEcran && explicationEcran.lignes.length) {
        // Même lecture que sous le graphique à l'écran
        texteFinal = explicationEcran.lignes.map((l) => `• ${l.titre} : ${l.texte}`).join("\n\n");
      } else if (datasetPremier.length <= 1 || minVolume === maxVolume) {
        texteFinal = [
          `• PÉRIMÈTRE :\n${datasetPremier.length <= 1 ? `Une seule valeur est représentée (« ${nomLeader} », ${fr(maxVolume)}).` : `Toutes les valeurs sont identiques (${fr(maxVolume)}).`}`,
          `• LECTURE :\nAucun écart n'apparaît à ce niveau de détail.`,
          `• PISTE :\nVentiler selon une autre colonne ou un niveau plus fin pour faire apparaître des différences.`,
        ].join("\n\n");
      } else if (estTemporel) {
        // Série dans le temps : on décrit une évolution, pas un classement
        const premier = serieIndicateurs[0];
        const dernier = serieIndicateurs[serieIndicateurs.length - 1];
        const variation = premier.v !== 0 ? Math.round(((dernier.v - premier.v) / Math.abs(premier.v)) * 1000) / 10 : null;
        const sens = dernier.v > premier.v ? "progresse" : dernier.v < premier.v ? "recule" : "reste stable";
        texteFinal = [
          `• ÉVOLUTION :\nDe « ${premier.nom} » à « ${dernier.nom} », l'indicateur ${sens} de ${fr(premier.v)} à ${fr(dernier.v)}${variation !== null ? ` (${variation > 0 ? "+" : ""}${fr(variation)} %)` : ""}.`,
          `• POINTS HAUT ET BAS :\nMaximum en « ${nomLeader} » (${fr(maxVolume)}), minimum en « ${nomMin} » (${fr(minVolume)}).`,
          `• REPÈRE :\nMoyenne par période : ${fr(moyenneVolume)}. La dernière période se situe ${dernier.v >= moyenneVolume ? "au-dessus" : "en dessous"} de cette moyenne.`,
        ].join("\n\n");
      } else {
        const ecartMaxMin = Math.round((maxVolume - minVolume) * 10) / 10;
        const ratio = minVolume > 0 ? Math.round((maxVolume / minVolume) * 10) / 10 : null;
        const tries = [...datasetPremier].sort((a, b) => b - a);
        const partTop3 = partsValides && tries.length > 3 ? Math.round((tries.slice(0, 3).reduce((a, b) => a + b, 0) / totalVolume) * 100) : null;

        texteFinal = [
          `• CLASSEMENT :\n« ${nomLeader} » arrive en tête avec ${fr(maxVolume)}${partsValides ? ` (${partLeader} % du total)` : ""}.`,
          `• ÉCART :\nUn différentiel de ${fr(ecartMaxMin)}${ratio ? ` (facteur de ${fr(ratio)}×)` : ""} sépare le premier du dernier (« ${nomMin} », ${fr(minVolume)}).`,
          partTop3 !== null
            ? `• CONCENTRATION :\nLes trois premiers représentent ${partTop3} % du total sur ${datasetPremier.length} valeurs comparées.`
            : `• REPÈRE :\nValeur moyenne des ${datasetPremier.length} éléments comparés : ${fr(moyenneVolume)}.`,
        ].join("\n\n");
      }

      slideGraph.addText(texteFinal, {
        x: cardX + 0.2, y: cardY + 1.95, w: cardW - 0.4, h: 3.2, fontFace: "Calibri", fontSize: 9.5, color: COULEURS.textePrincipal, lineSpacingMultiple: 1.25, valign: "top", fit: "shrink",
      });
    });
  }

  // ==========================================
  // ÉTAPE 5 (APPROFONDIR) : TABLEAU CROISÉ
  // ==========================================
  const tdcData = donnees.tdcManuel || genererTdcAutoAjuste(donnees.entetes, donnees.corps);

  if (tdcData && tdcData.lignes.length > 0) {
    const slideTdc = pptx.addSlide();
    slideTdc.background = { color: COULEURS.fondClair };

    ajouterEnteteSlide(slideTdc, "approfondir", tdcData.sousTitre || tdcData.titre || "Tableau croisé", pptx, "tableau croisé");

    const rowsFormatted: pptxgen.TableRow[] = [
      tdcData.entetes.map((h, cIdx) => ({
        text: nettoyerNomMetier(h),
        options: {
          fill: { color: COULEURS.fondSombre },
          color: COULEURS.texteBlanc,
          bold: true,
          align: cIdx === 0 ? ("left" as const) : ("center" as const),
          fontSize: 10,
        },
      })),
      ...tdcData.lignes.map((row, rIdx) => {
        const estDerniereLigne = rIdx === tdcData.lignes.length - 1;

        return row.map((val, cIdx) => {
          const estPremiereColonne = cIdx === 0;
          const estDerniereColonne = cIdx === row.length - 1;
          const estTotal = estDerniereLigne || estDerniereColonne;

          return {
            text: typeof val === "number" ? val.toLocaleString("fr-FR") : String(val ?? "—"),
            options: {
              fill: { color: estTotal ? COULEURS.bleuLeger : rIdx % 2 === 0 ? "FFFFFF" : "F8FAFC" },
              color: estTotal ? COULEURS.bleuCobalt : estPremiereColonne ? COULEURS.textePrincipal : "334155",
              bold: estPremiereColonne || estTotal,
              align: estPremiereColonne ? ("left" as const) : ("right" as const),
              fontSize: 9.5,
            },
          };
        });
      }),
    ];

    slideTdc.addTable(rowsFormatted, {
      x: tdcData.posX ?? 0.8,
      y: 1.55,
      w: tdcData.tableWidthTotal ?? 11.65,
      colW: tdcData.colWidths,
      border: { type: "solid", color: COULEURS.bordure, pt: 0.75 },
      autoPage: false,
    });
  }

  const nomFichierNettoye = (donnees.nomProjet || "datenza_rapport").toLowerCase().replace(/[^a-z0-9]/gi, "_");
  await pptx.writeFile({ fileName: `${nomFichierNettoye}_executive.pptx` });
}