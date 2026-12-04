"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAppareil } from "../hooks/useAppareil";
import {
  Check,
  CheckCircle2,
  Database,
  Download,
  Info,
  Laptop,
  Monitor,
  Moon,
  Palette,
  Share,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import { appliquerTheme, enregistrerFournisseur, enregistrerTheme, lireFournisseur, lireTheme, type Theme } from "../../lib/prefs";
import { TELECHARGEMENTS, VERSION_APPLICATION } from "../../lib/telechargements";
import { useData } from "../context/DataContext";

const THEMES: { id: Theme; nom: string; aide: string; Icone: LucideIcon }[] = [
  { id: "clair", nom: "Clair", aide: "Fond blanc, idéal en plein jour", Icone: Sun },
  { id: "sombre", nom: "Sombre", aide: "Fond sombre, moins de lumière", Icone: Moon },
  { id: "systeme", nom: "Comme l'appareil", aide: "Suit le réglage clair ou sombre de votre appareil", Icone: Monitor },
];

type Plateforme = "android" | "ios" | "windows" | "mac";
const PLATEFORMES: { id: Plateforme; nom: string; detail: string; Icone: LucideIcon }[] = [
  { id: "android", nom: "Android", detail: "Application à installer (.apk)", Icone: Smartphone },
  { id: "ios", nom: "iPhone et iPad", detail: "Ajout à l'écran d'accueil depuis Safari", Icone: Smartphone },
  { id: "windows", nom: "Windows", detail: "Programme d'installation (.msi)", Icone: Monitor },
  { id: "mac", nom: "macOS", detail: "Image disque (.dmg)", Icone: Laptop },
];

const CARTE = "rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900";
const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-slate-900";

/** Mini-tableau de bord qui montre à quoi ressemblera le thème. */
function Apercu({ id }: { id: Theme }) {
  const fond = id === "clair" ? "bg-white" : id === "sombre" ? "bg-slate-900" : "bg-gradient-to-r from-white from-50% to-slate-900 to-50%";
  return (
    <div aria-hidden="true" className={`flex h-20 w-full gap-2 overflow-hidden rounded-lg border border-slate-200 p-2.5 dark:border-slate-700 ${fond}`}>
      <div className="flex w-5 flex-col gap-1.5 rounded bg-slate-800 p-1">
        <div className="h-1 rounded bg-blue-400" />
        <div className="h-1 rounded bg-white/50" />
        <div className="h-1 rounded bg-white/50" />
      </div>
      <div className="flex flex-1 flex-col gap-2">
        <div className="h-1.5 w-2/5 rounded bg-slate-400/70" />
        <div className="flex flex-1 items-end gap-1.5">
          {[40, 70, 55, 90].map((h, i) => (
            <div key={i} className="flex-1 rounded-sm bg-blue-500/70" style={{ height: `${h}%` }} />
          ))}
        </div>
      </div>
    </div>
  );
}

function TitreSection({ id, Icone, titre, detail }: { id: string; Icone: LucideIcon; titre: string; detail: string }) {
  return (
    <div className="min-w-0">
      <h2 id={id} className="flex items-center gap-2 text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
        <Icone className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
        {titre}
      </h2>
      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{detail}</p>
    </div>
  );
}

export default function ParametresPage() {
  const [theme, setTheme] = useState<Theme>(() => (typeof window === "undefined" ? "systeme" : lireTheme()));
  const [confirme, setConfirme] = useState<"theme" | "ia" | null>(null);
  const { systeme: plateforme, autonome: dejaInstallee } = useAppareil();
  const [afficherGuideIos, setAfficherGuideIos] = useState(false);
  const { nomFichier, aDesDonnees, supprimerDonnees } = useData();
  const [confirmerSuppression, setConfirmerSuppression] = useState(false);
  const [donneesEffacees, setDonneesEffacees] = useState(false);

  // Moteur de l'assistant IA préféré (même réglage que dans la page Assistant IA)
  const [moteurs, setMoteurs] = useState<{ id: string; nom: string }[]>([]);
  const [moteur, setMoteur] = useState<string>(() => (typeof window === "undefined" ? "auto" : lireFournisseur()));
  useEffect(() => {
    fetch("/api/ai")
      .then((r) => r.json())
      .then((d: { fournisseurs?: { id: string; nom: string }[] }) => setMoteurs(d.fournisseurs ?? []))
      .catch(() => {});
  }, []);
  const moteurValide = moteur === "auto" || moteurs.some((m) => m.id === moteur) ? moteur : "auto";

  const signaler = (quoi: "theme" | "ia") => {
    setConfirme(quoi);
    setTimeout(() => setConfirme((c) => (c === quoi ? null : c)), 2500);
  };

  function choisirTheme(t: Theme) {
    setTheme(t);
    appliquerTheme(t);
    enregistrerTheme(t);
    signaler("theme");
  }

  // L'appareil utilisé en premier, puis les autres
  const plateformes = [...PLATEFORMES].sort((a, b) => Number(b.id === plateforme) - Number(a.id === plateforme));

  return (
    <div className="mx-auto conteneur-page space-y-5 sm:space-y-6 pb-16 font-sans">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Paramètres</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">Affichage, assistant IA, installation de l&apos;application et données gardées sur cet appareil.</p>
      </div>

      {/* APPARENCE */}
      <section aria-labelledby="titre-apparence" className={`${CARTE} space-y-4`}>
        <div className="flex items-start justify-between gap-4">
          <TitreSection id="titre-apparence" Icone={Palette} titre="Apparence" detail="Le thème s'applique tout de suite et reste enregistré sur cet appareil." />
          <Confirmation visible={confirme === "theme"} />
        </div>
        <div role="radiogroup" aria-labelledby="titre-apparence" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {THEMES.map(({ id, nom, aide, Icone }) => {
            const actif = theme === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={actif}
                onClick={() => choisirTheme(id)}
                className={`flex sm:block items-center gap-3 rounded-xl border p-3 text-left transition cursor-pointer ${FOCUS} ${
                  actif
                    ? "border-blue-600 bg-blue-50/60 ring-1 ring-blue-600 dark:bg-blue-950/30"
                    : "border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:border-slate-600 dark:hover:bg-slate-800/50"
                }`}
              >
                <div className="w-24 shrink-0 sm:w-full">
                  <Apercu id={id} />
                </div>
                <div className="min-w-0 flex-1 sm:mt-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                      <Icone className="h-4 w-4" aria-hidden="true" />
                      {nom}
                    </span>
                    {actif && <Check className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />}
                  </div>
                  <p className="mt-0.5 text-xs leading-snug text-slate-500 dark:text-slate-400">{aide}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6 items-start">
        {/* ASSISTANT IA */}
        <section aria-labelledby="titre-ia" className={`${CARTE} space-y-3`}>
          <div className="flex items-start justify-between gap-4">
            <TitreSection id="titre-ia" Icone={Sparkles} titre="Assistant IA" detail="Le moteur utilisé par défaut pour répondre à vos questions." />
            <Confirmation visible={confirme === "ia"} />
          </div>
          <div className="space-y-1">
            <label htmlFor="moteur-prefere" className="block text-xs text-slate-600 dark:text-slate-400">
              Moteur d&apos;intelligence artificielle
            </label>
            <select
              id="moteur-prefere"
              value={moteurValide}
              onChange={(e) => {
                setMoteur(e.target.value);
                enregistrerFournisseur(e.target.value);
                signaler("ia");
              }}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-sm text-slate-800 dark:text-slate-100"
            >
              <option value="auto">Automatique (recommandé)</option>
              {moteurs.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nom}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              « Automatique » choisit un moteur disponible et passe au suivant si l&apos;un d&apos;eux ne répond pas. Vous pouvez aussi le changer dans la page{" "}
              <Link href="/assistant-ia" className="font-semibold text-blue-700 dark:text-blue-400 hover:underline">
                Assistant IA
              </Link>
              .
            </p>
          </div>
        </section>

        {/* DONNÉES DE CET APPAREIL */}
        <section aria-labelledby="titre-donnees" className={`${CARTE} space-y-3`}>
          <TitreSection id="titre-donnees" Icone={Database} titre="Données de cet appareil" detail="Ce qui reste dans ce navigateur entre deux visites." />
          <p className="text-sm text-slate-700 dark:text-slate-300">
            {aDesDonnees ? (
              <>
                Le fichier <strong className="font-semibold">«&nbsp;{nomFichier || "importé"}&nbsp;»</strong>, avec ses filtres et ses graphiques, est gardé dans ce navigateur
                pour que vous le retrouviez à votre prochaine visite.
              </>
            ) : donneesEffacees ? (
              "Les données de ce navigateur ont été effacées."
            ) : (
              "Aucun fichier n'est gardé dans ce navigateur pour le moment."
            )}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Rien n&apos;est envoyé en ligne, sauf si vous enregistrez un projet dans votre compte. Effacer ici ne supprime pas vos{" "}
            <Link href="/projets" className="font-semibold text-blue-700 dark:text-blue-400 hover:underline">
              projets enregistrés
            </Link>
            .
          </p>
          {aDesDonnees &&
            (confirmerSuppression ? (
              <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
                <span className="flex-1 min-w-[10rem]">Effacer le fichier en cours et ses réglages de ce navigateur ?</span>
                <button
                  type="button"
                  onClick={() => {
                    supprimerDonnees();
                    setConfirmerSuppression(false);
                    setDonneesEffacees(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Effacer
                </button>
                <button type="button" onClick={() => setConfirmerSuppression(false)} className="px-2 py-1.5 text-xs font-semibold underline cursor-pointer">
                  Annuler
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmerSuppression(true)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:border-rose-300 hover:text-rose-700 dark:hover:text-rose-400 transition cursor-pointer"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                Effacer les données de ce navigateur
              </button>
            ))}
        </section>
      </div>

      {/* INSTALLATION */}
      <section aria-labelledby="titre-installation" className={`${CARTE} space-y-4`}>
        <TitreSection
          id="titre-installation"
          Icone={Download}
          titre="Installer l'application"
          detail="DATENZA s'ouvre alors d'un clic, comme une application, sans passer par le navigateur."
        />
        {dejaInstallee && (
          <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            DATENZA est déjà installée sur cet appareil.
          </p>
        )}
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {plateformes.map(({ id, nom, detail, Icone }) => {
            const courant = id === plateforme;
            const classe = `flex items-center gap-3 rounded-xl border p-3 text-left transition cursor-pointer ${FOCUS} ${
              courant
                ? "border-blue-600 bg-blue-50/60 dark:bg-blue-950/30 hover:bg-blue-50 dark:hover:bg-blue-950/50"
                : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50"
            }`;
            const contenu = (
              <>
                <span
                  aria-hidden="true"
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                    courant ? "bg-blue-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  <Icone className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    {nom}
                    {courant && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200">Votre appareil</span>
                    )}
                  </span>
                  <span className={`block text-xs ${courant ? "text-slate-600 dark:text-slate-300" : "text-slate-500 dark:text-slate-400"}`}>{detail}</span>
                </span>
                <Download className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              </>
            );
            return (
              <li key={id}>
                {id === "ios" ? (
                  <button type="button" onClick={() => setAfficherGuideIos(true)} className={`w-full ${classe}`}>
                    {contenu}
                  </button>
                ) : (
                  <a href={TELECHARGEMENTS[id].href} download={TELECHARGEMENTS[id].nomFichier} target="_blank" rel="noopener noreferrer" className={classe}>
                    {contenu}
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* À PROPOS */}
      <section aria-labelledby="titre-apropos" className={`${CARTE} flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
        <TitreSection id="titre-apropos" Icone={Info} titre="À propos" detail={`DATENZA, version ${VERSION_APPLICATION.nom}`} />
        <Link href="/compte" className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition">
          Mon compte
        </Link>
      </section>

      {afficherGuideIos && <GuideIos onFermer={() => setAfficherGuideIos(false)} />}
    </div>
  );
}

function Confirmation({ visible }: { visible: boolean }) {
  return (
    <p aria-live="polite" className="h-5 shrink-0 text-xs font-medium text-emerald-700 dark:text-emerald-400">
      {visible && (
        <span className="flex items-center gap-1">
          <Check className="h-4 w-4" aria-hidden="true" /> Enregistré
        </span>
      )}
    </p>
  );
}

/** Instructions d'ajout à l'écran d'accueil avec Safari (iPhone et iPad). Échap ou un clic à côté la ferme. */
function GuideIos({ onFermer }: { onFermer: () => void }) {
  const bouton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    bouton.current?.focus();
    const surTouche = (e: KeyboardEvent) => e.key === "Escape" && onFermer();
    window.addEventListener("keydown", surTouche);
    return () => window.removeEventListener("keydown", surTouche);
  }, [onFermer]);

  const etape = (n: number) => (
    <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
      {n}
    </span>
  );

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-950/70 p-4 pb-[calc(env(safe-area-inset-bottom)+5.5rem)] sm:pb-4 backdrop-blur-xs" onClick={onFermer}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titre-guide-ios"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        <button
          type="button"
          onClick={onFermer}
          className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
          aria-label="Fermer"
        >
          <X className="h-4 w-4" />
        </button>
        <h3 id="titre-guide-ios" className="text-base font-bold text-slate-900 dark:text-white pr-8">
          Installer sur iPhone ou iPad
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">Trois gestes, depuis Safari.</p>
        <ol className="mt-4 space-y-3 text-sm text-slate-700 dark:text-slate-300">
          <li className="flex items-start gap-3">
            {etape(1)}
            <span>
              Ouvrez cette page dans <strong>Safari</strong>.
            </span>
          </li>
          <li className="flex items-start gap-3">
            {etape(2)}
            <span>
              Touchez le bouton{" "}
              <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                <Share className="h-3 w-3" aria-hidden="true" /> Partager
              </span>{" "}
              en bas de l&apos;écran.
            </span>
          </li>
          <li className="flex items-start gap-3">
            {etape(3)}
            <span>
              Choisissez <strong>« Sur l&apos;écran d&apos;accueil »</strong>, puis touchez <strong>Ajouter</strong>.
            </span>
          </li>
        </ol>
        <button
          ref={bouton}
          type="button"
          onClick={onFermer}
          className="mt-5 w-full rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 cursor-pointer"
        >
          J&apos;ai compris
        </button>
      </div>
    </div>
  );
}
