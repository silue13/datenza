"use client";

// Fusion et comparaison : rapprocher deux fichiers ligne à ligne (valeurs identiques ou différentes, lignes communes ou
// manquantes), suivre des lignes à travers plusieurs fichiers, ou réunir plusieurs fichiers en un seul.
// Parcours en étapes numérotées, comme les pages Accueil et Analyse.
import { useState, useCallback, useMemo, type ChangeEvent, type DragEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";
import { lireFichier, EXTENSIONS_ACCEPTEES } from "../../lib/import/importer";
import type { Cellule } from "../../lib/analyse/utils";
import {
  UploadCloud,
  Loader2,
  Trash2,
  BarChart2,
  Download,
  ArrowRight,
  Layers,
  GitCompare,
  Files,
  AlertCircle,
  ChevronDown,
  Scale,
  FileSpreadsheet,
} from "lucide-react";
import { useData } from "../context/DataContext";
import TitreEtape from "../components/TitreEtape";
import BlocInterpretation from "../components/BlocInterpretation";
import CorrespondanceColonnes from "../components/CorrespondanceColonnes";
import ColonnesACocher from "../components/ColonnesACocher";
import { ReglagesComparaisonMulti } from "../components/ComparaisonMulti";
import { appliquerCorrespondance, suggererCorrespondance } from "../../lib/analyse/correspondance";
import { assemblerComparaison, colonnesCommunesMulti, comparerPlusieursFichiers, type ResultatMultiComparaison } from "../../lib/analyse/comparaison";
import { interpreterFusion, interpreterMultiComparaison } from "../../lib/analyse/interpretationFusion";
import {
  apercuCorrespondance,
  colonneCorrespondante,
  colonnesComparables,
  suggererCles,
  fusionnerEtNettoyer,
  type FichierEntree,
  type OptionsNettoyage,
  type ResultatFusionNettoyage,
  type TypeJointure,
} from "../../lib/analyse/fusion";

type Operation = "jointure" | "multi" | "empilement";

const OPERATIONS: { id: Operation; titre: string; detail: string; icone: ReactNode }[] = [
  {
    id: "jointure",
    titre: "Comparer deux fichiers",
    detail: "Factures et paiements, stock et inventaire… Retrouvez ce qui manque, ce qui est en trop et les valeurs qui diffèrent.",
    icone: <GitCompare className="w-5 h-5" aria-hidden="true" />,
  },
  {
    id: "multi",
    titre: "Comparer plusieurs fichiers",
    detail: "Un fichier par mois ou par agence : suivez chaque client ou produit, présent partout, apparu ou disparu.",
    icone: <Files className="w-5 h-5" aria-hidden="true" />,
  },
  {
    id: "empilement",
    titre: "Fusionner",
    detail: "Réunissez des fichiers de même structure en un seul tableau, puis analysez-le comme un fichier normal.",
    icone: <Layers className="w-5 h-5" aria-hidden="true" />,
  },
];

/** Ce que l'on veut obtenir en comparant deux fichiers. */
const TYPES_JOINTURE: { id: TypeJointure; titre: string; libelle: string; detail: string }[] = [
  {
    id: "comparaison",
    titre: "Comparer les valeurs",
    libelle: "Comparaison des valeurs",
    detail: "Pour chaque ligne, indique si les valeurs sont les mêmes dans les deux fichiers et chiffre les écarts (montant facturé et montant payé, par exemple).",
  },
  { id: "inter", titre: "Les lignes présentes dans les deux", libelle: "Lignes communes", detail: "Seules les lignes retrouvées dans les deux fichiers, avec les colonnes des deux." },
  { id: "anti_gauche", titre: "Les lignes seulement dans la référence", libelle: "Lignes propres à la référence", detail: "Ce qui manque dans le second fichier (factures non payées, par exemple)." },
  { id: "anti_droite", titre: "Les lignes seulement dans le second", libelle: "Lignes propres au second fichier", detail: "Ce qui est en trop ou nouveau (paiements sans facture, par exemple)." },
  { id: "gauche_externe", titre: "La référence, complétée par le second", libelle: "Référence complétée", detail: "Toutes les lignes de la référence, avec les colonnes du second quand la ligne y existe." },
  { id: "externe_complete", titre: "Tout garder", libelle: "Tout garder", detail: "Toutes les lignes des deux fichiers, rapprochées quand c'est possible : rien n'est perdu." },
];

/** Couleur des statuts dans les aperçus (le texte reste lisible en clair comme en sombre). */
const STYLE_STATUT: Record<string, string> = {
  Identique: "font-semibold text-emerald-700 dark:text-emerald-400",
  "Différent": "font-semibold text-rose-700 dark:text-rose-400",
  "Absent de A": "font-semibold text-amber-700 dark:text-amber-400",
  "Absent de B": "font-semibold text-amber-700 dark:text-amber-400",
  Partout: "font-semibold text-emerald-700 dark:text-emerald-400",
  Disparue: "font-semibold text-rose-700 dark:text-rose-400",
  Apparue: "font-semibold text-blue-700 dark:text-blue-400",
};

type Options = {
  supprimerDoublons: boolean;
  doublonsEntreFichiers: boolean;
  harmoniserFormatsNumeriques: boolean;
  harmoniserDates: boolean;
  nettoyerEspaces: boolean;
  remplirValeursVides: boolean;
  valeurRemplacementVide: string;
  alignerColonnesSimilaires: boolean;
};

const sansExtension = (n?: string) => (n ?? "").replace(/\.[^/.]+$/, "");

export default function FusionComparaisonPage() {
  const router = useRouter();
  const { chargerEtAnalyser, enregistrerMaintenant } = useData();

  const [fichiersBruts, setFichiersBruts] = useState<FichierEntree[]>([]);
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState("");
  const [estEnGlissement, setEstEnGlissement] = useState(false);
  const [resultat, setResultat] = useState<ResultatFusionNettoyage | null>(null);
  const [resultatMulti, setResultatMulti] = useState<ResultatMultiComparaison | null>(null);
  const [ouvertureEnCours, setOuvertureEnCours] = useState(false);

  // Opération choisie
  const [operation, setOperationBrute] = useState<Operation>("jointure");
  // Comparaison de deux fichiers
  const [idxTableA, setIdxTableA] = useState<number>(0);
  const [idxTableB, setIdxTableB] = useState<number>(1);
  const [cleChoisieA, setCleChoisieA] = useState<string>("");
  const [cleChoisieB, setCleChoisieB] = useState<string>("");
  const [typeJointure, setTypeJointure] = useState<TypeJointure>("comparaison");
  const [colonnesExclues, setColonnesExclues] = useState<string[]>([]);
  // Comparaison de plusieurs fichiers : ordre, clé choisie par fichier (par nom de fichier), colonnes décochées
  const [ordreMulti, setOrdreMulti] = useState<number[]>([]);
  const [clesMultiChoisies, setClesMultiChoisies] = useState<Record<string, string>>({});
  const [colonnesExcluesMulti, setColonnesExcluesMulti] = useState<string[]>([]);
  // Correspondances corrigées à la main, par couple « référence>fichier » : colonne de référence -> colonne choisie (null = aucune)
  const [correspChoisies, setCorrespChoisies] = useState<Record<string, Record<string, string | null>>>({});

  const [options, setOptions] = useState<Options>({
    supprimerDoublons: true,
    doublonsEntreFichiers: false,
    harmoniserFormatsNumeriques: true,
    harmoniserDates: true,
    nettoyerEspaces: true,
    remplirValeursVides: false,
    valeurRemplacementVide: "N/A",
    alignerColonnesSimilaires: true,
  });

  /** Tout changement de réglage rend le résultat affiché périmé. */
  const perime = () => {
    setResultat(null);
    setResultatMulti(null);
  };
  const setOperation = (o: Operation) => {
    setOperationBrute(o);
    perime();
  };
  const changerOption = (cle: keyof Options, valeur: boolean) => {
    setOptions((o) => ({ ...o, [cle]: valeur }));
    perime();
  };

  // ------------------------------------------------------------ Comparaison de deux fichiers : clés proposées
  const tableA = fichiersBruts[idxTableA] || fichiersBruts[0];
  const tableB = fichiersBruts[idxTableB] || fichiersBruts[1];
  const colonnesA = useMemo(() => tableA?.entetes || [], [tableA]);
  const colonnesB = useMemo(() => tableB?.entetes || [], [tableB]);

  // Clés proposées d'après les valeurs réellement communes aux deux fichiers
  const suggestion = useMemo(() => (tableA && tableB && tableA !== tableB ? suggererCles(tableA, tableB) : null), [tableA, tableB]);

  const cleActiveA = useMemo(() => {
    if (colonnesA.includes(cleChoisieA)) return cleChoisieA;
    if (suggestion && colonnesA.includes(suggestion.cleA)) return suggestion.cleA;
    const prio = colonnesA.find((h) => /(id|code|ref|matricule|numero)/i.test(h));
    return prio || colonnesA[0] || "";
  }, [colonnesA, cleChoisieA, suggestion]);

  const cleActiveB = useMemo(() => {
    if (colonnesB.includes(cleChoisieB)) return cleChoisieB;
    if (suggestion && suggestion.cleA === cleActiveA && colonnesB.includes(suggestion.cleB)) return suggestion.cleB;
    const prioCommune = colonnesB.find((h) => h.toLowerCase() === cleActiveA.toLowerCase());
    if (prioCommune) return prioCommune;
    const prio = colonnesB.find((h) => /(id|code|ref|matricule|numero)/i.test(h));
    return prio || colonnesB[0] || "";
  }, [colonnesB, cleChoisieB, cleActiveA, suggestion]);

  // Part des lignes retrouvées, avant de lancer
  const apercu = useMemo(
    () => (tableA && tableB && tableA !== tableB ? apercuCorrespondance(tableA, tableB, cleActiveA, cleActiveB) : null),
    [tableA, tableB, cleActiveA, cleActiveB]
  );

  // ------------------------------------------------------------ Comparaison de plusieurs fichiers : ordre et clés
  // Ordre effectif : celui choisi, complété des fichiers ajoutés depuis
  const ordre = useMemo(() => {
    const valides = ordreMulti.filter((i) => i < fichiersBruts.length);
    return [...valides, ...fichiersBruts.map((_, i) => i).filter((i) => !valides.includes(i))];
  }, [ordreMulti, fichiersBruts]);
  const fichiersOrdonnes = useMemo(() => ordre.map((i) => fichiersBruts[i]), [ordre, fichiersBruts]);
  // Clé de chaque fichier : choisie, sinon proposée d'après les valeurs communes avec le premier fichier
  const clesMulti = useMemo(() => {
    if (fichiersOrdonnes.length < 2) return [];
    const premier = fichiersOrdonnes[0];
    const cle0 =
      (premier.entetes.includes(clesMultiChoisies[premier.nom]) && clesMultiChoisies[premier.nom]) ||
      suggererCles(premier, fichiersOrdonnes[1])?.cleA ||
      premier.entetes[0];
    return fichiersOrdonnes.map((f, pos) => {
      if (pos === 0) return cle0;
      const choisie = clesMultiChoisies[f.nom];
      if (choisie && f.entetes.includes(choisie)) return choisie;
      return colonneCorrespondante(premier, cle0, f) ?? f.entetes[0];
    });
  }, [fichiersOrdonnes, clesMultiChoisies]);

  // ------------------------------------------------------------ Correspondance des colonnes (noms différents)
  // Un fichier de référence, et pour chacun des autres la colonne qui désigne la même chose
  const indexRef = operation === "jointure" ? idxTableA : operation === "multi" ? (ordre[0] ?? 0) : 0;
  const indicesAutres = useMemo(
    () => (operation === "jointure" ? [idxTableB] : ordre.filter((i) => i !== indexRef)).filter((i) => i < fichiersBruts.length && i !== indexRef),
    [operation, idxTableB, ordre, indexRef, fichiersBruts.length]
  );
  const cleDuFichier = useCallback(
    (i: number): string | undefined =>
      operation === "jointure"
        ? i === idxTableA
          ? cleActiveA
          : i === idxTableB
            ? cleActiveB
            : undefined
        : operation === "multi"
          ? clesMulti[ordre.indexOf(i)]
          : undefined,
    [operation, idxTableA, idxTableB, cleActiveA, cleActiveB, clesMulti, ordre]
  );
  const correspondances = useMemo(() => {
    const ref = fichiersBruts[indexRef];
    const res: Record<number, Record<string, string | null>> = {};
    if (!ref) return res;
    const exclusRef = [cleDuFichier(indexRef)].filter(Boolean) as string[];
    for (const i of indicesAutres) {
      const autre = fichiersBruts[i];
      const exclus = [cleDuFichier(i)].filter(Boolean) as string[];
      const proposee = suggererCorrespondance(ref, autre, exclusRef, exclus);
      const choisie = correspChoisies[`${indexRef}>${i}`] ?? {};
      const fusion: Record<string, string | null> = {};
      for (const c of Object.keys(proposee)) {
        const v = c in choisie ? choisie[c] : proposee[c];
        fusion[c] = v && autre.entetes.includes(v) && !exclus.includes(v) ? v : null;
      }
      // Une même colonne ne peut correspondre qu'à une seule colonne de référence : les choix manuels d'abord, puis les propositions
      const vues = new Set<string>();
      for (const c of new Set([...Object.keys(choisie).filter((k) => k in fusion), ...Object.keys(fusion)])) {
        const v = fusion[c];
        if (!v) continue;
        if (vues.has(v)) fusion[c] = null;
        else vues.add(v);
      }
      res[i] = fusion;
    }
    return res;
  }, [fichiersBruts, indexRef, indicesAutres, cleDuFichier, correspChoisies]);

  // Fichiers avec les colonnes rapprochées renommées : c'est sur eux que portent comparaison, fusion et analyse comparée
  const fichiersEffectifs = useMemo(
    () => fichiersBruts.map((f, i) => (correspondances[i] ? appliquerCorrespondance(f, correspondances[i]) : f)),
    [fichiersBruts, correspondances]
  );
  const tableAEff = fichiersEffectifs[idxTableA] || fichiersEffectifs[0];
  const tableBEff = fichiersEffectifs[idxTableB] || fichiersEffectifs[1];
  const fichiersOrdonnesEff = useMemo(() => ordre.map((i) => fichiersEffectifs[i]), [ordre, fichiersEffectifs]);
  const comparables = useMemo(
    () => (tableAEff && tableBEff && idxTableA !== idxTableB ? colonnesComparables(tableAEff, tableBEff, cleActiveA, cleActiveB) : []),
    [tableAEff, tableBEff, idxTableA, idxTableB, cleActiveA, cleActiveB]
  );
  const colonnesMulti = useMemo(
    () => (fichiersOrdonnesEff.length >= 2 ? colonnesCommunesMulti(fichiersOrdonnesEff, clesMulti) : []),
    [fichiersOrdonnesEff, clesMulti]
  );

  // ------------------------------------------------------------ Import
  const traiterFichiersDeposes = useCallback(async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    // Copie : la liste du champ est vidée dès qu'on le réinitialise, avant la fin des lectures
    const liste = Array.from(files);
    setChargement(true);
    setErreur("");

    const nouveaux: FichierEntree[] = [];
    const echecs: string[] = [];
    for (const file of liste) {
      try {
        const tableau = await lireFichier(file);
        nouveaux.push({ nom: file.name, entetes: tableau.entetes, corps: tableau.corps });
      } catch (err) {
        console.error(`Erreur lors de la lecture de ${file.name}`, err);
        echecs.push(file.name);
      }
    }

    if (echecs.length > 0) {
      setErreur(
        echecs.length === 1
          ? `Le fichier « ${echecs[0]} » n'a pas pu être lu. Vérifiez qu'il s'agit bien d'un fichier Excel, CSV, TSV, TXT ou JSON.`
          : `${echecs.length} fichiers n'ont pas pu être lus : ${echecs.join(", ")}.`
      );
    }
    setFichiersBruts((prev) => [...prev, ...nouveaux]);
    setResultat(null);
    setResultatMulti(null);
    setChargement(false);
  }, []);

  const evenementsDepot = {
    onDragOver: (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setEstEnGlissement(true);
    },
    onDragEnter: (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setEstEnGlissement(true);
    },
    onDragLeave: (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setEstEnGlissement(false);
    },
    onDrop: (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setEstEnGlissement(false);
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) void traiterFichiersDeposes(e.dataTransfer.files);
    },
  };

  const supprimerFichier = (index: number) => {
    setFichiersBruts((prev) => prev.filter((_, i) => i !== index));
    setIdxTableA(0);
    setIdxTableB(1);
    setCleChoisieA("");
    setCleChoisieB("");
    setCorrespChoisies({});
    setOrdreMulti([]);
    perime();
  };

  const choisirFichier = (cote: "A" | "B", index: number) => {
    // Choisir d'un côté le fichier déjà pris de l'autre : les deux sont échangés
    if (cote === "A") {
      if (index === idxTableB) setIdxTableB(idxTableA);
      setIdxTableA(index);
    } else {
      if (index === idxTableA) setIdxTableA(idxTableB);
      setIdxTableB(index);
    }
    setCleChoisieA("");
    setCleChoisieB("");
    setColonnesExclues([]);
    perime();
  };

  // ------------------------------------------------------------ Lancer
  const executerOperation = () => {
    if (fichiersBruts.length < 2) return;
    if (operation === "multi") {
      setResultat(null);
      setResultatMulti(comparerPlusieursFichiers(fichiersOrdonnesEff, clesMulti, colonnesMulti.filter((c) => !colonnesExcluesMulti.includes(c))));
      return;
    }
    setResultatMulti(null);

    const optionsCompletes: OptionsNettoyage = {
      mode: operation,
      jointure:
        operation === "jointure"
          ? {
              indexFichierA: idxTableA,
              indexFichierB: idxTableB,
              cleFichierA: cleActiveA,
              cleFichierB: cleActiveB,
              typeJointure,
              colonnesAComparer: comparables.filter((c) => !colonnesExclues.includes(c)),
            }
          : undefined,
      ...options,
    };

    const res = fusionnerEtNettoyer(fichiersEffectifs, optionsCompletes);
    if (res.rapport.mode === "empilement") {
      // Colonnes réunies grâce à la correspondance (« CA » = « Chiffre d'affaires ») : ajoutées au bilan
      const reunies = res.rapport.colonnesFusionnees;
      Object.values(correspondances).forEach((corr) =>
        Object.entries(corr).forEach(([ref, col]) => {
          if (!col || col === ref) return;
          const e = reunies.find((x) => x.nomFinal === ref);
          if (e) {
            if (!e.variantesDetectees.includes(col)) e.variantesDetectees.push(col);
          } else reunies.push({ nomFinal: ref, variantesDetectees: [ref, col] });
        })
      );
    }
    setResultat(res);
  };

  // ------------------------------------------------------------ Sorties
  const telechargerTableau = (entetes: string[], corps: unknown[][], nom: string) => {
    const classeur = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(classeur, XLSX.utils.aoa_to_sheet([entetes, ...corps]), nom.slice(0, 31));
    XLSX.writeFile(classeur, `datenza_${nom.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_")}.xlsx`);
  };

  /**
   * Le tableau devient le fichier actif, exactement comme un fichier importé (même nettoyage, même analyse).
   * « /analyse » ouvre directement l'analyse ; « / » montre l'aperçu et le choix des colonnes.
   */
  const ouvrir = async (nom: string, entetes: string[], corps: Cellule[][], destination: "/analyse" | "/") => {
    if (ouvertureEnCours) return;
    setOuvertureEnCours(true);
    setErreur("");
    try {
      await chargerEtAnalyser(nom.slice(0, 120), entetes, corps);
      // Hors ligne, Next.js recharge la page entière : les données doivent être enregistrées avant
      if (!navigator.onLine) await enregistrerMaintenant();
      router.push(destination);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "L'analyse a échoué.");
      setOuvertureEnCours(false);
    }
  };

  /** Analyse comparée : les fichiers sont empilés sur leurs colonnes communes avec « Fichier Source », ce qui active la comparaison dans l'analyse. */
  const lancerAnalyseComparee = (liste: FichierEntree[]) => {
    const assemble = assemblerComparaison(liste);
    if (!assemble) {
      setErreur("Ces fichiers n'ont aucune colonne en commun : l'analyse comparée est impossible.");
      return;
    }
    void ouvrir(`Analyse comparée (${liste.map((f) => sansExtension(f.nom)).join(" vs ")})`, assemble.entetes, assemble.corps, "/analyse");
  };

  /** Nom du fichier obtenu, tel qu'il apparaîtra dans l'analyse, les exports et les projets. */
  const nomResultat = () => {
    if (!resultat) return "";
    if (resultat.rapport.mode === "empilement") return `Fusion de ${resultat.rapport.nbFichiers} fichiers (${fichiersBruts.map((f) => sansExtension(f.nom)).join(", ")})`;
    const libelle = TYPES_JOINTURE.find((t) => t.id === resultat.rapport.typeJointure)?.libelle ?? "Rapprochement";
    return `${libelle} : ${sansExtension(tableA?.nom)} et ${sansExtension(tableB?.nom)}`;
  };

  // ------------------------------------------------------------ Affichage
  const aDesFichiers = fichiersBruts.length > 0;
  const pret = fichiersBruts.length >= 2;
  const operationActive = OPERATIONS.find((o) => o.id === operation) ?? OPERATIONS[0];
  const nbOptionsActives = [
    options.supprimerDoublons,
    operation === "empilement" && options.supprimerDoublons && options.doublonsEntreFichiers,
    operation === "empilement" && options.alignerColonnesSimilaires,
    options.harmoniserDates,
    options.harmoniserFormatsNumeriques,
    options.nettoyerEspaces,
  ].filter(Boolean).length;
  const libelleBouton =
    operation === "empilement"
      ? pret
        ? `Fusionner les ${fichiersBruts.length} fichiers`
        : "Fusionner les fichiers"
      : operation === "multi"
        ? pret
          ? `Comparer les ${fichiersBruts.length} fichiers`
          : "Comparer les fichiers"
        : "Comparer les deux fichiers";

  const champFichier = (
    <input
      type="file"
      multiple
      aria-label="Ajouter des fichiers à comparer ou fusionner (Excel, CSV, TSV, TXT ou JSON)"
      accept={EXTENSIONS_ACCEPTEES}
      disabled={chargement}
      onChange={(e: ChangeEvent<HTMLInputElement>) => {
        void traiterFichiersDeposes(e.target.files);
        e.target.value = "";
      }}
      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
    />
  );

  return (
    <div className="conteneur-page mx-auto space-y-5 sm:space-y-6 pb-16 font-sans">
      {/* EN-TÊTE */}
      <div className="space-y-1 min-w-0">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Fusion et comparaison</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
          Comparez des fichiers pour trouver les écarts et les lignes manquantes, ou réunissez-les en un seul tableau à analyser.
        </p>
      </div>

      {erreur && (
        <div role="alert" className="flex items-start gap-2.5 rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-800 dark:text-rose-200">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{erreur}</span>
        </div>
      )}

      {/* ÉTAPE 1 : IMPORTER */}
      <section aria-labelledby="titre-fichiers" className="space-y-3">
        <TitreEtape
          id="titre-fichiers"
          numero={1}
          titre="Importer les fichiers"
          detail={
            aDesFichiers
              ? `${fichiersBruts.length} fichier${fichiersBruts.length > 1 ? "s" : ""}${pret ? "" : " : ajoutez-en au moins un autre"}`
              : "Au moins deux fichiers"
          }
        />

        {aDesFichiers ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm divide-y divide-slate-100 dark:divide-slate-800">
            <ul className="max-h-60 overflow-y-auto scrollbar-thin">
              {fichiersBruts.map((f, i) => (
                <li key={`${f.nom}-${i}`} className="flex items-center gap-3 px-4 py-2.5">
                  <span
                    aria-hidden="true"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-bold tabular-nums text-slate-600 dark:text-slate-300"
                  >
                    {i + 1}
                  </span>
                  <div className="flex-1 min-w-0">
                    <span className="block truncate text-sm font-semibold text-slate-800 dark:text-slate-200">{f.nom}</span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400">
                      {f.corps.length.toLocaleString("fr-FR")} lignes, {f.entetes.length} colonnes
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => supprimerFichier(i)}
                    className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition shrink-0 cursor-pointer"
                    aria-label={`Retirer ${f.nom}`}
                    title="Retirer ce fichier"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="px-4 py-2.5">
              <div
                {...evenementsDepot}
                className={`relative inline-flex items-center gap-2 rounded-xl border border-dashed px-3.5 py-2 text-xs font-semibold transition focus-within:ring-2 focus-within:ring-blue-500 ${
                  estEnGlissement
                    ? "border-blue-600 bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200"
                    : "border-slate-300 text-slate-700 hover:border-blue-500 hover:text-blue-700 dark:border-slate-700 dark:text-slate-300"
                }`}
              >
                {champFichier}
                {chargement ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <UploadCloud className="w-4 h-4" aria-hidden="true" />}
                {chargement ? "Lecture des fichiers…" : "Ajouter des fichiers"}
              </div>
            </div>
          </div>
        ) : (
          <div
            {...evenementsDepot}
            className={`relative bg-white dark:bg-slate-900 border-2 border-dashed rounded-2xl px-6 py-10 sm:py-14 text-center transition-colors shadow-sm focus-within:ring-2 focus-within:ring-blue-500 ${
              estEnGlissement ? "border-blue-600 bg-blue-50/50 dark:bg-blue-950/20" : "border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-600"
            }`}
          >
            {champFichier}
            <div className="space-y-3 pointer-events-none">
              <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
                {chargement ? <Loader2 className="w-7 h-7 animate-spin" /> : <UploadCloud className="w-7 h-7" />}
              </div>
              <p className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
                {chargement ? "Lecture des fichiers…" : "Déposez vos fichiers ici, ou cliquez pour les choisir"}
              </p>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Excel (.xlsx, .xls, .ods), CSV, TSV, TXT ou JSON. Vous pouvez en choisir plusieurs à la fois.
              </p>
            </div>
          </div>
        )}
      </section>

      {aDesFichiers && (
        <>
          {/* ÉTAPE 2 : CHOISIR L'OPÉRATION */}
          <section aria-labelledby="titre-operation" className="space-y-3">
            <TitreEtape id="titre-operation" numero={2} titre="Choisir l'opération" detail={operationActive.titre} />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {OPERATIONS.map((o) => (
                <ChoixOperation key={o.id} actif={operation === o.id} onChoisir={() => setOperation(o.id)} icone={o.icone} titre={o.titre} detail={o.detail} />
              ))}
            </div>
          </section>

          {/* ÉTAPE 3 : RÉGLER */}
          <section
            aria-labelledby="titre-reglages"
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-sm"
          >
            <TitreEtape
              id="titre-reglages"
              numero={3}
              titre="Régler"
              detail={
                operation === "jointure"
                  ? "Les deux fichiers, la colonne qui identifie chaque ligne et ce que vous voulez obtenir"
                  : operation === "multi"
                    ? "L'ordre des fichiers, la colonne qui identifie chaque ligne et les colonnes à suivre"
                    : "Les colonnes à réunir et le nettoyage"
              }
            />

            {!pret ? (
              <p className="text-sm text-amber-800 dark:text-amber-300 px-3.5 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/60">
                Ajoutez un deuxième fichier à l&apos;étape 1 pour continuer.
              </p>
            ) : (
              <>
                {operation === "jointure" && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <ChoixFichierCle
                        titre="Fichier de référence"
                        idPrefixe="reference"
                        fichiers={fichiersBruts}
                        index={idxTableA}
                        onIndex={(i) => choisirFichier("A", i)}
                        colonnes={colonnesA}
                        cle={cleActiveA}
                        onCle={(c) => {
                          setCleChoisieA(c);
                          perime();
                        }}
                      />
                      <ChoixFichierCle
                        titre="Fichier à comparer"
                        idPrefixe="compare"
                        fichiers={fichiersBruts}
                        index={idxTableB}
                        onIndex={(i) => choisirFichier("B", i)}
                        colonnes={colonnesB}
                        cle={cleActiveB}
                        onCle={(c) => {
                          setCleChoisieB(c);
                          perime();
                        }}
                      />
                    </div>

                    {apercu && (
                      <p
                        role="status"
                        className={`px-3.5 py-2.5 rounded-xl border text-sm ${
                          apercu.partA < 0.2
                            ? "bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/30 dark:border-amber-900/60 dark:text-amber-200"
                            : "bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/30 dark:border-emerald-900/60 dark:text-emerald-200"
                        }`}
                      >
                        <strong className="tabular-nums">{Math.round(apercu.partA * 100)} %</strong> des lignes de la référence se retrouvent dans le second fichier,
                        et <strong className="tabular-nums">{Math.round(apercu.partB * 100)} %</strong> dans l&apos;autre sens.
                        {apercu.partA < 0.2 && " C'est très peu : ces deux colonnes ne contiennent sans doute pas la même information."}
                        {suggestion && suggestion.cleA === cleActiveA && suggestion.cleB === cleActiveB && (
                          <span className="block text-xs opacity-90 mt-0.5">Colonnes proposées automatiquement d&apos;après les valeurs communes aux deux fichiers.</span>
                        )}
                      </p>
                    )}

                    <fieldset className="space-y-2">
                      <legend className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">Que voulez-vous obtenir ?</legend>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {TYPES_JOINTURE.map((t) => (
                          <label
                            key={t.id}
                            className={`p-3 rounded-xl border cursor-pointer flex items-start gap-2.5 transition focus-within:ring-2 focus-within:ring-blue-500 ${
                              typeJointure === t.id ? "border-blue-600 bg-blue-50/60 dark:bg-blue-950/40" : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                            }`}
                          >
                            <input
                              type="radio"
                              name="typeJointure"
                              checked={typeJointure === t.id}
                              onChange={() => {
                                setTypeJointure(t.id);
                                perime();
                              }}
                              className="accent-blue-600 mt-0.5"
                            />
                            <span>
                              <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">{t.titre}</span>
                              <span className="block text-xs text-slate-500 dark:text-slate-400">{t.detail}</span>
                            </span>
                          </label>
                        ))}
                      </div>
                    </fieldset>

                    {typeJointure === "comparaison" && (
                      <ColonnesACocher
                        colonnes={comparables}
                        colonnesExclues={colonnesExclues}
                        onBasculer={(c) => {
                          setColonnesExclues((l) => (l.includes(c) ? l.filter((x) => x !== c) : [...l, c]));
                          perime();
                        }}
                        vide="Aucune colonne n'est rapprochée entre les deux fichiers : seules les lignes présentes ou absentes seront comparées. Indiquez les colonnes qui se correspondent dans « Correspondance des colonnes » ci-dessous."
                        aide="Décochez les colonnes qui n'ont pas à être identiques (une date de facture et une date de paiement, par exemple)."
                      />
                    )}
                  </div>
                )}

                {operation === "multi" && (
                  <ReglagesComparaisonMulti
                    fichiers={fichiersBruts}
                    ordre={ordre}
                    onOrdre={(o) => {
                      setOrdreMulti(o);
                      perime();
                    }}
                    cles={clesMulti}
                    onCle={(iF, cle) => {
                      setClesMultiChoisies((c) => ({ ...c, [fichiersBruts[iF].nom]: cle }));
                      perime();
                    }}
                    colonnes={colonnesMulti}
                    colonnesExclues={colonnesExcluesMulti}
                    onBasculerColonne={(c) => {
                      setColonnesExcluesMulti((l) => (l.includes(c) ? l.filter((x) => x !== c) : [...l, c]));
                      perime();
                    }}
                  />
                )}

                {fichiersBruts[indexRef] && indicesAutres.length > 0 && (
                  <CorrespondanceColonnes
                    reference={fichiersBruts[indexRef]}
                    exclusRef={[cleDuFichier(indexRef)].filter(Boolean) as string[]}
                    autres={indicesAutres.map((i) => ({ index: i, fichier: fichiersBruts[i], exclus: [cleDuFichier(i)].filter(Boolean) as string[] }))}
                    correspondances={correspondances}
                    onChange={(i, colRef, col) => {
                      setCorrespChoisies((c) => ({ ...c, [`${indexRef}>${i}`]: { ...(c[`${indexRef}>${i}`] ?? {}), [colRef]: col } }));
                      perime();
                    }}
                  />
                )}

                {/* Nettoyage : replié, les réglages par défaut conviennent le plus souvent (sans objet pour la comparaison à plusieurs) */}
                {operation !== "multi" && (
                  <details className="group rounded-xl border border-slate-200 dark:border-slate-800">
                    <summary className="flex cursor-pointer list-none items-center gap-2 px-3.5 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-200 [&::-webkit-details-marker]:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 rounded-xl">
                      <span className="flex-1">Nettoyage automatique</span>
                      <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                        {nbOptionsActives} réglage{nbOptionsActives > 1 ? "s" : ""} actif{nbOptionsActives > 1 ? "s" : ""}
                      </span>
                      <ChevronDown className="w-4 h-4 text-slate-500 transition-transform group-open:rotate-180" aria-hidden="true" />
                    </summary>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 px-3.5 pb-3.5 pt-1">
                      <div className="space-y-2">
                        <CaseOption
                          coche={options.supprimerDoublons}
                          onChange={(v) => changerOption("supprimerDoublons", v)}
                          titre="Retirer les doublons"
                          detail="Supprime les lignes strictement identiques à l'intérieur d'un même fichier."
                        />
                        {operation === "empilement" && options.supprimerDoublons && (
                          <div className="pl-6">
                            <CaseOption
                              coche={options.doublonsEntreFichiers}
                              onChange={(v) => changerOption("doublonsEntreFichiers", v)}
                              titre="Aussi entre fichiers différents"
                              detail="Seulement si une même ligne a pu être exportée deux fois. Pour des agences ou des mois différents, laissez décoché : leurs chiffres peuvent être identiques."
                            />
                          </div>
                        )}
                      </div>
                      {operation === "empilement" && (
                        <CaseOption
                          coche={options.alignerColonnesSimilaires}
                          onChange={(v) => changerOption("alignerColonnesSimilaires", v)}
                          titre="Réunir les colonnes au nom proche"
                          detail="« Montant TTC » et « montant_ttc » vont dans la même colonne."
                        />
                      )}
                      <CaseOption
                        coche={options.harmoniserDates}
                        onChange={(v) => changerOption("harmoniserDates", v)}
                        titre="Écrire les dates de la même façon"
                        detail="Format AAAA-MM-JJ, sans toucher aux montants."
                      />
                      <CaseOption
                        coche={options.harmoniserFormatsNumeriques}
                        onChange={(v) => changerOption("harmoniserFormatsNumeriques", v)}
                        titre="Corriger les nombres écrits en texte"
                        detail="Retire les symboles (€, FCFA), les espaces et corrige les virgules."
                      />
                      <CaseOption
                        coche={options.nettoyerEspaces}
                        onChange={(v) => changerOption("nettoyerEspaces", v)}
                        titre="Supprimer les espaces en trop"
                        detail="Au début, à la fin et les doubles espaces."
                      />
                    </div>
                  </details>
                )}
              </>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-2">
              <button
                type="button"
                onClick={executerOperation}
                disabled={!pret || chargement}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-sm rounded-xl shadow-sm transition cursor-pointer"
              >
                {operation === "empilement" ? <Layers className="w-4 h-4" aria-hidden="true" /> : <GitCompare className="w-4 h-4" aria-hidden="true" />}
                {libelleBouton}
              </button>
            </div>
          </section>
        </>
      )}

      {/* ÉTAPE 4 : RÉSULTAT (deux fichiers ou fusion) */}
      {resultat && (
        <SectionResultat
          detail={`${resultat.corps.length.toLocaleString("fr-FR")} ligne${resultat.corps.length > 1 ? "s" : ""} et ${resultat.entetes.length} colonnes`}
          chiffres={
            <>
              <Chiffre
                libelle="Lignes obtenues"
                valeur={resultat.rapport.lignesFinales.toLocaleString("fr-FR")}
                detail={`sur ${resultat.rapport.lignesInitialesTotal.toLocaleString("fr-FR")} au départ`}
              />
              {resultat.rapport.mode === "jointure" ? (
                resultat.rapport.typeJointure === "comparaison" ? (
                  <>
                    <Chiffre libelle="Identiques" valeur={(resultat.rapport.nbIdentiques ?? 0).toLocaleString("fr-FR")} detail="mêmes valeurs des deux côtés" ton="vert" />
                    <Chiffre libelle="Différentes" valeur={(resultat.rapport.nbDifferentes ?? 0).toLocaleString("fr-FR")} detail="au moins une valeur diffère" ton="rouge" />
                    <Chiffre
                      libelle="Absentes d'un côté"
                      valeur={((resultat.rapport.nbOrphelinsA ?? 0) + (resultat.rapport.nbOrphelinsB ?? 0)).toLocaleString("fr-FR")}
                      detail={`${(resultat.rapport.nbOrphelinsA ?? 0).toLocaleString("fr-FR")} seulement dans la référence, ${(resultat.rapport.nbOrphelinsB ?? 0).toLocaleString("fr-FR")} seulement dans le second`}
                      ton="orange"
                    />
                  </>
                ) : (
                  <>
                    <Chiffre libelle="Retrouvées des deux côtés" valeur={(resultat.rapport.nbCorrespondances ?? 0).toLocaleString("fr-FR")} detail="lignes de la référence" ton="vert" />
                    <Chiffre libelle="Seulement dans la référence" valeur={(resultat.rapport.nbOrphelinsA ?? 0).toLocaleString("fr-FR")} detail={tableA?.nom} ton="orange" />
                    <Chiffre libelle="Seulement dans le second" valeur={(resultat.rapport.nbOrphelinsB ?? 0).toLocaleString("fr-FR")} detail={tableB?.nom} ton="orange" />
                  </>
                )
              ) : (
                <>
                  <Chiffre libelle="Doublons retirés" valeur={resultat.rapport.doublonsSupprimes.toLocaleString("fr-FR")} detail="lignes identiques" />
                  <Chiffre
                    libelle="Valeurs corrigées"
                    valeur={(resultat.rapport.nombresHarmonises + resultat.rapport.datesHarmonisees).toLocaleString("fr-FR")}
                    detail="nombres et dates"
                  />
                  <Chiffre
                    libelle="Colonnes"
                    valeur={String(resultat.entetes.length)}
                    detail={`${resultat.rapport.colonnesFusionnees.length} réunie${resultat.rapport.colonnesFusionnees.length > 1 ? "s" : ""} malgré un nom différent`}
                  />
                </>
              )}
            </>
          }
          interpretation={(() => {
            const i = interpreterFusion(resultat.rapport, tableA?.nom ?? "A", tableB?.nom ?? "B");
            return (
              <BlocInterpretation
                guide={i.guide}
                titreGuide={resultat.rapport.mode === "jointure" ? "Comment fonctionne la comparaison ?" : "Comment fonctionne la fusion ?"}
                constats={i.complements}
                resume={i.resume}
                pistes={i.pistes}
              />
            );
          })()}
          entetes={resultat.entetes}
          corps={resultat.corps}
          colonneStatut={resultat.rapport.typeJointure === "comparaison" ? 0 : -1}
          titreApercu={resultat.rapport.typeJointure === "comparaison" ? "les écarts en premier" : undefined}
          vide="Aucune ligne ne correspond. Vérifiez les colonnes qui identifient chaque ligne, à l'étape 3."
          aide="Le fichier obtenu s'utilise comme n'importe quel fichier importé : analyse, graphiques, carte, prévisions, exports et projets."
          actions={
            <>
              <BoutonSecondaire onClick={() => telechargerTableau(resultat.entetes, resultat.corps, resultat.rapport.mode === "jointure" ? "Comparaison" : "Fusion")}>
                <Download className="w-4 h-4" aria-hidden="true" />
                Télécharger en Excel
              </BoutonSecondaire>
              {resultat.rapport.mode === "jointure" && tableAEff && tableBEff && (
                <BoutonSecondaire onClick={() => lancerAnalyseComparee([tableAEff, tableBEff])} disabled={ouvertureEnCours}>
                  <Scale className="w-4 h-4" aria-hidden="true" />
                  Analyse comparée des 2 fichiers
                </BoutonSecondaire>
              )}
              <BoutonSecondaire onClick={() => void ouvrir(nomResultat(), resultat.entetes, resultat.corps, "/")} disabled={ouvertureEnCours || resultat.corps.length === 0}>
                <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                Choisir les colonnes d&apos;abord
              </BoutonSecondaire>
              <BoutonPrincipal
                onClick={() => void ouvrir(nomResultat(), resultat.entetes, resultat.corps, "/analyse")}
                disabled={ouvertureEnCours || resultat.corps.length === 0}
                enCours={ouvertureEnCours}
              >
                Analyser ce résultat
              </BoutonPrincipal>
            </>
          }
        />
      )}

      {/* ÉTAPE 4 : RÉSULTAT (plusieurs fichiers) */}
      {resultatMulti &&
        (() => {
          const b = resultatMulti.bilan;
          const i = interpreterMultiComparaison(b);
          return (
            <SectionResultat
              detail={`${b.nbCles.toLocaleString("fr-FR")} ligne${b.nbCles > 1 ? "s" : ""} suivie${b.nbCles > 1 ? "s" : ""} dans ${b.fichiers.length} fichiers`}
              chiffres={
                <>
                  <Chiffre libelle="Lignes retrouvées" valeur={b.nbCles.toLocaleString("fr-FR")} detail={`dans ${b.fichiers.length} fichiers`} />
                  <Chiffre libelle="Présentes partout" valeur={b.partout.toLocaleString("fr-FR")} detail="dans tous les fichiers" ton="vert" />
                  <Chiffre libelle="Apparues" valeur={b.apparues.toLocaleString("fr-FR")} detail={`absentes de ${b.fichiers[0]}`} ton="bleu" />
                  <Chiffre libelle="Disparues" valeur={b.disparues.toLocaleString("fr-FR")} detail={`absentes de ${b.fichiers[b.fichiers.length - 1]}`} ton="rouge" />
                </>
              }
              interpretation={
                <BlocInterpretation guide={i.guide} titreGuide="Comment lire cette comparaison ?" constats={i.complements} resume={i.resume} pistes={i.pistes} />
              }
              entetes={resultatMulti.entetes}
              corps={resultatMulti.corps}
              colonneStatut={1}
              titreApercu="les changements et absences en premier"
              vide="Aucune ligne à comparer."
              aide="« Analyser ce tableau » étudie la liste ci-dessus. « Analyse comparée des fichiers » compare les fichiers entre eux : totaux, graphiques, carte et prévisions par fichier."
              actions={
                <>
                  <BoutonSecondaire onClick={() => telechargerTableau(resultatMulti.entetes, resultatMulti.corps, "Comparaison_plusieurs_fichiers")}>
                    <Download className="w-4 h-4" aria-hidden="true" />
                    Télécharger en Excel
                  </BoutonSecondaire>
                  <BoutonSecondaire
                    onClick={() => void ouvrir(`Comparaison de ${b.fichiers.length} fichiers (${b.fichiers.join(", ")})`, resultatMulti.entetes, resultatMulti.corps, "/analyse")}
                    disabled={ouvertureEnCours}
                  >
                    <BarChart2 className="w-4 h-4" aria-hidden="true" />
                    Analyser ce tableau
                  </BoutonSecondaire>
                  <BoutonPrincipal onClick={() => lancerAnalyseComparee(fichiersOrdonnesEff)} disabled={ouvertureEnCours} enCours={ouvertureEnCours}>
                    Analyse comparée des fichiers
                  </BoutonPrincipal>
                </>
              }
            />
          );
        })()}
    </div>
  );
}

// ---------------------------------------------------------------- Composants de la page

function ChoixOperation({ actif, onChoisir, icone, titre, detail }: { actif: boolean; onChoisir: () => void; icone: ReactNode; titre: string; detail: string }) {
  return (
    <button
      type="button"
      aria-pressed={actif}
      onClick={onChoisir}
      className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition cursor-pointer shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
        actif ? "border-blue-600 bg-blue-50/70 dark:bg-blue-950/40" : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
      }`}
    >
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${actif ? "bg-blue-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}>
        {icone}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-bold text-slate-900 dark:text-white">{titre}</span>
        {/* Sur téléphone, seule la description du choix actif est affichée */}
        <span className={`${actif ? "block" : "hidden md:block"} text-xs text-slate-600 dark:text-slate-400`}>{detail}</span>
      </span>
    </button>
  );
}

function ChoixFichierCle({
  titre,
  idPrefixe,
  fichiers,
  index,
  onIndex,
  colonnes,
  cle,
  onCle,
}: {
  titre: string;
  idPrefixe: string;
  fichiers: FichierEntree[];
  index: number;
  onIndex: (i: number) => void;
  colonnes: string[];
  cle: string;
  onCle: (c: string) => void;
}) {
  const classeChamp =
    "w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-sm text-slate-800 dark:text-slate-100 truncate";
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
      <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">{titre}</p>
      <div className="space-y-1">
        <label htmlFor={`${idPrefixe}-fichier`} className="block text-xs text-slate-600 dark:text-slate-400">
          Fichier
        </label>
        <select id={`${idPrefixe}-fichier`} value={index} onChange={(e) => onIndex(Number(e.target.value))} className={classeChamp}>
          {fichiers.map((f, i) => (
            <option key={i} value={i}>
              {i + 1}. {f.nom}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor={`${idPrefixe}-cle`} className="block text-xs text-slate-600 dark:text-slate-400">
          Colonne qui identifie chaque ligne (code, matricule, numéro…)
        </label>
        <select id={`${idPrefixe}-cle`} value={cle} onChange={(e) => onCle(e.target.value)} className={classeChamp}>
          {colonnes.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function CaseOption({ coche, onChange, titre, detail }: { coche: boolean; onChange: (v: boolean) => void; titre: string; detail: string }) {
  return (
    <label className="flex items-start gap-2.5 cursor-pointer">
      <input type="checkbox" checked={coche} onChange={(e) => onChange(e.target.checked)} className="accent-blue-600 h-4 w-4 mt-0.5 rounded shrink-0" />
      <span>
        <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">{titre}</span>
        <span className="block text-xs text-slate-500 dark:text-slate-400">{detail}</span>
      </span>
    </label>
  );
}

const TONS = {
  neutre: "text-slate-900 dark:text-white",
  vert: "text-emerald-700 dark:text-emerald-400",
  rouge: "text-rose-700 dark:text-rose-400",
  orange: "text-amber-700 dark:text-amber-400",
  bleu: "text-blue-700 dark:text-blue-400",
};

function Chiffre({ libelle, valeur, detail, ton = "neutre" }: { libelle: string; valeur: string; detail?: string; ton?: keyof typeof TONS }) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 p-3 min-w-0">
      <dt className="text-xs text-slate-600 dark:text-slate-400">{libelle}</dt>
      <dd className={`text-xl font-bold tabular-nums mt-0.5 ${TONS[ton]}`}>{valeur}</dd>
      {detail && (
        <dd className="text-[11px] text-slate-500 dark:text-slate-400 truncate" title={detail}>
          {detail}
        </dd>
      )}
    </div>
  );
}

function SectionResultat({
  detail,
  chiffres,
  interpretation,
  entetes,
  corps,
  colonneStatut,
  titreApercu,
  vide,
  aide,
  actions,
}: {
  detail: string;
  chiffres: ReactNode;
  interpretation: ReactNode;
  entetes: string[];
  corps: Cellule[][];
  /** Colonne dont la valeur (Identique, Différent, Apparue…) est colorée ; -1 pour aucune. */
  colonneStatut: number;
  titreApercu?: string;
  vide: string;
  aide: string;
  actions: ReactNode;
}) {
  return (
    <section aria-labelledby="titre-resultat" className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-sm">
      <TitreEtape id="titre-resultat" numero={4} titre="Résultat" detail={detail} />

      <dl className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">{chiffres}</dl>

      <div className="space-y-1.5">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Ce qu&apos;il faut retenir</h3>
        {interpretation}
      </div>

      {corps.length === 0 ? (
        <p className="text-sm text-slate-600 dark:text-slate-400 px-3 py-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 text-center">{vide}</p>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <p className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800">
            Aperçu des {Math.min(10, corps.length)} premières lignes{titreApercu ? ` (${titreApercu})` : ""}
          </p>
          <div className="overflow-x-auto max-h-72 scrollbar-thin" tabIndex={0} role="region" aria-label="Aperçu du résultat">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-300">
                  {entetes.map((h, i) => (
                    <th key={i} scope="col" className="px-3 py-2 whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                {corps.slice(0, 10).map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`px-3 py-2 whitespace-nowrap ${
                          cIdx === colonneStatut ? (STYLE_STATUT[String(cell)] ?? "font-semibold text-amber-700 dark:text-amber-400") : "text-slate-700 dark:text-slate-300"
                        }`}
                      >
                        {cell === null || cell === undefined || cell === "" ? "—" : String(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="text-xs text-slate-500 dark:text-slate-400">{aide}</p>
      <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-end gap-2">{actions}</div>
    </section>
  );
}

function BoutonSecondaire({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold text-sm rounded-xl border border-slate-300 dark:border-slate-700 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
    >
      {children}
    </button>
  );
}

function BoutonPrincipal({ onClick, disabled, enCours, children }: { onClick: () => void; disabled?: boolean; enCours?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-busy={enCours}
      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm rounded-xl shadow-sm transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
    >
      {enCours ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <BarChart2 className="w-4 h-4" aria-hidden="true" />}
      {enCours ? "Analyse en cours…" : children}
      {!enCours && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
    </button>
  );
}
