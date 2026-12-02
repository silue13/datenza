"use client";

// Fusion et comparaison : réunir plusieurs fichiers en un seul (fusion), ou rapprocher deux fichiers par une
// colonne commune pour retrouver les lignes communes et les écarts (comparaison). Parcours en étapes numérotées,
// comme les pages Accueil et Analyse.
import { useState, useCallback, useMemo, type ChangeEvent, type DragEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";
import { lireFichier, EXTENSIONS_ACCEPTEES } from "../../lib/import/importer";
import type { BlocRapport } from "../../lib/analyse/rapport";
import {
  UploadCloud,
  Loader2,
  Trash2,
  BarChart2,
  Download,
  ArrowRight,
  Layers,
  GitCompare,
  AlertCircle,
  ChevronDown,
  Sparkles,
} from "lucide-react";
import { useData } from "../context/DataContext";
import {
  fusionnerEtNettoyer,
  type FichierEntree,
  type OptionsNettoyage,
  type ResultatFusionNettoyage,
  type ModeAssemblage,
  type TypeJointure,
} from "../../lib/analyse/fusion";
import type { analyserColonnes } from "../../lib/analyse/analyse";
import { enArrierePlan } from "../../lib/travail/arrierePlan";
import TitreEtape from "../components/TitreEtape";

/** Ce que l'on veut voir quand on compare deux fichiers (libellés en mots simples). */
const TYPES_COMPARAISON: { id: TypeJointure; titre: string; detail: string; court: string }[] = [
  {
    id: "inter",
    titre: "Les lignes présentes dans les deux fichiers",
    detail: "Seules les lignes dont la clé se retrouve dans les deux fichiers sont gardées.",
    court: "lignes communes",
  },
  {
    id: "anti_gauche",
    titre: "Les lignes seulement dans le fichier de référence",
    detail: "Ce qui manque dans le second fichier (impayés, absents, oublis…).",
    court: "lignes propres au fichier de référence",
  },
  {
    id: "anti_droite",
    titre: "Les lignes seulement dans le fichier à comparer",
    detail: "Ce qui est nouveau dans le second fichier (nouveaux arrivants, ajouts…).",
    court: "lignes propres au fichier comparé",
  },
  {
    id: "gauche_externe",
    titre: "Tout le fichier de référence, complété par le second",
    detail: "Toutes les lignes du fichier de référence, avec les colonnes du second quand la clé correspond.",
    court: "fichier de référence complété",
  },
];

type Options = {
  supprimerDoublons: boolean;
  harmoniserFormatsNumeriques: boolean;
  harmoniserDates: boolean;
  nettoyerEspaces: boolean;
  remplirValeursVides: boolean;
  valeurRemplacementVide: string;
  alignerColonnesSimilaires: boolean;
};

export default function FusionComparaisonPage() {
  const router = useRouter();
  const { chargerDonnees, enregistrerMaintenant } = useData();

  const [fichiersBruts, setFichiersBruts] = useState<FichierEntree[]>([]);
  const [chargement, setChargement] = useState(false);
  const [erreurImport, setErreurImport] = useState("");
  const [estEnGlissement, setEstEnGlissement] = useState(false);
  const [resultat, setResultat] = useState<ResultatFusionNettoyage | null>(null);

  // Opération choisie
  const [modeAssemblage, setModeAssemblage] = useState<ModeAssemblage>("empilement");
  const [idxTableA, setIdxTableA] = useState<number>(0);
  const [idxTableB, setIdxTableB] = useState<number>(1);
  const [cleChoisieA, setCleChoisieA] = useState<string>("");
  const [cleChoisieB, setCleChoisieB] = useState<string>("");
  const [typeJointure, setTypeJointure] = useState<TypeJointure>("inter");

  // Options de nettoyage
  const [options, setOptions] = useState<Options>({
    supprimerDoublons: true,
    harmoniserFormatsNumeriques: true,
    harmoniserDates: true,
    nettoyerEspaces: true,
    remplirValeursVides: false,
    valeurRemplacementVide: "N/A",
    alignerColonnesSimilaires: true,
  });

  // Tout changement de réglage rend le résultat affiché périmé
  const changerMode = (m: ModeAssemblage) => {
    setModeAssemblage(m);
    setResultat(null);
  };
  const changerOption = (cle: keyof Options, valeur: boolean) => {
    setOptions((o) => ({ ...o, [cle]: valeur }));
    setResultat(null);
  };

  // Déduction automatique des clés par défaut
  const tableA = fichiersBruts[idxTableA] || fichiersBruts[0];
  const tableB = fichiersBruts[idxTableB] || fichiersBruts[1];

  const colonnesA = useMemo(() => tableA?.entetes || [], [tableA]);
  const colonnesB = useMemo(() => tableB?.entetes || [], [tableB]);

  const cleActiveA = useMemo(() => {
    if (colonnesA.includes(cleChoisieA)) return cleChoisieA;
    // Une colonne présente dans les deux fichiers est la meilleure candidate
    const communes = colonnesA.filter((h) => colonnesB.some((b) => b.toLowerCase() === h.toLowerCase()));
    const prioCommune = communes.find((h) => /(id|code|ref|matricule|numero)/i.test(h)) || communes[0];
    if (prioCommune) return prioCommune;
    const prio = colonnesA.find((h) => /(id|code|ref|matricule|numero)/i.test(h));
    return prio || colonnesA[0] || "";
  }, [colonnesA, colonnesB, cleChoisieA]);

  const cleActiveB = useMemo(() => {
    if (colonnesB.includes(cleChoisieB)) return cleChoisieB;
    const prioCommune = colonnesB.find((h) => h.toLowerCase() === cleActiveA.toLowerCase());
    if (prioCommune) return prioCommune;
    const prio = colonnesB.find((h) => /(id|code|ref|matricule|numero)/i.test(h));
    return prio || colonnesB[0] || "";
  }, [colonnesB, cleChoisieB, cleActiveA]);

  const colonnesCommunes = useMemo(
    () => (tableA && tableB ? tableA.entetes.filter((h) => tableB.entetes.some((b) => b.toLowerCase() === h.toLowerCase())) : []),
    [tableA, tableB]
  );

  // Extraction universelle Excel et CSV
  const traiterFichiersDeposes = useCallback(async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    // Copie : la liste du champ est vidée dès qu'on le réinitialise, avant la fin des lectures
    const liste = Array.from(files);
    setChargement(true);
    setErreurImport("");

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
      setErreurImport(
        echecs.length === 1
          ? `Le fichier « ${echecs[0]} » n'a pas pu être lu. Vérifiez qu'il s'agit bien d'un fichier Excel, CSV, TSV, TXT ou JSON.`
          : `${echecs.length} fichiers n'ont pas pu être lus : ${echecs.join(", ")}.`
      );
    }
    setFichiersBruts((prev) => [...prev, ...nouveaux]);
    setResultat(null);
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

  const executerOperation = () => {
    if (fichiersBruts.length < 2) return;

    const optionsCompletes: OptionsNettoyage = {
      mode: modeAssemblage,
      jointure:
        modeAssemblage === "jointure"
          ? {
              indexFichierA: idxTableA,
              indexFichierB: idxTableB,
              cleFichierA: cleActiveA,
              cleFichierB: cleActiveB,
              typeJointure,
            }
          : undefined,
      ...options,
    };

    setResultat(fusionnerEtNettoyer(fichiersBruts, optionsCompletes));
  };

  const telechargerExcelConsolide = () => {
    if (!resultat) return;
    const feuille = XLSX.utils.aoa_to_sheet([resultat.entetes, ...resultat.corps]);
    const classeur = XLSX.utils.book_new();
    const nomFeuille = modeAssemblage === "jointure" ? "Comparaison" : "Fusion";
    XLSX.utils.book_append_sheet(classeur, feuille, nomFeuille);
    XLSX.writeFile(classeur, `datenza_${nomFeuille.toLowerCase()}.xlsx`);
  };

  // Bascule vers l'analyse unifiée
  const [analyseEnCours, setAnalyseEnCours] = useState(false);
  const libelleComparaison = TYPES_COMPARAISON.find((t) => t.id === typeJointure)?.court ?? "";

  const basculerVersAnalyse = async () => {
    if (!resultat || analyseEnCours) return;

    // Analyse en arrière-plan (Web Worker) : l'écran reste fluide sur les gros fichiers
    setAnalyseEnCours(true);
    let analyseStat: ReturnType<typeof analyserColonnes>;
    try {
      analyseStat = await enArrierePlan({ type: "analyser", entetes: resultat.entetes, corps: resultat.corps, choisies: resultat.entetes });
    } finally {
      setAnalyseEnCours(false);
    }
    const rapportDynamique: BlocRapport[] = [];

    if (resultat.rapport.mode === "jointure") {
      rapportDynamique.push({
        type: "intro",
        texte: `Comparaison de « ${tableA.nom} » et « ${tableB.nom} » (${libelleComparaison}) : ${resultat.corps.length.toLocaleString("fr-FR")} lignes retenues, rapprochées sur les colonnes « ${cleActiveA} » et « ${cleActiveB} ».`,
      });

      if (typeJointure === "inter" && resultat.rapport.nbCorrespondances !== undefined) {
        rapportDynamique.push({
          type: "qualite",
          texte: `Bilan : ${resultat.rapport.nbCorrespondances} ligne(s) retrouvée(s) dans les deux fichiers, ${resultat.rapport.nbOrphelinsA} seulement dans le fichier de référence et ${resultat.rapport.nbOrphelinsB} seulement dans le fichier comparé.`,
        });
      }
    } else {
      rapportDynamique.push({
        type: "intro",
        texte: `Fusion terminée : ${resultat.rapport.nbFichiers} fichiers réunis, soit ${resultat.corps.length.toLocaleString("fr-FR")} lignes exploitables.`,
      });
    }

    // Statistiques de forme variable selon le type de colonne : seuls les champs lus ici sont décrits
    type StatsLues = {
      max?: number | null;
      moyenne?: number | null;
      topValeurs?: { valeur: string; pourcentage: number; effectif: number }[];
      distincts?: number;
      unicite?: number;
    };
    Object.entries(analyseStat.statistiques).forEach(([nomCol, info]) => {
      const s = info.stats as StatsLues;
      if (info.type === "numerique" && s) {
        const valMax = s.max != null ? s.max.toLocaleString("fr-FR") : "—";
        const valMoy = s.moyenne != null ? s.moyenne.toLocaleString("fr-FR") : "—";
        rapportDynamique.push({
          type: "numerique",
          texte: `« ${nomCol} » : moyenne de ${valMoy}, valeur la plus haute ${valMax}.`,
        });
      }

      if (info.type === "categorielle" && s && s.topValeurs && s.topValeurs.length > 0) {
        const top = s.topValeurs[0];
        rapportDynamique.push({
          type: "categorie",
          texte: `« ${nomCol} » : « ${top.valeur} » est la valeur la plus fréquente, ${top.pourcentage} % des lignes (${top.effectif.toLocaleString("fr-FR")}).`,
        });
      }

      if (info.type === "identifiant" && s) {
        rapportDynamique.push({
          type: "qualite",
          texte: `« ${nomCol} » : ${(s.distincts ?? 0).toLocaleString("fr-FR")} valeur(s) distincte(s) (unicité de ${s.unicite} %).`,
        });
      }
    });

    chargerDonnees(
      modeAssemblage === "jointure"
        ? `Comparaison (${tableA.nom} ↔ ${tableB.nom})`
        : `Fusion (${resultat.rapport.nbFichiers} fichiers)`,
      resultat.entetes,
      resultat.corps,
      analyseStat,
      rapportDynamique
    );

    // Hors ligne, Next.js recharge la page entière : les données doivent être enregistrées avant
    if (!navigator.onLine) await enregistrerMaintenant();
    router.push("/analyse");
  };

  const supprimerFichier = (index: number) => {
    setFichiersBruts((prev) => prev.filter((_, i) => i !== index));
    // Les fichiers choisis pour la comparaison reviennent aux deux premiers
    setIdxTableA(0);
    setIdxTableB(1);
    setCleChoisieA("");
    setCleChoisieB("");
    setResultat(null);
  };

  const choisirFichier = (cote: "A" | "B", index: number) => {
    if (cote === "A") {
      // Choisir comme référence le fichier déjà comparé : les deux sont échangés
      if (index === idxTableB) setIdxTableB(idxTableA);
      setIdxTableA(index);
    } else {
      if (index === idxTableA) setIdxTableA(idxTableB);
      setIdxTableB(index);
    }
    setCleChoisieA("");
    setCleChoisieB("");
    setResultat(null);
  };

  const aDesFichiers = fichiersBruts.length > 0;
  const pret = fichiersBruts.length >= 2;
  const nbOptionsActives = [
    options.supprimerDoublons,
    modeAssemblage === "empilement" && options.alignerColonnesSimilaires,
    options.harmoniserDates,
    options.harmoniserFormatsNumeriques,
    options.nettoyerEspaces,
  ].filter(Boolean).length;

  const champFichier = (
    <input
      type="file"
      multiple
      aria-label="Ajouter des fichiers à fusionner ou comparer (Excel, CSV, TSV, TXT ou JSON)"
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
    <div className="max-w-6xl mx-auto space-y-5 sm:space-y-6 pb-16 font-sans">
      {/* EN-TÊTE */}
      <div className="space-y-1 min-w-0">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Fusion et comparaison</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
          Réunissez plusieurs fichiers en un seul, ou comparez deux fichiers pour retrouver les lignes communes et les écarts.
        </p>
      </div>

      {erreurImport && (
        <div role="alert" className="flex items-start gap-2.5 rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-800 dark:text-rose-200">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{erreurImport}</span>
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
                  <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-bold tabular-nums text-slate-600 dark:text-slate-300">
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

      {/* ÉTAPE 2 : CHOISIR L'OPÉRATION */}
      {aDesFichiers && (
        <section aria-labelledby="titre-operation" className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-sm">
          <TitreEtape
            id="titre-operation"
            numero={2}
            titre="Choisir l'opération"
            detail={modeAssemblage === "empilement" ? "Fusionner : les lignes de tous les fichiers sont mises bout à bout" : "Comparer : deux fichiers rapprochés par une colonne commune"}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <ChoixOperation
              actif={modeAssemblage === "empilement"}
              onChoisir={() => changerMode("empilement")}
              icone={<Layers className="w-5 h-5" aria-hidden="true" />}
              titre="Fusionner"
              detail="Réunir tous les fichiers en un seul, par exemple les ventes de plusieurs mois ou de plusieurs agences."
            />
            <ChoixOperation
              actif={modeAssemblage === "jointure"}
              onChoisir={() => changerMode("jointure")}
              icone={<GitCompare className="w-5 h-5" aria-hidden="true" />}
              titre="Comparer"
              detail="Rapprocher deux fichiers par une colonne commune (code, matricule…) pour voir ce qui correspond et ce qui manque."
            />
          </div>

          {modeAssemblage === "jointure" &&
            (!pret ? (
              <p className="text-xs text-amber-800 dark:text-amber-300 px-3 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/60">
                Ajoutez un deuxième fichier pour pouvoir comparer.
              </p>
            ) : (
              <div className="space-y-4 pt-1">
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
                      setResultat(null);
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
                      setResultat(null);
                    }}
                  />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {colonnesCommunes.length > 0
                    ? `Colonnes présentes dans les deux fichiers : ${colonnesCommunes.slice(0, 6).join(", ")}${colonnesCommunes.length > 6 ? `… (${colonnesCommunes.length} en tout)` : ""}.`
                    : "Ces deux fichiers n'ont aucune colonne de même nom : choisissez à la main les colonnes qui se correspondent."}
                </p>

                <fieldset className="space-y-2">
                  <legend className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">Que voulez-vous voir ?</legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {TYPES_COMPARAISON.map((t) => (
                      <label
                        key={t.id}
                        className={`p-3 rounded-xl border cursor-pointer flex items-start gap-2.5 transition focus-within:ring-2 focus-within:ring-blue-500 ${
                          typeJointure === t.id
                            ? "border-blue-600 bg-blue-50/60 dark:bg-blue-950/40"
                            : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                        }`}
                      >
                        <input
                          type="radio"
                          name="typeComparaison"
                          checked={typeJointure === t.id}
                          onChange={() => {
                            setTypeJointure(t.id);
                            setResultat(null);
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
              </div>
            ))}

          {/* Nettoyage : replié, les réglages par défaut conviennent le plus souvent */}
          <details className="group rounded-xl border border-slate-200 dark:border-slate-800">
            <summary className="flex cursor-pointer list-none items-center gap-2 px-3.5 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-200 [&::-webkit-details-marker]:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 rounded-xl">
              <span className="flex-1">Nettoyage automatique</span>
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                {nbOptionsActives} réglage{nbOptionsActives > 1 ? "s" : ""} actif{nbOptionsActives > 1 ? "s" : ""}
              </span>
              <ChevronDown className="w-4 h-4 text-slate-500 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 px-3.5 pb-3.5 pt-1">
              <CaseOption
                coche={options.supprimerDoublons}
                onChange={(v) => changerOption("supprimerDoublons", v)}
                titre="Retirer les doublons"
                detail="Supprime les lignes strictement identiques."
              />
              {modeAssemblage === "empilement" && (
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

          <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-2">
            {!pret && <span className="text-xs text-slate-500 dark:text-slate-400 sm:mr-auto">Il faut au moins deux fichiers.</span>}
            <button
              type="button"
              onClick={executerOperation}
              disabled={!pret || chargement}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-sm rounded-xl shadow-sm transition cursor-pointer"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              {modeAssemblage === "jointure" ? "Comparer les deux fichiers" : pret ? `Fusionner les ${fichiersBruts.length} fichiers` : "Fusionner les fichiers"}
            </button>
          </div>
        </section>
      )}

      {/* ÉTAPE 3 : RÉSULTAT */}
      {resultat && (
        <section aria-labelledby="titre-resultat" className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-sm">
          <TitreEtape
            id="titre-resultat"
            numero={3}
            titre="Résultat"
            detail={`${resultat.corps.length.toLocaleString("fr-FR")} ligne${resultat.corps.length > 1 ? "s" : ""} et ${resultat.entetes.length} colonnes`}
          />

          <dl className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <Chiffre
              libelle="Lignes obtenues"
              valeur={resultat.rapport.lignesFinales.toLocaleString("fr-FR")}
              detail={`sur ${resultat.rapport.lignesInitialesTotal.toLocaleString("fr-FR")} au départ`}
            />
            {resultat.rapport.mode === "jointure" ? (
              <>
                <Chiffre
                  libelle="Dans les deux fichiers"
                  valeur={(resultat.rapport.nbCorrespondances || 0).toLocaleString("fr-FR")}
                  detail="clés retrouvées des deux côtés"
                />
                <Chiffre
                  libelle="Seulement dans la référence"
                  valeur={(resultat.rapport.nbOrphelinsA || 0).toLocaleString("fr-FR")}
                  detail={tableA?.nom}
                />
                <Chiffre
                  libelle="Seulement dans le fichier comparé"
                  valeur={(resultat.rapport.nbOrphelinsB || 0).toLocaleString("fr-FR")}
                  detail={tableB?.nom}
                />
              </>
            ) : (
              <>
                <Chiffre
                  libelle="Doublons retirés"
                  valeur={resultat.rapport.doublonsSupprimes.toLocaleString("fr-FR")}
                  detail="lignes identiques"
                />
                <Chiffre
                  libelle="Valeurs corrigées"
                  valeur={(resultat.rapport.nombresHarmonises + resultat.rapport.datesHarmonisees).toLocaleString("fr-FR")}
                  detail="nombres et dates"
                />
                <Chiffre
                  libelle="Colonnes"
                  valeur={String(resultat.entetes.length)}
                  detail={`${resultat.rapport.colonnesFusionnees.length} réunie${resultat.rapport.colonnesFusionnees.length > 1 ? "s" : ""} par nom proche`}
                />
              </>
            )}
          </dl>

          {resultat.corps.length === 0 ? (
            <p className="text-sm text-slate-600 dark:text-slate-400 px-3 py-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 text-center">
              Aucune ligne ne correspond. Vérifiez les colonnes choisies pour rapprocher les deux fichiers.
            </p>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <p className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800">
                Aperçu des {Math.min(10, resultat.corps.length)} premières lignes
              </p>
              <div className="overflow-x-auto max-h-72 scrollbar-thin" tabIndex={0} role="region" aria-label="Aperçu du résultat">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-300">
                      {resultat.entetes.map((h, i) => (
                        <th key={i} scope="col" className="px-3 py-2 whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                    {resultat.corps.slice(0, 10).map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-3 py-2 whitespace-nowrap text-slate-700 dark:text-slate-300">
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

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2">
            <button
              type="button"
              onClick={telechargerExcelConsolide}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold text-sm rounded-xl border border-slate-300 dark:border-slate-700 transition cursor-pointer"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              Télécharger en Excel
            </button>
            <button
              type="button"
              onClick={basculerVersAnalyse}
              disabled={analyseEnCours || resultat.corps.length === 0}
              aria-busy={analyseEnCours}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm rounded-xl shadow-sm transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {analyseEnCours ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <BarChart2 className="w-4 h-4" aria-hidden="true" />}
              {analyseEnCours ? "Analyse en cours…" : "Analyser ce résultat"}
              {!analyseEnCours && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

function ChoixOperation({
  actif,
  onChoisir,
  icone,
  titre,
  detail,
}: {
  actif: boolean;
  onChoisir: () => void;
  icone: ReactNode;
  titre: string;
  detail: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={actif}
      onClick={onChoisir}
      className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
        actif ? "border-blue-600 bg-blue-50/60 dark:bg-blue-950/40" : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
      }`}
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
          actif ? "bg-blue-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
        }`}
      >
        {icone}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-bold text-slate-900 dark:text-white">{titre}</span>
        <span className="block text-xs text-slate-600 dark:text-slate-400">{detail}</span>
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
          Colonne pour rapprocher les lignes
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

function Chiffre({ libelle, valeur, detail }: { libelle: string; valeur: string; detail?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 p-3 min-w-0">
      <dt className="text-xs text-slate-600 dark:text-slate-400">{libelle}</dt>
      <dd className="text-xl font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">{valeur}</dd>
      {detail && <dd className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{detail}</dd>}
    </div>
  );
}
