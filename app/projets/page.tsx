"use client";

import { construireApercu } from "../../lib/projets/apercu";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Copy,
  CopyPlus,
  FileSpreadsheet,
  FolderOpen,
  Link2,
  Link2Off,
  Loader2,
  Pencil,
  RefreshCw,
  Save,
  Search,
  Share2,
  Trash2,
  UploadCloud,
  User,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useData } from "../context/DataContext";
import {
  chargerProjet,
  definirPartage,
  enregistrerProjet,
  listerProjets,
  renommerProjet,
  supprimerProjet,
  type ProjetResume,
} from "../../lib/projets/depot";
import { formaterTaille, nomParDefaut } from "../../lib/projets/format";
import PartageReseaux from "../components/PartageReseaux";
import TitreEtape from "../components/TitreEtape";

type Retour = { type: "ok" | "erreur"; texte: string } | null;

const CARTE = "bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm";
const BOUTON_PRINCIPAL =
  "inline-flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl shadow-sm transition cursor-pointer disabled:cursor-not-allowed";
const BOUTON_SECONDAIRE =
  "inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition cursor-pointer disabled:cursor-not-allowed";
const BOUTON_ICONE =
  "inline-flex items-center justify-center p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-800 hover:bg-slate-100 dark:hover:text-white dark:hover:bg-slate-800 disabled:opacity-50 transition cursor-pointer disabled:cursor-not-allowed";
const CHAMP =
  "bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500";

const dateLisible = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
};
const message = (e: unknown) => (e instanceof Error ? e.message : "Une erreur est survenue.");

export default function ProjetsPage() {
  const router = useRouter();
  const { utilisateur, chargement: sessionEnCours, configure } = useAuth();
  const { nomFichier, aDesDonnees, projetCourant, definirProjetCourant, obtenirEtat, ouvrirEtat, restaurationTerminee, graphiquesAffiches, graphiquesExclus } =
    useData();

  const [projetsCharges, setProjets] = useState<ProjetResume[]>([]);
  // Compte pour lequel la liste a été chargée : après un changement de compte, l'ancienne liste n'est plus montrée
  const [chargePour, setChargePour] = useState<string | null>(null);
  const [retour, setRetour] = useState<Retour>(null);
  /** Action en cours : "enregistrement" ou l'identifiant du projet concerné. */
  const [occupe, setOccupe] = useState<string | null>(null);
  // Nom proposé : celui du projet ouvert, sinon le nom du fichier ; une saisie ne vaut que pour ce projet et ce fichier
  const [nomSaisi, setNomSaisi] = useState<{ cle: string; valeur: string } | null>(null);
  const [aConfirmer, setAConfirmer] = useState<{ id: string; action: "supprimer" | "ouvrir" } | null>(null);
  const [renommage, setRenommage] = useState<{ id: string; nom: string } | null>(null);
  const [copie, setCopie] = useState<string | null>(null);
  const [filtre, setFiltre] = useState("");

  const idUtilisateur = utilisateur?.id ?? null;

  const rafraichir = useCallback(async (pour: string) => {
    try {
      setProjets(await listerProjets());
    } catch (e) {
      setRetour({ type: "erreur", texte: message(e) });
    } finally {
      setChargePour(pour);
    }
  }, []);

  // Chargement à la connexion ; une réponse arrivée après un changement de compte est ignorée
  useEffect(() => {
    if (!idUtilisateur) return;
    let annule = false;
    listerProjets()
      .then((liste) => {
        if (!annule) setProjets(liste);
      })
      .catch((e) => {
        if (!annule) setRetour({ type: "erreur", texte: message(e) });
      })
      .finally(() => {
        if (!annule) setChargePour(idUtilisateur);
      });
    return () => {
      annule = true;
    };
  }, [idUtilisateur]);

  const listeChargee = !!idUtilisateur && chargePour === idUtilisateur;
  const projets = listeChargee ? projetsCharges : [];

  const cleNom = `${projetCourant?.id ?? ""}|${projetCourant?.nom ?? ""}|${aDesDonnees}|${nomFichier}`;
  const nomPropose = projetCourant?.nom ?? (aDesDonnees ? nomParDefaut(nomFichier) : "");
  const nom = nomSaisi?.cle === cleNom ? nomSaisi.valeur : nomPropose;
  const setNom = (valeur: string) => setNomSaisi({ cle: cleNom, valeur });

  async function enregistrer(commeNouveau: boolean) {
    if (occupe) return;
    setOccupe("enregistrement");
    setRetour(null);
    try {
      const cible = commeNouveau ? undefined : projetCourant?.id;
      // Mini graphique de l'aperçu des liens partagés : premier graphique affiché dans l'analyse (hors graphiques retirés du PowerPoint)
      const apercu = construireApercu((graphiquesAffiches || []).filter((g) => !(graphiquesExclus || []).includes(String(g.id))));
      const p = await enregistrerProjet(obtenirEtat(), nom, cible, apercu);
      definirProjetCourant({ id: p.id, nom: p.nom });
      setRetour({ type: "ok", texte: cible ? `« ${p.nom} » a été mis à jour.` : `« ${p.nom} » est enregistré dans votre compte.` });
      if (idUtilisateur) await rafraichir(idUtilisateur);
    } catch (e) {
      setRetour({ type: "erreur", texte: message(e) });
    } finally {
      setOccupe(null);
    }
  }

  async function ouvrir(p: ProjetResume) {
    if (occupe) return;
    // Un fichier importé mais jamais enregistré serait perdu : on demande confirmation
    if (aDesDonnees && !projetCourant && !(aConfirmer?.id === p.id && aConfirmer.action === "ouvrir")) {
      setAConfirmer({ id: p.id, action: "ouvrir" });
      return;
    }
    setAConfirmer(null);
    setOccupe(p.id);
    setRetour(null);
    try {
      const { projet, etat } = await chargerProjet(p.id);
      ouvrirEtat(etat, { id: projet.id, nom: projet.nom });
      router.push("/analyse");
    } catch (e) {
      setRetour({ type: "erreur", texte: message(e) });
      setOccupe(null);
    }
  }

  async function supprimer(p: ProjetResume) {
    if (occupe) return;
    if (!(aConfirmer?.id === p.id && aConfirmer.action === "supprimer")) {
      setAConfirmer({ id: p.id, action: "supprimer" });
      return;
    }
    setAConfirmer(null);
    setOccupe(p.id);
    setRetour(null);
    try {
      await supprimerProjet(p.id);
      if (projetCourant?.id === p.id) definirProjetCourant(null);
      setProjets((liste) => liste.filter((x) => x.id !== p.id));
      setRetour({ type: "ok", texte: `« ${p.nom} » a été supprimé de votre compte.` });
    } catch (e) {
      setRetour({ type: "erreur", texte: message(e) });
    } finally {
      setOccupe(null);
    }
  }

  async function validerRenommage() {
    if (!renommage || occupe) return;
    const { id, nom: nouveau } = renommage;
    setOccupe(id);
    setRetour(null);
    try {
      await renommerProjet(id, nouveau);
      const propre = nouveau.trim().slice(0, 120);
      setProjets((liste) => liste.map((x) => (x.id === id ? { ...x, nom: propre } : x)));
      if (projetCourant?.id === id) definirProjetCourant({ id, nom: propre });
      setRenommage(null);
    } catch (e) {
      setRetour({ type: "erreur", texte: message(e) });
    } finally {
      setOccupe(null);
    }
  }

  async function basculerPartage(p: ProjetResume) {
    if (occupe) return;
    setOccupe(p.id);
    setRetour(null);
    try {
      const partage_id = await definirPartage(p.id, !p.partage_id);
      setProjets((liste) => liste.map((x) => (x.id === p.id ? { ...x, partage_id } : x)));
    } catch (e) {
      setRetour({ type: "erreur", texte: message(e) });
    } finally {
      setOccupe(null);
    }
  }

  const lienPartage = (p: ProjetResume) => `${window.location.origin}/partage/${p.partage_id}`;

  async function copierLien(p: ProjetResume) {
    try {
      await navigator.clipboard.writeText(lienPartage(p));
      setCopie(p.id);
      setTimeout(() => setCopie((c) => (c === p.id ? null : c)), 2000);
    } catch {
      setRetour({ type: "erreur", texte: "Copie impossible : sélectionnez le lien et copiez-le à la main." });
    }
  }

  const recherche = filtre.trim().toLowerCase();
  const projetsAffiches = recherche
    ? projets.filter((p) => p.nom.toLowerCase().includes(recherche) || (p.nom_fichier || "").toLowerCase().includes(recherche))
    : projets;

  const entete = (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
      <div className="space-y-1 min-w-0">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Mes projets</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
          Enregistrez un fichier avec ses filtres et ses graphiques, rouvrez-le plus tard sur n&apos;importe quel appareil, ou partagez-le par lien.
        </p>
      </div>
      {utilisateur && (
        <Link href="/compte" className={`${BOUTON_SECONDAIRE} shrink-0 self-start sm:self-auto`} title="Mon compte">
          <User className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="truncate max-w-[14rem]">{utilisateur.email}</span>
        </Link>
      )}
    </div>
  );

  if (!configure || sessionEnCours || !utilisateur) {
    return (
      <div className="conteneur-page mx-auto space-y-5 sm:space-y-6 pb-16 font-sans">
        {entete}
        <div className={`${CARTE} px-6 py-10 sm:py-14 text-center space-y-4`}>
          <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
            {sessionEnCours ? <Loader2 className="w-7 h-7 animate-spin" aria-hidden="true" /> : <FolderOpen className="w-7 h-7" aria-hidden="true" />}
          </div>
          {!configure ? (
            <p className="text-sm text-slate-600 dark:text-slate-300">Les comptes ne sont pas encore activés sur cette installation.</p>
          ) : sessionEnCours ? (
            <p className="text-sm text-slate-600 dark:text-slate-400">Chargement de votre session…</p>
          ) : (
            <>
              <p className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">Retrouvez vos analyses sur tous vos appareils</p>
              <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                Connectez-vous pour enregistrer vos projets en ligne, les rouvrir plus tard et les partager par lien.
              </p>
              <Link href="/compte" className={BOUTON_PRINCIPAL}>
                Se connecter ou créer un compte
              </Link>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="conteneur-page mx-auto space-y-5 sm:space-y-6 pb-16 font-sans">
      {entete}

      {retour && (
        <div
          role={retour.type === "erreur" ? "alert" : "status"}
          className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm ${
            retour.type === "erreur"
              ? "bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200"
              : "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200"
          }`}
        >
          {retour.type === "erreur" ? <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" /> : <Check className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />}
          <span className="flex-1">{retour.texte}</span>
          <button type="button" onClick={() => setRetour(null)} className="shrink-0 p-0.5 rounded opacity-70 hover:opacity-100 cursor-pointer" aria-label="Fermer le message">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 items-start">
        {/* 1. FICHIER EN COURS */}
        <section aria-labelledby="titre-enregistrer" className={`${CARTE} lg:col-span-2 lg:sticky lg:top-4 p-4 sm:p-5 space-y-3`}>
          <TitreEtape
            id="titre-enregistrer"
            numero={1}
            titre={projetCourant ? "Mettre à jour le projet" : "Enregistrer le fichier en cours"}
            detail={
              !restaurationTerminee || !aDesDonnees
                ? undefined
                : projetCourant
                  ? `Projet ouvert : ${projetCourant.nom}`
                  : nomFichier || "Fichier importé"
            }
          />
          {!restaurationTerminee ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Chargement…</p>
          ) : !aDesDonnees ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 px-4 py-5 text-center space-y-2.5">
              <p className="text-sm text-slate-600 dark:text-slate-400">Aucun fichier n&apos;est chargé pour le moment.</p>
              <Link href="/" className={BOUTON_SECONDAIRE}>
                <UploadCloud className="w-3.5 h-3.5" aria-hidden="true" />
                Importer un fichier
              </Link>
              <p className="text-xs text-slate-500 dark:text-slate-400">ou ouvrez un projet enregistré.</p>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void enregistrer(false);
              }}
              className="space-y-3"
            >
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {projetCourant
                  ? "Vos changements ne sont envoyés dans votre compte que lorsque vous cliquez sur « Mettre à jour »."
                  : "Pas encore enregistré. Le projet gardera les données, les filtres, les colonnes calculées et les graphiques épinglés."}
              </p>
              <div className="space-y-1">
                <label htmlFor="nom-projet" className="block text-xs text-slate-600 dark:text-slate-400">
                  Nom du projet
                </label>
                <input id="nom-projet" value={nom} onChange={(e) => setNom(e.target.value)} maxLength={120} placeholder="Ventes 2025, Inventaire de mars…" className={`${CHAMP} w-full`} />
              </div>
              <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row gap-2">
                <button type="submit" disabled={!!occupe || !nom.trim()} className={`${BOUTON_PRINCIPAL} flex-1`}>
                  {occupe === "enregistrement" ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Save className="w-4 h-4" aria-hidden="true" />}
                  {occupe === "enregistrement" ? "Enregistrement…" : projetCourant ? "Mettre à jour" : "Enregistrer le projet"}
                </button>
                {projetCourant && (
                  <button type="button" onClick={() => void enregistrer(true)} disabled={!!occupe || !nom.trim()} className={BOUTON_SECONDAIRE}>
                    <CopyPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    Enregistrer une copie
                  </button>
                )}
              </div>
            </form>
          )}
        </section>

        {/* 2. PROJETS DU COMPTE */}
        <section aria-labelledby="titre-projets" className="lg:col-span-3 space-y-3 min-w-0">
          <div className="flex items-end justify-between gap-3">
            <TitreEtape
              id="titre-projets"
              numero={2}
              titre="Vos projets"
              detail={
                !listeChargee
                  ? "Chargement…"
                  : projets.length === 0
                    ? "Aucun projet enregistré"
                    : `${projets.length} projet${projets.length > 1 ? "s" : ""}, du plus récent au plus ancien`
              }
            />
            <button
              type="button"
              onClick={() => idUtilisateur && void rafraichir(idUtilisateur)}
              className={`${BOUTON_SECONDAIRE} shrink-0`}
              title="Actualiser la liste"
              aria-label="Actualiser la liste des projets"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Actualiser</span>
            </button>
          </div>

          {listeChargee && projets.length > 3 && (
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                type="search"
                value={filtre}
                onChange={(e) => setFiltre(e.target.value)}
                placeholder="Chercher un projet ou un fichier"
                aria-label="Chercher un projet"
                className={`${CHAMP} w-full pl-9`}
              />
            </div>
          )}

          {!listeChargee ? (
            <div className={`${CARTE} p-6 flex items-center justify-center gap-2 text-sm text-slate-600 dark:text-slate-400`}>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              Chargement de vos projets…
            </div>
          ) : projets.length === 0 ? (
            <div className={`${CARTE} px-6 py-8 text-center space-y-1`}>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">Aucun projet pour le moment</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Importez un fichier, analysez-le, puis enregistrez-le ici pour le retrouver plus tard.</p>
            </div>
          ) : projetsAffiches.length === 0 ? (
            <p className={`${CARTE} p-5 text-center text-sm text-slate-600 dark:text-slate-400`}>Aucun projet ne correspond à « {filtre.trim()} ».</p>
          ) : (
            <ul className="space-y-2.5">
              {projetsAffiches.map((p) => {
                const enCours = occupe === p.id;
                const ouvert = projetCourant?.id === p.id;
                const confirmeOuvrir = aConfirmer?.id === p.id && aConfirmer.action === "ouvrir";
                const confirmeSupprimer = aConfirmer?.id === p.id && aConfirmer.action === "supprimer";
                return (
                  <li key={p.id} className={`${CARTE} ${ouvert ? "border-blue-400 dark:border-blue-700 ring-1 ring-blue-400/40" : ""}`}>
                    <div className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                      <span
                        aria-hidden="true"
                        className={`hidden sm:flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                          ouvert ? "bg-blue-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        <FileSpreadsheet className="w-5 h-5" />
                      </span>
                      <div className="flex-1 min-w-0 space-y-0.5">
                        {renommage?.id === p.id ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void validerRenommage();
                            }}
                            className="flex flex-wrap gap-2"
                          >
                            <input
                              autoFocus
                              value={renommage.nom}
                              onChange={(e) => setRenommage({ id: p.id, nom: e.target.value })}
                              onKeyDown={(e) => e.key === "Escape" && setRenommage(null)}
                              maxLength={120}
                              aria-label="Nouveau nom du projet"
                              className={`${CHAMP} flex-1 min-w-[10rem]`}
                            />
                            <button type="submit" disabled={enCours || !renommage.nom.trim()} className={BOUTON_PRINCIPAL}>
                              Renommer
                            </button>
                            <button type="button" onClick={() => setRenommage(null)} className={BOUTON_SECONDAIRE}>
                              Annuler
                            </button>
                          </form>
                        ) : (
                          <p className="flex items-center gap-2 min-w-0">
                            <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">{p.nom}</span>
                            {ouvert && <Pastille couleur="bleu">Ouvert</Pastille>}
                            {p.partage_id && <Pastille couleur="vert">Partagé</Pastille>}
                          </p>
                        )}
                        <p className="text-xs text-slate-600 dark:text-slate-400 truncate" title={p.nom_fichier || undefined}>
                          {p.nom_fichier || "Fichier"}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {p.nb_lignes.toLocaleString("fr-FR")} lignes, {p.nb_colonnes} colonnes · {formaterTaille(p.taille_octets)} · modifié le {dateLisible(p.updated_at)}
                        </p>
                      </div>

                      {renommage?.id !== p.id && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button type="button" onClick={() => void ouvrir(p)} disabled={!!occupe} className={`${BOUTON_PRINCIPAL} flex-1 sm:flex-none`}>
                            {enCours ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />}
                            {enCours ? "Un instant…" : confirmeOuvrir ? "Confirmer" : ouvert ? "Rouvrir" : "Ouvrir"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenommage({ id: p.id, nom: p.nom })}
                            disabled={!!occupe}
                            className={BOUTON_ICONE}
                            title="Renommer"
                            aria-label={`Renommer ${p.nom}`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void supprimer(p)}
                            disabled={!!occupe}
                            className={`${BOUTON_ICONE} hover:!text-rose-600 hover:!bg-rose-50 dark:hover:!bg-rose-950/40 ${confirmeSupprimer ? "!text-rose-600 !bg-rose-50 dark:!bg-rose-950/40" : ""}`}
                            title="Supprimer"
                            aria-label={`Supprimer ${p.nom}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    {aConfirmer?.id === p.id && (
                      <div
                        role="alert"
                        className={`mx-4 mb-3 flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
                          confirmeSupprimer
                            ? "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200"
                            : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
                        }`}
                      >
                        <span className="flex-1 min-w-[12rem]">
                          {confirmeOuvrir
                            ? "Le fichier en cours n'est pas enregistré : il sera remplacé par ce projet."
                            : "Le projet et ses données seront supprimés définitivement, et son lien de partage cessera de fonctionner."}
                        </span>
                        {confirmeSupprimer && (
                          <button
                            type="button"
                            onClick={() => void supprimer(p)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Supprimer définitivement
                          </button>
                        )}
                        {confirmeOuvrir && (
                          <button
                            type="button"
                            onClick={() => void ouvrir(p)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer"
                          >
                            Ouvrir quand même
                          </button>
                        )}
                        <button type="button" onClick={() => setAConfirmer(null)} className="px-2 py-1.5 font-semibold underline cursor-pointer">
                          Annuler
                        </button>
                      </div>
                    )}

                    {/* Partage : replié, ouvert d'office quand le projet est déjà partagé */}
                    <details className="group border-t border-slate-100 dark:border-slate-800" open={!!p.partage_id || undefined}>
                      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-xs [&::-webkit-details-marker]:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 rounded-b-2xl">
                        <Share2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                        <span className="flex-1 font-semibold text-slate-700 dark:text-slate-300">Partager</span>
                        <span className="text-slate-500 dark:text-slate-400">{p.partage_id ? "Lien actif, lecture seule" : "Vous seul pouvez l'ouvrir"}</span>
                        <ChevronDown className="w-4 h-4 text-slate-500 transition-transform group-open:rotate-180" aria-hidden="true" />
                      </summary>
                      <div className="px-4 pb-4 space-y-3">
                        {p.partage_id ? (
                          <>
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                readOnly
                                value={lienPartage(p)}
                                onFocus={(e) => e.currentTarget.select()}
                                aria-label={`Lien de partage de ${p.nom}`}
                                className={`${CHAMP} flex-1 min-w-0 !text-xs !py-2 font-mono`}
                              />
                              <div className="flex gap-2">
                                <button type="button" onClick={() => void copierLien(p)} className={`${BOUTON_SECONDAIRE} flex-1`}>
                                  {copie === p.id ? <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                                  {copie === p.id ? "Copié" : "Copier"}
                                </button>
                                <button type="button" onClick={() => void basculerPartage(p)} disabled={!!occupe} className={`${BOUTON_SECONDAIRE} flex-1`}>
                                  <Link2Off className="w-3.5 h-3.5" aria-hidden="true" />
                                  Arrêter
                                </button>
                              </div>
                            </div>
                            <PartageReseaux url={lienPartage(p)} nomProjet={p.nom} />
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Toute personne qui a ce lien voit le projet en lecture seule, sans compte, tel qu&apos;à sa dernière mise à jour.
                            </p>
                          </>
                        ) : (
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                            <p className="flex-1 text-xs text-slate-600 dark:text-slate-400">
                              Créez un lien pour montrer ce projet en lecture seule, ou le publier sur WhatsApp, LinkedIn, Facebook…
                            </p>
                            <button type="button" onClick={() => void basculerPartage(p)} disabled={!!occupe} className={BOUTON_SECONDAIRE}>
                              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                              Créer un lien de partage
                            </button>
                          </div>
                        )}
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function Pastille({ couleur, children }: { couleur: "bleu" | "vert"; children: ReactNode }) {
  return (
    <span
      className={`shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
        couleur === "bleu" ? "bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200" : "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300"
      }`}
    >
      {children}
    </span>
  );
}
