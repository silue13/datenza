import { estValeurVide, versNombre, type Cellule } from "./utils";
import {
  anova,
  corrigerHolm,
  formaterP,
  resumerGroupe,
  SEUIL_SIGNIFICATIVITE,
  testKhiDeux,
  testWelch,
  type ResultatKhiDeux,
  type ResultatTest,
  type ResumeGroupe,
} from "./inference";

/**
 * Choisit et exécute les tests statistiques utiles sur un fichier :
 * - chaque mesure principale comparée entre les groupes de chaque dimension (t de Welch ou ANOVA de Welch) ;
 * - les paires de colonnes catégorielles testées pour un lien (khi-deux).
 * Les p-valeurs sont corrigées (Holm) car plusieurs tests sont lancés d'un coup : sans correction,
 * environ un test sur vingt sortirait « significatif » par pur hasard.
 */

export type Prudence = "petitEchantillon" | "approximatif" | "effetNegligeable" | "groupesExclus" | "redondant";

interface Base {
  pAjustee: number;
  significatif: boolean;
  prudences: Prudence[];
  nbLignes: number;
}

export interface ComparaisonGroupes extends Base {
  type: "comparaison";
  mesure: string;
  dimension: string;
  methode: "t-welch" | "anova-welch" | "anova";
  test: ResultatTest;
  /** Groupes testés, du plus élevé au plus bas en moyenne (au plus MAX_GROUPES_AFFICHES). */
  groupes: ResumeGroupe[];
  nbGroupes: number;
}

export interface LienCategories extends Base {
  type: "lien";
  colonneA: string;
  colonneB: string;
  test: ResultatKhiDeux;
  nbModalitesA: number;
  nbModalitesB: number;
}

export type TestStatistique = ComparaisonGroupes | LienCategories;

interface InfoMinimale {
  type: string;
  role: string;
  stats: Record<string, unknown>;
}

const MAX_COMPARAISONS = 8;
const MAX_DIMENSIONS_PAR_MESURE = 3;
const MAX_GROUPES = 20;
const MAX_GROUPES_AFFICHES = 12;
const MAX_MODALITES_LIEN = 12;
const MAX_COLONNES_LIEN = 4;
const MAX_LIGNES = 100000;
const MIN_PAR_GROUPE = 2;

function nbModalites(info: InfoMinimale): number {
  if (info.type === "booleen") return 2;
  return Number(info.stats.nbCategoriesDistinctes ?? 0);
}

function scoreDimension(info: InfoMinimale): number {
  const nb = nbModalites(info);
  return (info.role === "statut" ? 100 : 40) + (nb >= 2 && nb <= 10 ? 30 : 0) + (info.type === "booleen" ? 10 : 0);
}

export function executerTestsStatistiques(
  entetes: string[],
  corps: Cellule[][],
  statistiques: Record<string, InfoMinimale>,
  mesures: string[]
): TestStatistique[] {
  const lignes = corps.length > MAX_LIGNES ? corps.slice(0, MAX_LIGNES) : corps;
  const dimensions = Object.keys(statistiques)
    .filter((n) => {
      const i = statistiques[n];
      if (n === "Fichier Source" || i.role === "identifiant") return false;
      if (i.type !== "categorielle" && i.type !== "booleen") return false;
      const nb = nbModalites(i);
      return nb >= 2 && nb <= MAX_GROUPES;
    })
    .sort((a, b) => scoreDimension(statistiques[b]) - scoreDimension(statistiques[a]));

  type SansDecision<T> = T extends TestStatistique ? Omit<T, "pAjustee" | "significatif"> : never;
  const bruts: SansDecision<TestStatistique>[] = [];

  // 1. Une mesure varie-t-elle selon les groupes ?
  for (const mesure of mesures) {
    const iM = entetes.indexOf(mesure);
    if (iM === -1) continue;
    for (const dim of dimensions.slice(0, MAX_DIMENSIONS_PAR_MESURE)) {
      if (bruts.length >= MAX_COMPARAISONS) break;
      const iD = entetes.indexOf(dim);
      const parGroupe = new Map<string, number[]>();
      for (const l of lignes) {
        if (estValeurVide(l[iD])) continue;
        const x = versNombre(l[iM]);
        if (x === null) continue;
        const cle = String(l[iD]).trim();
        const g = parGroupe.get(cle);
        if (g) g.push(x);
        else parGroupe.set(cle, [x]);
      }
      const retenus = [...parGroupe].filter(([, v]) => v.length >= MIN_PAR_GROUPE);
      if (retenus.length < 2) continue;
      const valeurs = retenus.map(([, v]) => v);
      const nbLignes = valeurs.reduce((s, v) => s + v.length, 0);

      let test: ResultatTest | null;
      let methode: ComparaisonGroupes["methode"];
      if (retenus.length === 2) {
        test = testWelch(valeurs[0], valeurs[1]);
        methode = "t-welch";
      } else {
        const a = anova(valeurs);
        test = a;
        methode = a?.methode === "classique" ? "anova" : "anova-welch";
      }
      if (!test) continue;

      const prudences: Prudence[] = [];
      if (retenus.length < parGroupe.size) prudences.push("groupesExclus");
      if (nbLignes < 20 || Math.min(...valeurs.map((v) => v.length)) < 5) prudences.push("petitEchantillon");

      const groupes = retenus
        .map(([nom, v]) => resumerGroupe(nom, v))
        .sort((a, b) => b.moyenne - a.moyenne);
      // Pour 2 groupes, le sens du d de Cohen suit l'ordre des groupes : on le rend positif (groupe le plus haut d'abord)
      if (methode === "t-welch") test = { ...test, statistique: Math.abs(test.statistique), effet: Math.abs(test.effet) };
      bruts.push({
        type: "comparaison",
        mesure,
        dimension: dim,
        methode,
        test,
        groupes: groupes.length > MAX_GROUPES_AFFICHES ? [...groupes.slice(0, MAX_GROUPES_AFFICHES - 1), groupes[groupes.length - 1]] : groupes,
        nbGroupes: groupes.length,
        nbLignes,
        prudences,
      });
    }
  }

  // 2. Deux colonnes catégorielles sont-elles liées ?
  const colsLien = dimensions.filter((d) => nbModalites(statistiques[d]) <= MAX_MODALITES_LIEN).slice(0, MAX_COLONNES_LIEN);
  for (let a = 0; a < colsLien.length; a++) {
    for (let b = a + 1; b < colsLien.length; b++) {
      const iA = entetes.indexOf(colsLien[a]), iB = entetes.indexOf(colsLien[b]);
      if (iA === -1 || iB === -1) continue;
      const modA = new Map<string, number>(), modB = new Map<string, number>();
      const paires: [number, number][] = [];
      for (const l of lignes) {
        if (estValeurVide(l[iA]) || estValeurVide(l[iB])) continue;
        const va = String(l[iA]).trim(), vb = String(l[iB]).trim();
        if (!modA.has(va)) modA.set(va, modA.size);
        if (!modB.has(vb)) modB.set(vb, modB.size);
        paires.push([modA.get(va)!, modB.get(vb)!]);
      }
      if (modA.size < 2 || modB.size < 2 || paires.length < 10) continue;
      const table = [...modA].map(() => new Array<number>(modB.size).fill(0));
      for (const [i, j] of paires) table[i][j]++;
      const test = testKhiDeux(table, [...modA.keys()], [...modB.keys()]);
      if (!test) continue;
      const prudences: Prudence[] = [];
      if (test.approximatif) prudences.push("approximatif");
      if (paires.length < 30) prudences.push("petitEchantillon");
      if (test.effet >= 0.95) prudences.push("redondant");
      bruts.push({
        type: "lien",
        colonneA: colsLien[a],
        colonneB: colsLien[b],
        test,
        nbModalitesA: modA.size,
        nbModalitesB: modB.size,
        nbLignes: paires.length,
        prudences,
      });
    }
  }

  const ajustees = corrigerHolm(bruts.map((t) => t.test.pValeur));
  return bruts.map((t, i) => {
    const significatif = ajustees[i] < SEUIL_SIGNIFICATIVITE;
    const prudences = [...t.prudences];
    if (significatif && t.test.ampleur === "negligeable") prudences.push("effetNegligeable");
    return { ...t, pAjustee: ajustees[i], significatif, prudences } as TestStatistique;
  });
}

// ---------------------------------------------------------------------------
// Interprétation en langage courant
// ---------------------------------------------------------------------------

type Langue = "fr" | "en";

function nombre(x: number, langue: Langue): string {
  const a = Math.abs(x);
  const dec = a >= 100 ? 0 : a >= 10 ? 1 : 2;
  return x.toLocaleString(langue === "en" ? "en-US" : "fr-FR", { maximumFractionDigits: dec });
}

const NOMS_METHODE: Record<ComparaisonGroupes["methode"] | "khi2", { fr: string; en: string }> = {
  "t-welch": { fr: "test t de Welch", en: "Welch's t-test" },
  "anova-welch": { fr: "ANOVA de Welch", en: "Welch's ANOVA" },
  anova: { fr: "ANOVA", en: "ANOVA" },
  khi2: { fr: "test du khi-deux", en: "chi-square test" },
};

export function nomMethode(t: TestStatistique, langue: Langue = "fr"): string {
  return NOMS_METHODE[t.type === "lien" ? "khi2" : t.methode][langue];
}

export function libelleEffet(t: TestStatistique, langue: Langue = "fr"): string {
  const nom = t.type === "lien" ? (langue === "en" ? "Cramér's V" : "V de Cramér") : t.methode === "t-welch" ? "d" : "η²";
  // Un effet minuscule mais non nul ne doit pas s'afficher « 0 »
  const minuscule = t.test.effet !== 0 && Math.abs(t.test.effet) < 0.005;
  return minuscule ? `${nom} < ${nombre(0.01, langue)}` : `${nom} = ${nombre(t.test.effet, langue)}`;
}

/** Ce que pèse le facteur, en mots de tous les jours (pas de « η² », pas de « taille d'effet »). */
const POIDS_FACTEUR: Record<ComparaisonGroupes["test"]["ampleur"], { fr: string; en: string }> = {
  forte: { fr: "c'est un facteur majeur", en: "it is a major factor" },
  moyenne: { fr: "c'est un facteur important, mais pas le seul", en: "it is an important factor, but not the only one" },
  faible: { fr: "c'est un facteur secondaire : d'autres éléments pèsent davantage", en: "it is a secondary factor: other things matter more" },
  negligeable: { fr: "son poids est minime", en: "its weight is minimal" },
};

const FORCE_LIEN: Record<ComparaisonGroupes["test"]["ampleur"], { fr: string; en: string }> = {
  forte: { fr: "Lien fort", en: "Strong link" },
  moyenne: { fr: "Lien moyen", en: "Medium link" },
  faible: { fr: "Lien faible", en: "Weak link" },
  negligeable: { fr: "Lien minime", en: "Minimal link" },
};

/** « 5,4 fois plus » quand le rapport est parlant, sinon l'écart brut. */
function comparerMoyennes(haut: number, bas: number, langue: Langue): string {
  if (bas > 0 && haut / bas >= 1.5) {
    return langue === "en" ? `${nombre(haut / bas, langue)} times as much` : `${nombre(haut / bas, langue)} fois plus`;
  }
  return langue === "en" ? `a gap of ${nombre(haut - bas, langue)}` : `un écart de ${nombre(haut - bas, langue)}`;
}

/** Phrase qui dit, sans jargon, ce que le test permet de conclure et ce qu'il ne permet pas. */
export function interpreterTest(t: TestStatistique, langue: Langue = "fr"): string {
  const L = (fr: string, en: string) => (langue === "en" ? en : fr);
  let texte: string;

  if (t.type === "comparaison") {
    const haut = t.groupes[0], bas = t.groupes[t.groupes.length - 1];
    if (t.significatif) {
      const ecart = comparerMoyennes(haut.moyenne, bas.moyenne, langue);
      const poids = POIDS_FACTEUR[t.test.ampleur][langue];
      texte = t.methode === "t-welch"
        ? L(
            `Oui : « ${t.mesure} » est plus élevé pour « ${haut.nom} » que pour « ${bas.nom} ». En moyenne ${nombre(haut.moyenne, langue)} contre ${nombre(bas.moyenne, langue)}, soit ${ecart}. Cet écart est trop net pour être dû au hasard ; ${poids}.`,
            `Yes: “${t.mesure}” is higher for “${haut.nom}” than for “${bas.nom}”. On average ${nombre(haut.moyenne, langue)} versus ${nombre(bas.moyenne, langue)}, i.e. ${ecart}. This gap is too clear to be chance; ${poids}.`
          )
        : L(
            `Oui : « ${t.mesure} » change vraiment selon « ${t.dimension} ». En moyenne, « ${haut.nom} » est à ${nombre(haut.moyenne, langue)} et « ${bas.nom} » à ${nombre(bas.moyenne, langue)}, soit ${ecart}. À lui seul, « ${t.dimension} » explique ${Math.round(100 * t.test.effet)} % des différences de « ${t.mesure} » d'une ligne à l'autre : ${poids}.`,
            `Yes: “${t.mesure}” really changes with “${t.dimension}”. On average, “${haut.nom}” is at ${nombre(haut.moyenne, langue)} and “${bas.nom}” at ${nombre(bas.moyenne, langue)}, i.e. ${ecart}. On its own, “${t.dimension}” explains ${Math.round(100 * t.test.effet)} % of the differences in “${t.mesure}” from one row to the next: ${poids}.`
          );
    } else {
      texte = L(
        `Non : rien ne prouve que « ${t.mesure} » dépende de « ${t.dimension} ». Les petits écarts visibles entre groupes peuvent être dus au hasard.`,
        `No: nothing shows that “${t.mesure}” depends on “${t.dimension}”. The small gaps between groups may be due to chance.`
      );
    }
  } else {
    if (t.prudences.includes("redondant")) {
      texte = L(
        `« ${t.colonneA} » et « ${t.colonneB} » disent presque la même chose (par exemple une ville et sa région) : connaître l'une donne l'autre. Ce lien est évident et n'apprend rien de nouveau.`,
        `“${t.colonneA}” and “${t.colonneB}” say almost the same thing (e.g. a city and its region): knowing one gives the other. This link is obvious and adds no new insight.`
      );
    } else if (t.significatif) {
      const e = t.test.ecartMax;
      const force = FORCE_LIEN[t.test.ampleur][langue].toLowerCase();
      texte = L(
        `Oui : « ${t.colonneA} » et « ${t.colonneB} » vont ensemble (${force}) : certaines combinaisons reviennent plus souvent que si les deux n'avaient aucun rapport.`,
        `Yes: “${t.colonneA}” and “${t.colonneB}” go together (${force}): some combinations appear more often than if the two were unrelated.`
      );
      if (e) texte += L(
        ` Exemple : « ${e.ligne} » avec « ${e.colonne} » apparaît ${e.observe} fois, alors qu'on l'attendrait environ ${nombre(e.attendu, langue)} fois.`,
        ` Example: “${e.ligne}” with “${e.colonne}” appears ${e.observe} times, versus about ${nombre(e.attendu, langue)} expected.`
      );
    } else {
      texte = L(
        `Non : rien ne prouve un lien entre « ${t.colonneA} » et « ${t.colonneB} ».`,
        `No: nothing shows a link between “${t.colonneA}” and “${t.colonneB}”.`
      );
    }
  }

  for (const pr of t.prudences) {
    if (pr === "effetNegligeable") texte += L(" L'écart existe mais il est trop petit pour compter en pratique.", " The gap exists but is too small to matter in practice.");
    if (pr === "petitEchantillon") texte += L(" Peu de données : à confirmer sur un échantillon plus large.", " Limited data: confirm on a larger sample.");
    if (pr === "approximatif") texte += L(" Plusieurs combinaisons sont rares : le résultat est approximatif.", " Several combinations are rare: the result is approximate.");
    if (pr === "groupesExclus") texte += L(" Les groupes d'une seule ligne ont été laissés de côté.", " Single-row groups were left out.");
  }
  return texte;
}

/** Ce que veut dire le résultat, en quelques mots (colonne d'un tableau). */
export function resumeTest(t: TestStatistique, langue: Langue = "fr"): string {
  const L = (fr: string, en: string) => (langue === "en" ? en : fr);
  if (t.type === "lien") {
    if (t.prudences.includes("redondant")) return L("Les deux colonnes disent la même chose", "Both columns say the same thing");
    if (!t.significatif) return L("Pas de lien prouvé", "No proven link");
    return L(`${FORCE_LIEN[t.test.ampleur].fr} : certaines combinaisons reviennent plus souvent`, `${FORCE_LIEN[t.test.ampleur].en}: some combinations come up more often`);
  }
  if (!t.significatif) return L("Les écarts peuvent venir du hasard", "Gaps may be due to chance");
  if (t.methode === "t-welch") {
    return L(`Plus élevé pour « ${t.groupes[0].nom} »`, `Higher for “${t.groupes[0].nom}”`);
  }
  const pct = Math.round(100 * t.test.effet);
  return pct < 1
    ? L("Écart réel mais minime", "Real but tiny gap")
    : L(`« ${t.dimension} » explique ${pct} % des écarts de « ${t.mesure} »`, `“${t.dimension}” explains ${pct} % of the gaps in “${t.mesure}”`);
}

/** Les termes techniques, pour qui veut vérifier : regroupés en une ligne discrète. */
export function detailTechnique(t: TestStatistique, langue: Langue = "fr"): string {
  return `${nomMethode(t, langue)} · ${formaterP(t.pAjustee, langue)} · ${libelleEffet(t, langue)}`;
}

export const AVERTISSEMENT_TESTS = {
  fr: "« Prouvé » veut dire que l'écart est trop net pour venir du hasard. Cela ne dit pas pourquoi : deux choses peuvent aller ensemble sans que l'une provoque l'autre. Le calcul tient compte du fait que plusieurs questions sont testées en même temps.",
  en: "“Proven” means the gap is too clear to be due to chance. It does not say why: two things can go together without one causing the other. The calculation accounts for several questions being tested at once.",
};

// ---------------------------------------------------------------------------
// Présentation commune (page Analyse, PowerPoint, Excel)
// ---------------------------------------------------------------------------

export type Verdict = "demontre" | "faible" | "nonDemontre" | "redondant";

export const LIBELLES_VERDICT: Record<Verdict, string> = {
  demontre: "Oui, prouvé",
  faible: "Oui, mais minime",
  nonDemontre: "Non prouvé",
  redondant: "Évident",
};

export function verdictTest(t: TestStatistique): Verdict {
  if (t.prudences.includes("redondant")) return "redondant";
  if (!t.significatif) return "nonDemontre";
  return t.test.ampleur === "negligeable" ? "faible" : "demontre";
}

/** La question posée, en une ligne : « Montant selon Region » ou « Statut ↔ Canal ». */
export function questionTest(t: TestStatistique): string {
  return t.type === "comparaison" ? `${t.mesure} selon ${t.dimension}` : `${t.colonneA} ↔ ${t.colonneB}`;
}

/** Les résultats démontrés d'abord, du plus net au moins net ; les liens redondants à la fin. */
export function trierTests<T extends TestStatistique>(tests: T[]): T[] {
  const rang: Record<Verdict, number> = { demontre: 0, faible: 1, nonDemontre: 2, redondant: 3 };
  return [...tests].sort((a, b) => rang[verdictTest(a)] - rang[verdictTest(b)] || a.pAjustee - b.pAjustee);
}
