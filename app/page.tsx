"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, type ChangeEvent } from "react";
import { lireFichier, EXTENSIONS_ACCEPTEES } from "../lib/import/importer";
import { enArrierePlan } from "../lib/travail/arrierePlan";
import { useData } from "./context/DataContext";
import { genererRapport } from "../lib/analyse/rapport";
import { type Cellule } from "../lib/analyse/utils";
import { assemblerComparaison } from "../lib/analyse/comparaison";
import { useRouter } from "next/navigation";
import Link from "next/link";
import BoutonInstallerApp from "./components/BoutonInstallerApp";
import GuideUtilisation from "./components/GuideUtilisation";
import BandeauSource from "./components/BandeauSource";
import TitreEtape from "./components/TitreEtape";
import CompleterValeurs, { compterCellulesVides } from "./components/CompleterValeurs";
import { analyserAdresse, type SourceDistante } from "../lib/import/source";
import { telechargerSource } from "../lib/import/telechargement";
import {
  UploadCloud,
  AlertCircle,
  ArrowRight,
  Check,
  Loader2,
  Trash2,
  Scale,
  Table,
  LayoutGrid,
  Link2,
  Radio,
  ChevronDown,
  PenLine,
} from "lucide-react";

// Mode « compléter les valeurs manquantes » : ouvert par l'adresse /#valeurs-manquantes (bouton « Remplir » de l'analyse)
const ANCRE_COMPLETER = "valeurs-manquantes";
const EVENEMENT_ANCRE = "datenza-ancre";
function abonnerAncre(rappel: () => void) {
  window.addEventListener("hashchange", rappel);
  window.addEventListener(EVENEMENT_ANCRE, rappel);
  return () => {
    window.removeEventListener("hashchange", rappel);
    window.removeEventListener(EVENEMENT_ANCRE, rappel);
  };
}
const lireModeCompleter = () => window.location.hash === `#${ANCRE_COMPLETER}`;
function definirModeCompleter(actif: boolean) {
  window.history.replaceState(null, "", actif ? `#${ANCRE_COMPLETER}` : window.location.pathname + window.location.search);
  window.dispatchEvent(new Event(EVENEMENT_ANCRE));
}

interface FichierImporte {
  id: string;
  nom: string;
  nbLignes: number;
  entetes: string[];
  corps: Cellule[][];
  avertissements?: string[];
  /** Renseignée quand le fichier vient d'une source en direct (Google Sheets, adresse web). */
  source?: SourceDistante;
}

export default function HomePage() {
  const {
    nomFichier,
    entetes,
    corps,
    choisies,
    chargerDonnees,
    setChoisies,
    setRapport,
    setResultat,
    source: sourceActive,
    enregistrerMaintenant,
    tablePrincipale,
  } = useData();

  const modeCompleter = useSyncExternalStore(abonnerAncre, lireModeCompleter, () => false);
  const nbCellulesVides = useMemo(
    () => compterCellulesVides(tablePrincipale.corps, tablePrincipale.entetes.length),
    [tablePrincipale]
  );

  const [pageIndex, setPageIndex] = useState<number>(0);
  const [erreurImport, setErreurImport] = useState<string>("");
  const [infoComparaison, setInfoComparaison] = useState<string>("");
  const [enChargement, setEnChargement] = useState<boolean>(false);
  const [analyseEnCours, setAnalyseEnCours] = useState<boolean>(false);
  const [estSurvole, setEstSurvole] = useState<boolean>(false);
  const [modeVue, setModeVue] = useState<"tableau" | "fiches">("tableau");

  const [fichiers, setFichiers] = useState<FichierImporte[]>([]);
  const [fichiersSelectionnesPourComparaison, setFichiersSelectionnesPourComparaison] = useState<string[]>([]);

  const [adresseSource, setAdresseSource] = useState<string>("");
  const [connexionEnCours, setConnexionEnCours] = useState<boolean>(false);

  const router = useRouter();
  const lignesParPage = 8;

  async function parserFichier(f: File): Promise<FichierImporte> {
    // Lecture unique et robuste : vraies valeurs Excel, encodage, séparateur, ligne d'en-têtes, totaux…
    const tableau = await lireFichier(f);
    return {
      id: `${f.name}-${Date.now()}-${Math.random()}`,
      nom: f.name,
      nbLignes: tableau.corps.length,
      entetes: tableau.entetes,
      corps: tableau.corps,
      avertissements: tableau.avertissements,
    };
  }

  async function traiterFichiers(fichiersEntrants: FileList | File[]) {
    setErreurImport("");
    setEnChargement(true);

    try {
      const liste = Array.from(fichiersEntrants);
      const nouveaux: FichierImporte[] = [];

      for (const f of liste) {
        const item = await parserFichier(f);
        nouveaux.push(item);
      }

      // La fonction passée à setFichiers ne doit faire que calculer la nouvelle liste : y charger les données
      // modifiait un autre composant pendant le rendu (erreur React « Cannot update a component while rendering »).
      const etaitVide = fichiers.length === 0;
      setFichiers((anciens) => [...anciens, ...nouveaux]);
      if (etaitVide && nouveaux.length > 0) {
        const premier = nouveaux[0];
        chargerDonnees(premier.nom, premier.entetes, premier.corps);
        setChoisies(premier.entetes);
      }

      setPageIndex(0);
    } catch (e) {
      setErreurImport(e instanceof Error ? e.message : "Erreur lors de l'import.");
    } finally {
      setEnChargement(false);
    }
  }

  /** Connecte une feuille Google Sheets ou un fichier en ligne : il devient le fichier actif et pourra être actualisé. */
  async function connecterSource() {
    if (connexionEnCours) return;
    setErreurImport("");
    setConnexionEnCours(true);
    try {
      const adresse = analyserAdresse(adresseSource);
      const { tableau, nom } = await telechargerSource(adresse.urlTelechargement, adresse.nomPropose);
      const source: SourceDistante = {
        type: adresse.type,
        adresse: adresseSource.trim(),
        urlTelechargement: adresse.urlTelechargement,
        derniereMaj: new Date().toISOString(),
        intervalleMinutes: 0,
      };
      const item: FichierImporte = {
        id: `${nom}-${Date.now()}-${Math.random()}`,
        nom,
        nbLignes: tableau.corps.length,
        entetes: tableau.entetes,
        corps: tableau.corps,
        avertissements: tableau.avertissements,
        source,
      };
      // Une même source reconnectée remplace sa version précédente dans la liste
      setFichiers((anciens) => [...anciens.filter((f) => f.source?.urlTelechargement !== source.urlTelechargement), item]);
      chargerDonnees(item.nom, item.entetes, item.corps, undefined, undefined, source);
      setChoisies(item.entetes);
      setPageIndex(0);
      setAdresseSource("");
    } catch (e) {
      setErreurImport(e instanceof Error ? e.message : "Connexion à la source impossible.");
    } finally {
      setConnexionEnCours(false);
    }
  }

  function selectionnerFichierActif(f: FichierImporte) {
    // Une source en direct déjà active a pu être actualisée depuis : on ne la remplace pas par sa version d'origine
    if (f.source && f.nom === nomFichier && sourceActive?.urlTelechargement === f.source.urlTelechargement) return;
    chargerDonnees(f.nom, f.entetes, f.corps, undefined, undefined, f.source ?? null);
    setChoisies(f.entetes);
    setPageIndex(0);
  }

  function retirerFichier(id: string) {
    const restants = fichiers.filter((f) => f.id !== id);
    setFichiers(restants);
    setFichiersSelectionnesPourComparaison((prev) => prev.filter((item) => item !== id));
    if (restants.length > 0) {
      selectionnerFichierActif(restants[0]);
    } else {
      chargerDonnees("", [], []);
      setChoisies([]);
    }
  }

  function basculerSelectionComparaison(id: string) {
    setFichiersSelectionnesPourComparaison((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function lancerComparaison() {
    setErreurImport("");
    setInfoComparaison("");
    const selection = fichiers.filter((f) => fichiersSelectionnesPourComparaison.includes(f.id));

    if (selection.length < 2) {
      setErreurImport("Veuillez cocher au moins 2 fichiers à comparer.");
      return;
    }

    const comparaison = assemblerComparaison(selection);
    if (!comparaison) {
      setErreurImport("Ces fichiers ne partagent aucune colonne en commun : comparaison impossible.");
      return;
    }
    const { entetes: entetesComparatifs, corps: corpsComparatif } = comparaison;
    const notes: string[] = [];
    if (comparaison.colonnesAlignees.length)
      notes.push(`Colonnes reconnues malgré une écriture différente : ${comparaison.colonnesAlignees.map((c) => c.variantes.join(" = ")).join(" ; ")}.`);
    if (comparaison.colonnesIgnorees.length)
      notes.push(`Colonnes écartées car absentes d'au moins un fichier : ${comparaison.colonnesIgnorees.join(", ")}.`);
    setInfoComparaison(notes.join(" "));

    const titreComparatif = `Comparatif (${selection.map((f) => f.nom).join(" vs ")})`;
    chargerDonnees(titreComparatif, entetesComparatifs, corpsComparatif);
    setChoisies(entetesComparatifs);
    setPageIndex(0);
  }

  function basculer(nom: string) {
    setChoisies((c) => (c.includes(nom) ? c.filter((x) => x !== nom) : [...c, nom]));
  }

  function toutCocher() {
    setChoisies(entetes);
  }

  function toutDecocher() {
    setChoisies([]);
  }

  async function lancerAnalyse() {
    if (choisies.length === 0 || analyseEnCours) return;
    setAnalyseEnCours(true);
    setErreurImport("");
    try {
      // Calcul en arrière-plan (Web Worker) : l'écran reste fluide sur les gros fichiers
      const res = await enArrierePlan({ type: "analyser", entetes, corps, choisies });
      setResultat(res);
      setRapport(genererRapport(res));
      // Hors ligne, Next.js recharge la page entière : les données doivent être enregistrées avant
      if (!navigator.onLine) await enregistrerMaintenant();
      router.push("/analyse");
    } catch (e) {
      setErreurImport(e instanceof Error ? e.message : "L'analyse a échoué.");
    } finally {
      setAnalyseEnCours(false);
    }
  }

  const aDesDonnees = entetes.length > 0;

  // Arrivée depuis « Remplir » : amène la zone de saisie à l'écran une fois les données restaurées
  useEffect(() => {
    if (modeCompleter && aDesDonnees) document.getElementById(ANCRE_COMPLETER)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [modeCompleter, aDesDonnees]);
  // Fichiers de la session ; après un rechargement de page, seul le fichier analysé est connu (gardé dans le navigateur)
  const listeFichiers: FichierImporte[] = fichiers.length
    ? fichiers
    : nomFichier
      ? [{ id: "fichier-actif", nom: nomFichier, nbLignes: corps.length, entetes, corps, source: sourceActive ?? undefined }]
      : [];

  /** Dépôt de fichiers : grande zone tant que rien n'est importé, simple bouton ensuite (le glisser-déposer marche dans les deux cas). */
  const zoneDepot = (compact: boolean) => {
    const evenements = {
      onDragOver: (e: React.DragEvent) => {
        e.preventDefault();
        setEstSurvole(true);
      },
      onDragLeave: (e: React.DragEvent) => {
        e.preventDefault();
        setEstSurvole(false);
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        setEstSurvole(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) void traiterFichiers(e.dataTransfer.files);
      },
    };
    const champ = (
      <input
        type="file"
        aria-label="Importer des fichiers de données (Excel, CSV, TSV, TXT ou JSON)"
        accept={EXTENSIONS_ACCEPTEES}
        multiple
        disabled={enChargement}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          if (e.target.files && e.target.files.length > 0) void traiterFichiers(e.target.files);
          e.target.value = "";
        }}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
      />
    );
    if (compact) {
      return (
        <div
          {...evenements}
          className={`relative inline-flex items-center gap-2 rounded-xl border border-dashed px-3.5 py-2 text-xs font-semibold transition focus-within:ring-2 focus-within:ring-blue-500 ${
            estSurvole ? "border-blue-600 bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200" : "border-slate-300 text-slate-700 hover:border-blue-500 hover:text-blue-700 dark:border-slate-700 dark:text-slate-300"
          }`}
        >
          {champ}
          {enChargement ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <UploadCloud className="w-4 h-4" aria-hidden="true" />}
          {enChargement ? "Lecture du fichier…" : "Ajouter un fichier"}
        </div>
      );
    }
    return (
      <div
        {...evenements}
        className={`relative bg-white dark:bg-slate-900 border-2 border-dashed rounded-2xl px-6 py-10 sm:py-14 text-center transition-colors shadow-sm focus-within:ring-2 focus-within:ring-blue-500 ${
          estSurvole ? "border-blue-600 bg-blue-50/50 dark:bg-blue-950/20" : "border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-600"
        }`}
      >
        {champ}
        <div className="space-y-3 pointer-events-none">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
            {enChargement ? <Loader2 className="w-7 h-7 animate-spin" /> : <UploadCloud className="w-7 h-7" />}
          </div>
          <p className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
            {enChargement ? "Lecture et vérification du fichier…" : "Déposez un fichier ici, ou cliquez pour le choisir"}
          </p>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">Excel (.xlsx, .xls, .ods), CSV, TSV, TXT ou JSON. Plusieurs fichiers à la fois si besoin.</p>
        </div>
      </div>
    );
  };

  const corpsPagine = corps.slice(pageIndex * lignesParPage, (pageIndex + 1) * lignesParPage);
  const totalPages = Math.max(1, Math.ceil(corps.length / lignesParPage));

  return (
    <div className="conteneur-page mx-auto space-y-5 sm:space-y-6 pb-16 font-sans">
      {/* EN-TÊTE : ce qu'on fait ici, en une phrase */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {aDesDonnees ? "Préparez votre analyse" : "Importez vos données"}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            {aDesDonnees
              ? "Vérifiez le fichier, choisissez les colonnes, puis lancez l'analyse."
              : "Un classeur Excel, un fichier CSV ou une feuille Google Sheets : DATENZA vérifie le fichier, puis vous choisissez les colonnes à analyser."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <GuideUtilisation />
          {/* Sur ordinateur, l'installation est proposée dans le menu latéral */}
          <div className="w-full sm:w-auto md:hidden">
            <BoutonInstallerApp />
          </div>
        </div>
      </div>

      {/* ÉTAPE 1 : IMPORTER */}
      <section aria-labelledby="titre-importer" className="space-y-3">
        {aDesDonnees && <TitreEtape id="titre-importer" numero={1} titre="Importer" detail={`${listeFichiers.length} fichier${listeFichiers.length > 1 ? "s" : ""}`} />}
        {!aDesDonnees && <h2 id="titre-importer" className="sr-only">Importer un fichier</h2>}

        {aDesDonnees ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm divide-y divide-slate-100 dark:divide-slate-800">
            <ul className="max-h-60 overflow-y-auto scrollbar-thin">
              {listeFichiers.map((f) => {
                const estActif = f.nom === nomFichier;
                const estCochePourComparer = fichiersSelectionnesPourComparaison.includes(f.id);
                return (
                  <li key={f.id} className={`flex items-center gap-3 px-4 py-2.5 ${estActif ? "bg-blue-50/60 dark:bg-blue-950/30" : ""}`}>
                    {fichiers.length > 1 && (
                      <input
                        type="checkbox"
                        checked={estCochePourComparer}
                        aria-label={`Comparer le fichier ${f.nom}`}
                        onChange={() => basculerSelectionComparaison(f.id)}
                        title="Cocher pour comparer ce fichier"
                        className="accent-blue-600 h-4 w-4 rounded cursor-pointer shrink-0"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => selectionnerFichierActif(f)}
                      disabled={estActif}
                      aria-current={estActif ? "true" : undefined}
                      className="flex-1 min-w-0 text-left cursor-pointer disabled:cursor-default"
                    >
                      <span className={`block truncate text-sm font-semibold ${estActif ? "text-blue-900 dark:text-blue-100" : "text-slate-800 dark:text-slate-200"}`}>{f.nom}</span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">
                        {f.nbLignes.toLocaleString("fr-FR")} lignes, {f.entetes.length} colonnes
                        {!estActif && " · cliquer pour l'analyser"}
                      </span>
                      {f.avertissements && f.avertissements.length > 0 && (
                        <span className="mt-0.5 block text-[11px] leading-snug text-amber-700 dark:text-amber-400">{f.avertissements.join(" ")}</span>
                      )}
                    </button>
                    {f.source && (
                      <span className="text-[10px] bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-bold px-2 py-0.5 rounded-md shrink-0">En direct</span>
                    )}
                    {estActif && (
                      <span className="inline-flex items-center gap-1 text-[10px] bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-200 font-bold px-2 py-0.5 rounded-md shrink-0">
                        <Check className="w-3 h-3" aria-hidden="true" />
                        Sélectionné
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => retirerFichier(f.id)}
                      className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition shrink-0 cursor-pointer"
                      aria-label={`Retirer ${f.nom}`}
                      title="Retirer ce fichier"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
              {zoneDepot(true)}
              {fichiersSelectionnesPourComparaison.length >= 2 ? (
                <button
                  type="button"
                  onClick={lancerComparaison}
                  className="inline-flex items-center gap-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-sm transition cursor-pointer"
                >
                  <Scale className="w-4 h-4" aria-hidden="true" />
                  Comparer les {fichiersSelectionnesPourComparaison.length} fichiers cochés
                </button>
              ) : (
                fichiers.length > 1 && <span className="text-xs text-slate-500 dark:text-slate-400">Cochez deux fichiers ou plus pour comparer leurs chiffres côte à côte.</span>
              )}
            </div>
          </div>
        ) : (
          <>
            {zoneDepot(false)}
            <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
              Ensuite : vérifiez les données, choisissez les colonnes, puis lancez l&apos;analyse. Vos fichiers restent dans votre navigateur.
            </p>
          </>
        )}

        {/* Source en direct : repliée par défaut, c'est une option */}
        <details className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm" open={adresseSource.trim().length > 0 || undefined}>
          <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500 rounded-2xl">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400" aria-hidden="true">
              <Radio className="w-4 h-4" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-semibold text-slate-900 dark:text-white">Connecter une source en direct</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">Feuille Google Sheets ou lien vers un fichier : les données se rechargent d&apos;un clic.</span>
            </span>
            <ChevronDown className="w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void connecterSource();
            }}
            className="px-4 pb-4 space-y-2"
          >
            <div className="flex flex-col sm:flex-row gap-2">
              <label htmlFor="adresse-source" className="sr-only">
                Adresse de la source
              </label>
              <div className="relative flex-1">
                <Link2 className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="adresse-source"
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  value={adresseSource}
                  onChange={(e) => setAdresseSource(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/…"
                  disabled={connexionEnCours}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <button
                type="submit"
                disabled={connexionEnCours || !adresseSource.trim()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold shadow-xs transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                {connexionEnCours && <Loader2 className="w-4 h-4 animate-spin" />}
                {connexionEnCours ? "Connexion…" : "Connecter"}
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Google Sheets : la feuille doit être partagée en « Tous les utilisateurs disposant du lien ». Le fichier est téléchargé par le serveur de
              DATENZA, qui ne le conserve pas.
            </p>
          </form>
        </details>

        {erreurImport && (
          <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-900/50 p-3.5 text-sm font-medium text-rose-800 dark:text-rose-300 flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{erreurImport}</span>
          </div>
        )}

        {infoComparaison && (
          <div role="status" className="rounded-2xl border border-blue-200 bg-blue-50 dark:bg-blue-950/30 dark:border-blue-900/50 p-3.5 text-sm text-blue-900 dark:text-blue-200 flex items-start gap-2.5">
            <Scale className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{infoComparaison}</span>
          </div>
        )}

        {/* La comparaison ligne à ligne et la fusion ont leur propre page */}
        {fichiers.length > 1 && (
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Pour rapprocher deux fichiers ligne à ligne (lignes communes, lignes manquantes) ou les réunir en un seul :{" "}
            <Link href="/fusion" className="font-semibold text-blue-700 dark:text-blue-400 hover:underline">
              Fusion et comparaison
            </Link>
            .
          </p>
        )}

        <BandeauSource />
      </section>

      {/* ÉTAPES 2 ET 3 : côte à côte sur ordinateur, pour que le bouton « Lancer l'analyse » reste en vue */}
      {aDesDonnees && (
      <div className="grid gap-4 lg:grid-cols-5 items-start">
        <section id={ANCRE_COMPLETER} aria-labelledby="titre-verifier" className="scroll-mt-4 lg:col-span-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3 shadow-sm min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <TitreEtape
              id="titre-verifier"
              numero={2}
              titre="Vérifier les données"
              detail={
                modeCompleter
                  ? `${tablePrincipale.corps.length.toLocaleString("fr-FR")} lignes et ${tablePrincipale.entetes.length} colonnes`
                  : `${corps.length.toLocaleString("fr-FR")} lignes et ${entetes.length} colonnes, ${lignesParPage} lignes par page`
              }
            />
            {!modeCompleter && nbCellulesVides > 0 && (
              <button
                type="button"
                onClick={() => definirModeCompleter(true)}
                className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition cursor-pointer"
              >
                <PenLine className="w-3.5 h-3.5" aria-hidden="true" />
                Remplir les {nbCellulesVides.toLocaleString("fr-FR")} cellule{nbCellulesVides > 1 ? "s" : ""} vide{nbCellulesVides > 1 ? "s" : ""}
              </button>
            )}
            {/* Bascule Mobile Tableau / Fiches */}
            <div className={`${modeCompleter ? "hidden" : "flex sm:hidden"} items-center self-start bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl text-[11px] font-bold`}>
              <button
                type="button"
                onClick={() => setModeVue("tableau")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition ${
                  modeVue === "tableau"
                    ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                <Table className="w-3 h-3" />
                <span>Tableau</span>
              </button>
              <button
                type="button"
                onClick={() => setModeVue("fiches")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition ${
                  modeVue === "fiches"
                    ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                <LayoutGrid className="w-3 h-3" />
                <span>Fiches</span>
              </button>
            </div>
          </div>

          {modeCompleter ? (
            <CompleterValeurs onFermer={() => definirModeCompleter(false)} />
          ) : (
          <>
          {/* VUE MOBILE ALTERNATIVE : FICHES SANS SCROLL LATÉRAL */}
          {modeVue === "fiches" ? (
            <div className="sm:hidden space-y-2.5">
              {corpsPagine.map((ligne, idx) => {
                const val0 = ligne[0];
                const autresCols = entetes.slice(1);

                return (
                  <div
                    key={idx}
                    className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 space-y-2"
                  >
                    <div className="flex items-center justify-between border-b border-slate-200/50 dark:border-slate-800 pb-1.5 text-xs font-bold text-slate-900 dark:text-white">
                      <span className="truncate">
                        {val0 !== undefined && val0 !== "" ? String(val0) : `Ligne ${pageIndex * lignesParPage + idx + 1}`}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                        #{pageIndex * lignesParPage + idx + 1}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {autresCols.map((h, i) => {
                        const val = ligne[i + 1];
                        return (
                          <div
                            key={h}
                            className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800"
                          >
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                              {h.replace(/_/g, " ")}
                            </span>
                            <span className="font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate block">
                              {val !== null && val !== undefined && val !== "" ? String(val) : "—"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* VUE TABLEAU : PREMIÈRE COLONNE STICKY & SCROLL HORIZONTAL */
            <div className="overflow-x-auto rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 scrollbar-thin">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                    {entetes.map((h, idx) => (
                      <th
                        key={h}
                        className={`p-3 font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap text-xs ${
                          idx === 0
                            ? "sticky left-0 z-20 bg-slate-100 dark:bg-slate-800 shadow-[1px_0_0_0_rgba(226,232,240,1)] dark:shadow-[1px_0_0_0_rgba(51,65,85,1)]"
                            : ""
                        }`}
                      >
                        {h.replace(/_/g, " ")}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono text-[11px]">
                  {corpsPagine.map((ligne, idx) => (
                    <tr key={idx} className="group hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition">
                      {ligne.map((c, i) => (
                        <td
                          key={i}
                          className={`p-3 whitespace-nowrap text-slate-600 dark:text-slate-400 ${
                            i === 0
                              ? "font-sans font-bold sticky left-0 z-10 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800/80 shadow-[1px_0_0_0_rgba(226,232,240,1)] dark:shadow-[1px_0_0_0_rgba(51,65,85,1)] text-slate-900 dark:text-slate-100"
                              : ""
                          }`}
                        >
                          {String(c ?? "")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          <div className="flex items-center justify-between pt-2 text-xs">
            <button
              type="button"
              disabled={pageIndex === 0}
              onClick={() => setPageIndex((p) => p - 1)}
              className="px-3 sm:px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium disabled:opacity-30 disabled:cursor-not-allowed transition text-[11px] sm:text-xs"
            >
              ‹ Précédent
            </button>
            <span className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium text-center">
              Page {pageIndex + 1} sur {totalPages} ({corps.length.toLocaleString("fr-FR")} lig.)
            </span>
            <button
              type="button"
              disabled={pageIndex >= totalPages - 1}
              onClick={() => setPageIndex((p) => p + 1)}
              className="px-3 sm:px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium disabled:opacity-30 disabled:cursor-not-allowed transition text-[11px] sm:text-xs"
            >
              Suivant ›
            </button>
          </div>
          </>
          )}
        </section>

        {/* ÉTAPE 3 : CHOISIR LES COLONNES ET LANCER */}
        <section aria-labelledby="titre-colonnes" className="lg:col-span-2 lg:sticky lg:top-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3 shadow-sm">
          <div className="flex items-end justify-between gap-2">
            <TitreEtape id="titre-colonnes" numero={3} titre="Choisir les colonnes" detail={`${choisies.length} sur ${entetes.length} retenues`} />
            <div className="flex gap-3 text-xs font-semibold shrink-0">
              <button type="button" onClick={toutCocher} className="text-blue-700 dark:text-blue-300 hover:underline cursor-pointer">
                Toutes
              </button>
              <button type="button" onClick={toutDecocher} className="text-slate-600 dark:text-slate-400 hover:underline cursor-pointer">
                Aucune
              </button>
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto pr-1 scrollbar-thin">
            <div className="flex flex-wrap gap-1.5">
              {entetes.map((nom) => {
                const estCoche = choisies.includes(nom);
                return (
                  <label
                    key={nom}
                    className={`inline-flex max-w-full items-center gap-1.5 pl-2 pr-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition select-none ${
                      estCoche
                        ? "border-blue-300 bg-blue-50 text-blue-900 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-100"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800/60"
                    }`}
                  >
                    <input type="checkbox" checked={estCoche} onChange={() => basculer(nom)} className="accent-blue-600 h-3.5 w-3.5 rounded cursor-pointer shrink-0" />
                    <span className="truncate">{nom}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={lancerAnalyse}
            disabled={choisies.length === 0 || analyseEnCours}
            aria-busy={analyseEnCours}
            className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm rounded-xl shadow-sm shadow-blue-600/20 transition flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            {analyseEnCours ? (
              <>
                <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" aria-hidden="true" />
                <span>Analyse de {corps.length.toLocaleString("fr-FR")} lignes en cours…</span>
              </>
            ) : (
              <>
                <span>Lancer l&apos;analyse</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
            {choisies.length === 0 ? "Cochez au moins une colonne." : "Vous arrivez sur la page Analyse, organisée en étapes."}
          </p>
        </section>
      </div>
      )}
    </div>
  );
}
