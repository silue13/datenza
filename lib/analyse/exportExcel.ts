import ExcelJS from "exceljs";
import { titreEtape } from "./etapes";
import { type Cellule, type StatsNumeriques, parseNombre, estValeurVide, estColonneIdentifiant, estColonneTemporelle } from "./utils";
import type { analyserColonnes } from "./analyse";

type ResultatAnalyse = ReturnType<typeof analyserColonnes>;
import { convertirDate, detecterOrdreDate } from "./dates";
import { operationPour } from "./mesures";
import { LIBELLES_AMPLEUR } from "./inference";
import {
  AVERTISSEMENT_TESTS,
  interpreterTest,
  LIBELLES_VERDICT,
  nomMethode,
  questionTest,
  trierTests,
  verdictTest,
  type TestStatistique,
} from "./testsStatistiques";

// p-valeur lisible : notation scientifique sous 0,001, sinon trois décimales
const FORMAT_P = "[<0.001]0.0E+00;0.000";
const COULEUR_VERDICT = { demontre: "FF16A34A", faible: "FFD97706", nonDemontre: "FF64748B", redondant: "FF64748B" } as const;
// Style d'en-tête Cobalt Executive
function styliserEnTete(worksheet: ExcelJS.Worksheet) {
  const headerRow = worksheet.getRow(1);
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } }; // slate-900
    cell.font = { color: { argb: "FFFFFFFF" }, bold: true, size: 11, name: "Calibri" };
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = { bottom: { style: "medium", color: { argb: "FF1E293B" } } };
  });
}

// Zébrures d'alternance des lignes
function zebrerLigne(row: ExcelJS.Row, index: number) {
  if (index % 2 === 0) {
    row.eachCell((cell) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } }; // slate-50
    });
  }
}



export async function exporterExcelExecutive(
  nomProjet: string,
  entetes: string[],
  corps: Cellule[][],
  analyse?: ResultatAnalyse | null,
  rapport?: { type: string; texte: string }[]
) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "DATENZA v2.0";
  workbook.created = new Date();

  const aUneSource = entetes[0] === "Fichier Source";
  const wsData = workbook.addWorksheet(titreEtape("donnees"), {
    views: [{ state: "frozen", xSplit: aUneSource ? 1 : 0, ySplit: 1, showGridLines: true }],
  });

  wsData.addRow(entetes);
  styliserEnTete(wsData);

  // Nature de chaque colonne décidée UNE fois, d'après ses valeurs (plus de devinette sur un bout de nom :
  // « Préfecture » contient « ref », « Valide » contient « id »… et restaient en texte).
  type Nature = "texte" | "date" | "entier" | "decimal" | "pourcent" | "statut";
  const sansAccent = (x: string) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const natures: { nature: Nature; diviser: boolean; ordre: "JMA" | "MJA" }[] = entetes.map((nom, j) => {
    const valeurs = corps.map((l) => l[j]);
    const nonVides = valeurs.filter((v) => !estValeurVide(v));
    const n = sansAccent(nom);
    const ordre = detecterOrdreDate(nonVides);
    const base = { diviser: false, ordre };
    if (!nonVides.length || nom === "Fichier Source") return { nature: "texte" as Nature, ...base };
    if (/(statut|status|etat|controle|state)/.test(n)) return { nature: "statut" as Nature, ...base };
    if (estColonneIdentifiant(nom, valeurs)) return { nature: "texte" as Nature, ...base };
    const echantillon = nonVides.slice(0, 2000);
    if (echantillon.filter((v) => convertirDate(v, ordre)).length / echantillon.length >= 0.8) return { nature: "date" as Nature, ...base };
    if (estColonneTemporelle(nom, valeurs)) return { nature: "texte" as Nature, ...base }; // années, mois en lettres, trimestres
    const nums = echantillon.map((v) => (typeof v === "boolean" ? null : parseNombre(v)));
    const valides = nums.filter((x): x is number => x !== null);
    if (valides.length / echantillon.length < 0.8) return { nature: "texte" as Nature, ...base };
    const marquePourcent = echantillon.some((v) => typeof v === "string" && v.includes("%"));
    if (marquePourcent || /(%|\bpct\b|pourcent|\btaux\b|percent)/.test(n)) {
      // Une seule règle pour toute la colonne : 25 -> 25 %, mais une colonne déjà en fractions (0,25) reste telle quelle
      const maxAbs = valides.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
      return { nature: "pourcent" as Nature, diviser: marquePourcent || maxAbs > 1, ordre };
    }
    return { nature: (valides.every((x) => Number.isInteger(x)) ? "entier" : "decimal") as Nature, ...base };
  });

  const BORDURE = {
    left: { style: "thin" as const, color: { argb: "FFE2E8F0" } },
    right: { style: "thin" as const, color: { argb: "FFE2E8F0" } },
    bottom: { style: "thin" as const, color: { argb: "FFE2E8F0" } },
  };

  corps.forEach((ligneData, index) => {
    // Conversion des valeurs AVANT l'écriture : vrais nombres, vraies dates, vrais pourcentages
    const valeurs = entetes.map((_, j) => {
      const v = ligneData[j];
      const { nature, diviser, ordre } = natures[j];
      if (estValeurVide(v)) return null;
      if (nature === "date") {
        const d = convertirDate(v, ordre);
        // Date construite en UTC : Excel affiche exactement le jour lu, quel que soit le fuseau du navigateur
        return d ? new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes())) : v;
      }
      if (nature === "entier" || nature === "decimal" || nature === "pourcent") {
        const x = typeof v === "boolean" ? null : parseNombre(v);
        if (x === null) return v;
        return nature === "pourcent" && diviser ? x / 100 : x;
      }
      return v;
    });
    const row = wsData.addRow(valeurs);
    zebrerLigne(row, index);

    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const { nature } = natures[colNumber - 1] ?? { nature: "texte" as Nature };
      const valStr = String(cell.value ?? "").trim();
      cell.border = BORDURE;

      if (nature === "date" && cell.value instanceof Date) {
        cell.numFmt = cell.value.getUTCHours() || cell.value.getUTCMinutes() ? "dd/mm/yyyy hh:mm" : "dd/mm/yyyy";
        cell.alignment = { horizontal: "center", vertical: "middle" };
      } else if ((nature === "entier" || nature === "decimal" || nature === "pourcent") && typeof cell.value === "number") {
        cell.numFmt = nature === "pourcent" ? "0.00%" : nature === "entier" ? "#,##0" : "#,##0.00";
        cell.alignment = { horizontal: "right", vertical: "middle" };
        if (cell.value < 0) cell.font = { color: { argb: "FFDC2626" }, bold: true };
      } else if (nature === "statut") {
        cell.alignment = { horizontal: "center", vertical: "middle" };
        const valBas = sansAccent(valStr);
        if (["ok", "succes", "paye", "valide", "ouvert", "livre", "approuve", "termine", "conforme"].some((m) => valBas.includes(m))) {
          cell.font = { color: { argb: "FF16A34A" }, bold: true };
        } else if (["alerte", "controler", "attente", "en cours", "retard"].some((m) => valBas.includes(m))) {
          cell.font = { color: { argb: "FFD97706" }, bold: true };
        } else if (["erreur", "echec", "ferme", "manquant", "defaillance", "rejete", "annule", "refuse"].some((m) => valBas.includes(m))) {
          cell.font = { color: { argb: "FFDC2626" }, bold: true };
        }
      } else {
        cell.alignment = { vertical: "middle", horizontal: valStr.length > 20 ? "left" : "center" };
      }
    });
  });

  // Filtres automatiques sur la ligne d'en-têtes
  if (entetes.length) {
    wsData.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: entetes.length } };
  }

  // Largeur d'après l'en-tête et un échantillon de lignes (inutile de parcourir 100 000 cellules par colonne)
  wsData.columns.forEach((column, j) => {
    let max = Math.max(10, String(entetes[j] ?? "").length);
    const nature = natures[j]?.nature;
    for (let i = 0; i < Math.min(corps.length, 500); i++) {
      const v = corps[i][j];
      if (v !== null && v !== undefined) max = Math.max(max, String(v).length);
    }
    if (nature === "date") max = Math.max(12, Math.min(max, 18));
    column.width = Math.min(max + 4, 45);
  });

  // =========================================================================
  // ÉTAPE 2 : SYNTHÈSE (les feuilles de l'étape 3 détaillent colonnes, corrélations et tests)
  // =========================================================================
  const LIBELLES_FAIT: Record<string, string> = {
    intro: "Périmètre", qualite: "Qualité", mesure: "Chiffre clé", categorie: "Répartition", anomalie: "Point de vigilance",
  };
  const faits = (rapport ?? []).filter((b) => !b.texte.includes("Fichier Source") && !["numerique", "correlation", "test"].includes(b.type));
  if (faits.length > 0) {
    const wsRap = workbook.addWorksheet(titreEtape("synthese"), {
      views: [{ state: "frozen", ySplit: 1, showGridLines: true }],
    });
    wsRap.addRow(["Nature", "Constat"]);
    styliserEnTete(wsRap);

    faits.forEach((bloc, i: number) => {
      const row = wsRap.addRow([LIBELLES_FAIT[bloc.type] ?? "Constat", bloc.texte]);
      zebrerLigne(row, i);
      row.getCell(1).alignment = { vertical: "top" };
      row.getCell(1).font = { bold: true, color: { argb: "FF1D4ED8" } };
      row.getCell(2).alignment = { wrapText: true, vertical: "top" };
    });

    wsRap.getColumn(1).width = 20;
    wsRap.getColumn(2).width = 100;
  }

  // =========================================================================
  // ÉTAPE 3 : STATISTIQUES (colonnes, corrélations, tests, groupes)
  // =========================================================================
  if (analyse && analyse.statistiques) {
    const wsStats = workbook.addWorksheet(`${titreEtape("statistiques").split(".")[0]}. Colonnes`, {
      views: [{ state: "frozen", ySplit: 1, showGridLines: true }],
    });
    wsStats.addRow(["Colonne", "Nature", "Remplissage", "Détail"]);
    styliserEnTete(wsStats);

    Object.entries(analyse.statistiques).forEach(([nomCol, info], i) => {
      if (nomCol === "Fichier Source") return;

      let detail = "—";
      // Forme des statistiques selon le type de colonne (voir analyserColonnes)
      const stats = info.stats;
      const num = stats as unknown as StatsNumeriques;
      const cat = stats as { topValeurs?: { valeur: string; pourcentage: number }[]; nbCategoriesDistinctes?: number };
      const ident = stats as { unicite?: number; distincts?: number };
      const dates = stats as { min?: string | null; max?: string | null };

      if (info.type === "numerique" && stats) {
        const s = num;
        const nf = (x: number | null | undefined) => (x === null || x === undefined ? "-" : x.toLocaleString("fr-FR"));
        // Additionner un taux, un ratio ou une taille moyenne n'a pas de sens : pas de total pour ces colonnes
        const total = operationPour(nomCol) === "somme" ? `total ${nf(s.somme)}, ` : "";
        detail = `${total}moyenne ${nf(s.moyenne)}, médiane ${nf(s.mediane)}, écart-type ${nf(s.ecartType)}, de ${nf(s.min)} à ${nf(s.max)}${s.atypiques ? `, ${s.atypiques} valeur(s) atypique(s)` : ""}`;
      } else if (info.type === "categorielle" && cat.topValeurs && cat.topValeurs.length > 0) {
        detail = `${cat.nbCategoriesDistinctes} valeurs différentes, la plus fréquente : ${cat.topValeurs[0].valeur} (${cat.topValeurs[0].pourcentage} %)`;
      } else if (info.type === "identifiant" && stats) {
        detail = `${ident.distincts} valeurs différentes (${ident.unicite} % uniques)`;
      } else if (info.type === "date" && stats) {
        detail = `du ${dates.min?.slice(0, 10)} au ${dates.max?.slice(0, 10)}`;
      }

      const row = wsStats.addRow([
        nomCol,
        ({ numerique: "Nombre", categorielle: "Catégorie", date: "Date", booleen: "Oui / non", identifiant: "Identifiant", texte: "Texte" } as Record<string, string>)[info.type] ?? info.type,
        info.tauxRemplissage / 100,
        detail,
      ]);

      zebrerLigne(row, i);
      row.getCell(1).font = { bold: true, color: { argb: "FF0F172A" } };
      row.getCell(3).numFmt = "0%";
      row.getCell(3).alignment = { horizontal: "center" };
    });

    wsStats.getColumn(1).width = 25;
    wsStats.getColumn(2).width = 18;
    wsStats.getColumn(3).width = 15;
    wsStats.getColumn(4).width = 110;
  }

  // =========================================================================
  // Étape 3 : corrélations
  // =========================================================================
  if (analyse && analyse.correlations && analyse.correlations.length > 0) {
    const wsCorr = workbook.addWorksheet(`${titreEtape("statistiques").split(".")[0]}. Corrélations`, {
      views: [{ state: "frozen", ySplit: 1, showGridLines: true }],
    });
    wsCorr.addRow(["Colonne A", "Colonne B", "Coefficient (r)", "Lecture", "p-valeur (corrigée)", "Significative"]);
    styliserEnTete(wsCorr);

    [...analyse.correlations]
      .filter((c) => c.colonneA !== "Fichier Source" && c.colonneB !== "Fichier Source")
      .sort((a, b) => Math.abs(b.coefficient) - Math.abs(a.coefficient))
      .forEach((c, i) => {
        const testee = typeof c.pValeur === "number";
        const row = wsCorr.addRow([
          c.colonneA,
          c.colonneB,
          c.coefficient,
          c.interpretation,
          testee ? c.pValeur : "—",
          testee ? (c.significative ? "Oui" : "Non (peut venir du hasard)") : "—",
        ]);
        row.getCell(5).numFmt = FORMAT_P;
        row.getCell(5).alignment = { horizontal: "center" };
        zebrerLigne(row, i);
        row.getCell(1).font = { bold: true };
        row.getCell(2).font = { bold: true };
        row.getCell(3).numFmt = "0.00";
        row.getCell(3).alignment = { horizontal: "center" };

        if (Math.abs(c.coefficient) >= 0.7) {
          row.getCell(3).font = { color: { argb: "FF16A34A" }, bold: true };
        } else if (Math.abs(c.coefficient) >= 0.4) {
          row.getCell(3).font = { color: { argb: "FF2563EB" }, bold: true };
        }
      });

    wsCorr.getColumn(1).width = 25;
    wsCorr.getColumn(2).width = 25;
    wsCorr.getColumn(3).width = 20;
    wsCorr.getColumn(4).width = 70;
    wsCorr.getColumn(5).width = 20;
    wsCorr.getColumn(6).width = 28;
  }

  // =========================================================================
  // Étape 3 : tests statistiques et groupes testés
  // =========================================================================
  const tests: TestStatistique[] = trierTests(analyse?.tests ?? []);
  if (tests.length > 0) {
    const wsTests = workbook.addWorksheet(`${titreEtape("statistiques").split(".")[0]}. Tests`, {
      views: [{ state: "frozen", ySplit: 1, showGridLines: true }],
    });
    wsTests.addRow([
      "Question testée", "Verdict", "Méthode", "Statistique", "Degrés de liberté", "p-valeur (corrigée)",
      "Taille d'effet", "Mesure de l'effet", "Ampleur", "Lignes", "Conclusion",
    ]);
    styliserEnTete(wsTests);
    tests.forEach((t, i) => {
      const v = verdictTest(t);
      const ddl = Array.isArray(t.test.ddl) ? t.test.ddl.map((x) => Math.round(x * 10) / 10).join(" ; ") : Math.round(t.test.ddl * 10) / 10;
      const mesureEffet = t.type === "lien" ? "V de Cramér" : t.methode === "t-welch" ? "d de Cohen" : "η² (part expliquée)";
      const row = wsTests.addRow([
        questionTest(t), LIBELLES_VERDICT[v], nomMethode(t), t.test.statistique, ddl, t.pAjustee,
        t.test.effet, mesureEffet, LIBELLES_AMPLEUR[t.test.ampleur].fr, t.nbLignes, interpreterTest(t),
      ]);
      zebrerLigne(row, i);
      row.getCell(1).font = { bold: true };
      row.getCell(2).font = { bold: true, color: { argb: COULEUR_VERDICT[v] } };
      row.getCell(4).numFmt = "0.00";
      row.getCell(6).numFmt = FORMAT_P;
      row.getCell(7).numFmt = "0.00";
      row.getCell(10).numFmt = "#,##0";
      row.eachCell((c) => (c.alignment = { vertical: "top", wrapText: true }));
    });
    const note = wsTests.addRow([]);
    note.height = 6;
    const avert = wsTests.addRow([AVERTISSEMENT_TESTS.fr]);
    wsTests.mergeCells(avert.number, 1, avert.number, 11);
    avert.getCell(1).font = { italic: true, color: { argb: "FF64748B" } };
    avert.getCell(1).alignment = { wrapText: true, vertical: "top" };
    avert.height = 32;
    [30, 16, 20, 12, 16, 18, 13, 20, 13, 10, 90].forEach((w, j) => (wsTests.getColumn(j + 1).width = w));

    const comparaisons = tests.filter((t) => t.type === "comparaison");
    if (comparaisons.length > 0) {
      const wsGroupes = workbook.addWorksheet(`${titreEtape("statistiques").split(".")[0]}. Groupes testés`, {
        views: [{ state: "frozen", ySplit: 1, showGridLines: true }],
      });
      wsGroupes.addRow([
        "Mesure", "Dimension", "Groupe", "Lignes", "Moyenne", "Écart-type", "Médiane", "1er quartile", "3e quartile",
        "Moustache basse", "Moustache haute", "Valeurs atypiques",
      ]);
      styliserEnTete(wsGroupes);
      let i = 0;
      for (const t of comparaisons) {
        for (const g of t.groupes) {
          const row = wsGroupes.addRow([
            t.mesure, t.dimension, g.nom, g.n, g.moyenne, g.ecartType, g.mediane, g.q1, g.q3, g.moustacheBasse, g.moustacheHaute, g.nbAtypiques,
          ]);
          zebrerLigne(row, i++);
          row.getCell(3).font = { bold: true };
          for (let j = 5; j <= 11; j++) row.getCell(j).numFmt = "#,##0.00";
        }
      }
      [22, 20, 22, 9, 13, 13, 13, 13, 13, 16, 16, 16].forEach((w, j) => (wsGroupes.getColumn(j + 1).width = w));
    }
  }

  // =========================================================================
  // TÉLÉCHARGEMENT DIRECT
  // =========================================================================
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const nomBase = (nomProjet || "donnees").replace(/\.[^/.]+$/, "");
  a.href = url;
  a.download = `DATENZA_Audit_${nomBase}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}