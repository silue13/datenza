"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  FolderOpen,
  Key,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { createClient } from "../../lib/supabase/client";

type Mode = "connexion" | "inscription" | "oubli";
type Retour = { type: "ok" | "erreur"; texte: string } | null;

const CHAMP =
  "w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500";
const BOUTON =
  "w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl shadow-xs transition cursor-pointer disabled:cursor-not-allowed";
const BOUTON_SECONDAIRE =
  "w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer";
const LONGUEUR_MIN = 8;

/** Messages de Supabase (en anglais) traduits pour l'utilisateur. */
function traduire(message: string): string {
  if (/invalid login credentials/i.test(message)) return "E-mail ou mot de passe incorrect.";
  if (/email not confirmed/i.test(message)) return "Confirmez d'abord votre adresse : ouvrez le lien reçu par e-mail.";
  if (/already registered|already been registered/i.test(message)) return "Un compte existe déjà avec cette adresse. Connectez-vous.";
  if (/rate limit|too many|only request this after/i.test(message)) return "Trop de tentatives. Patientez une minute avant de réessayer.";
  if (/password should be|weak password/i.test(message)) return `Mot de passe trop faible : ${LONGUEUR_MIN} caractères au minimum.`;
  if (/different from the old/i.test(message)) return "Le nouveau mot de passe doit être différent de l'ancien.";
  if (/unable to validate email|invalid email|email address .* invalid/i.test(message)) return "Cette adresse e-mail n'est pas valide.";
  if (/failed to fetch|network/i.test(message)) return "Connexion Internet indisponible. Réessayez dans un instant.";
  // Erreurs de configuration du projet Supabase, pas de la saisie : on le dit pour ne pas faire chercher l'utilisateur
  if (/database error saving new user/i.test(message)) return "La création de compte est momentanément indisponible (erreur de configuration du serveur). Réessayez plus tard.";
  if (/error sending (confirmation|recovery|magic link)? ?(e-?mail|mail)/i.test(message)) return "L'e-mail de confirmation n'a pas pu être envoyé. Réessayez dans quelques minutes.";
  return message;
}

function Message({ retour }: { retour: Retour }) {
  if (!retour) return null;
  return (
    <div
      role={retour.type === "erreur" ? "alert" : "status"}
      className={`flex items-start gap-2 text-sm rounded-xl px-3 py-2.5 border ${
        retour.type === "erreur"
          ? "bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200"
          : "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200"
      }`}
    >
      {retour.type === "erreur" ? <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" /> : <Check className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />}
      <span>{retour.texte}</span>
    </div>
  );
}

function Carte({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4 ${className}`}>{children}</div>;
}

function TitreCarte({ Icone, titre, detail }: { Icone: LucideIcon; titre: string; detail?: string }) {
  return (
    <div>
      <h2 className="flex items-center gap-2 text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
        <Icone className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
        {titre}
      </h2>
      {detail && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{detail}</p>}
    </div>
  );
}

/** Champ mot de passe avec bouton « Afficher » et rappel de la longueur minimale. */
function ChampMotDePasse({
  id,
  libelle,
  valeur,
  onChange,
  nouveau,
}: {
  id: string;
  libelle: string;
  valeur: string;
  onChange: (v: string) => void;
  nouveau: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const assez = valeur.length >= LONGUEUR_MIN;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-medium text-slate-600 dark:text-slate-400">
        {libelle}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={nouveau ? "new-password" : "current-password"}
          value={valeur}
          onChange={(e) => onChange(e.target.value)}
          className={`${CHAMP} pr-11`}
          minLength={LONGUEUR_MIN}
          aria-describedby={nouveau ? `${id}-aide` : undefined}
          required
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
          aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
          aria-pressed={visible}
        >
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
      {nouveau && (
        <p id={`${id}-aide`} className={`flex items-center gap-1 text-xs ${assez ? "text-emerald-700 dark:text-emerald-400" : "text-slate-500 dark:text-slate-400"}`}>
          {assez && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
          {LONGUEUR_MIN} caractères au minimum{valeur.length > 0 && !assez ? ` (encore ${LONGUEUR_MIN - valeur.length})` : ""}
        </p>
      )}
    </div>
  );
}

function ChangerMotDePasse({ titre, detail, apresSucces }: { titre: string; detail?: string; apresSucces?: () => void }) {
  const [motDePasse, setMotDePasse] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [retour, setRetour] = useState<Retour>(null);

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (motDePasse.length < LONGUEUR_MIN) {
      setRetour({ type: "erreur", texte: `Le mot de passe doit contenir au moins ${LONGUEUR_MIN} caractères.` });
      return;
    }
    setEnvoi(true);
    setRetour(null);
    const { error } = await createClient().auth.updateUser({ password: motDePasse });
    setEnvoi(false);
    if (error) {
      setRetour({ type: "erreur", texte: traduire(error.message) });
      return;
    }
    setMotDePasse("");
    setRetour({ type: "ok", texte: "Mot de passe modifié." });
    apresSucces?.();
  }

  return (
    <form onSubmit={valider} className="space-y-3">
      <TitreCarte Icone={Key} titre={titre} detail={detail} />
      <ChampMotDePasse id="nouveau-mot-de-passe" libelle="Nouveau mot de passe" valeur={motDePasse} onChange={setMotDePasse} nouveau />
      <Message retour={retour} />
      <button type="submit" disabled={envoi} className={BOUTON}>
        {envoi && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
        {envoi ? "Enregistrement…" : "Enregistrer le mot de passe"}
      </button>
    </form>
  );
}

const AVANTAGES: { Icone: LucideIcon; titre: string; texte: string }[] = [
  { Icone: FolderOpen, titre: "Vos projets en ligne", texte: "Enregistrez un fichier avec ses filtres et ses graphiques, rouvrez-le sur un autre appareil." },
  { Icone: Share2, titre: "Partage par lien", texte: "Montrez une analyse en lecture seule, ou publiez-la sur WhatsApp ou LinkedIn." },
  { Icone: Sparkles, titre: "Assistant IA", texte: "Posez vos questions sur vos données, en français." },
];

export default function ComptePage() {
  const { utilisateur, chargement, configure, recuperation, terminerRecuperation, deconnecter } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("connexion");
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [retour, setRetour] = useState<Retour>(null);

  function changerMode(m: Mode) {
    setMode(m);
    setRetour(null);
  }

  async function valider(e: FormEvent) {
    e.preventDefault();
    const adresse = email.trim().toLowerCase();
    if (!adresse) return;
    if (mode !== "oubli" && motDePasse.length < LONGUEUR_MIN) {
      setRetour({ type: "erreur", texte: `Le mot de passe doit contenir au moins ${LONGUEUR_MIN} caractères.` });
      return;
    }
    setEnvoi(true);
    setRetour(null);
    try {
      const auth = createClient().auth;
      const retourSite = `${window.location.origin}/compte`;
      if (mode === "connexion") {
        const { error } = await auth.signInWithPassword({ email: adresse, password: motDePasse });
        if (error) throw error;
        router.push("/projets");
      } else if (mode === "inscription") {
        const { data, error } = await auth.signUp({ email: adresse, password: motDePasse, options: { emailRedirectTo: retourSite } });
        if (error) throw error;
        // Supabase répond sans erreur pour une adresse déjà inscrite (pour ne pas révéler les comptes) : aucune identité créée
        if (data.user && data.user.identities && data.user.identities.length === 0) {
          setRetour({ type: "erreur", texte: "Un compte existe déjà avec cette adresse. Connectez-vous." });
        } else if (data.session) {
          router.push("/projets");
        } else {
          setRetour({ type: "ok", texte: `Compte créé. Ouvrez le lien de confirmation envoyé à ${adresse}, puis connectez-vous.` });
          setMode("connexion");
          setMotDePasse("");
        }
      } else {
        const { error } = await auth.resetPasswordForEmail(adresse, { redirectTo: retourSite });
        if (error) throw error;
        setRetour({ type: "ok", texte: `Si un compte existe pour ${adresse}, un lien de réinitialisation vient d'être envoyé.` });
      }
    } catch (err) {
      setRetour({ type: "erreur", texte: traduire(err instanceof Error ? err.message : "Une erreur est survenue.") });
    } finally {
      setEnvoi(false);
    }
  }

  const enTete = (titre: string, texte: string) => (
    <div className="space-y-1">
      <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">{titre}</h1>
      <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">{texte}</p>
    </div>
  );
  const CONTENEUR = "conteneur-page mx-auto space-y-5 sm:space-y-6 pb-16 font-sans";

  if (!configure) {
    return (
      <div className={CONTENEUR}>
        {enTete("Mon compte", "Un compte permet d'enregistrer vos projets en ligne et de les partager par lien.")}
        <Carte className="max-w-xl">
          <p className="text-sm text-slate-700 dark:text-slate-300">
            Les comptes ne sont pas encore activés sur cette installation. Vous pouvez continuer à utiliser DATENZA : vos fichiers restent dans ce navigateur.
          </p>
        </Carte>
      </div>
    );
  }

  if (chargement) {
    return (
      <div className={CONTENEUR}>
        {enTete("Mon compte", "Chargement de votre session…")}
        <Carte className="max-w-xl flex items-center justify-center gap-2 py-10 text-sm text-slate-600 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          Chargement de votre session…
        </Carte>
      </div>
    );
  }

  if (utilisateur) {
    if (recuperation) {
      return (
        <div className={CONTENEUR}>
          {enTete("Nouveau mot de passe", "Vous avez demandé à réinitialiser votre mot de passe : choisissez-en un nouveau.")}
          <Carte className="max-w-xl">
            <ChangerMotDePasse titre="Choisissez un nouveau mot de passe" apresSucces={terminerRecuperation} />
          </Carte>
        </div>
      );
    }
    const initiale = (utilisateur.email ?? "?").charAt(0).toUpperCase();
    const depuis = utilisateur.created_at ? new Date(utilisateur.created_at) : null;
    return (
      <div className={CONTENEUR}>
        {enTete("Mon compte", "Vos projets enregistrés en ligne, votre mot de passe et votre session.")}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          <Carte>
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-600 text-lg font-bold text-white">
                {initiale}
              </span>
              <div className="min-w-0">
                <p className="text-xs text-slate-500 dark:text-slate-400">Connecté en tant que</p>
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{utilisateur.email}</p>
                {depuis && !isNaN(depuis.getTime()) && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">Compte créé le {depuis.toLocaleDateString("fr-FR", { dateStyle: "long" })}</p>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Link href="/projets" className={BOUTON}>
                <FolderOpen className="w-4 h-4" aria-hidden="true" />
                Mes projets
              </Link>
              <button type="button" onClick={() => void deconnecter()} className={BOUTON_SECONDAIRE}>
                <LogOut className="w-4 h-4" aria-hidden="true" />
                Se déconnecter
              </button>
            </div>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
              {[
                { href: "/assistant-ia", Icone: Sparkles, titre: "Assistant IA", texte: "Posez vos questions sur vos données" },
                { href: "/parametres", Icone: Settings, titre: "Paramètres", texte: "Thème, moteur IA, installation" },
              ].map(({ href, Icone, titre, texte }) => (
                <li key={href}>
                  <Link href={href} className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition rounded-xl">
                    <Icone className="w-4 h-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">{titre}</span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">{texte}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </Carte>
          <Carte>
            <ChangerMotDePasse titre="Changer de mot de passe" detail="Il servira à votre prochaine connexion, sur tous vos appareils." />
          </Carte>
        </div>
      </div>
    );
  }

  const titres: Record<Mode, [string, string]> = {
    connexion: ["Se connecter", "Retrouvez vos projets enregistrés et l'assistant IA."],
    inscription: ["Créer un compte", "Gratuit : il suffit d'une adresse e-mail et d'un mot de passe."],
    oubli: ["Mot de passe oublié", "Recevez par e-mail un lien pour choisir un nouveau mot de passe."],
  };

  return (
    <div className={CONTENEUR}>
      {enTete(...titres[mode])}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 items-start">
        <Carte className="lg:col-span-3">
          {mode !== "oubli" && (
            <div role="tablist" aria-label="Connexion ou création de compte" className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-sm font-semibold">
              {(["connexion", "inscription"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => changerMode(m)}
                  className={`py-2 rounded-lg transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    mode === m ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                >
                  {m === "connexion" ? "Se connecter" : "Créer un compte"}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={valider} className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="email" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Adresse e-mail
              </label>
              <input id="email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} className={CHAMP} placeholder="nom@exemple.com" required />
            </div>
            {mode !== "oubli" && (
              <ChampMotDePasse id="mot-de-passe" libelle="Mot de passe" valeur={motDePasse} onChange={setMotDePasse} nouveau={mode === "inscription"} />
            )}
            {mode === "connexion" && (
              <div className="text-right -mt-1">
                <button type="button" onClick={() => changerMode("oubli")} className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer">
                  Mot de passe oublié ?
                </button>
              </div>
            )}
            <Message retour={retour} />
            <button type="submit" disabled={envoi} className={BOUTON}>
              {envoi ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : mode === "oubli" ? <Mail className="w-4 h-4" aria-hidden="true" /> : mode === "inscription" ? <UserPlus className="w-4 h-4" aria-hidden="true" /> : <LogIn className="w-4 h-4" aria-hidden="true" />}
              {envoi ? "Un instant…" : mode === "connexion" ? "Se connecter" : mode === "inscription" ? "Créer mon compte" : "Recevoir le lien"}
            </button>
          </form>

          {mode === "oubli" && (
            <button type="button" onClick={() => changerMode("connexion")} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer">
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Retour à la connexion
            </button>
          )}
        </Carte>

        <aside className="lg:col-span-2 space-y-3" aria-label="Pourquoi créer un compte">
          <Carte>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Ce qu&apos;un compte vous apporte</h2>
            <ul className="space-y-3">
              {AVANTAGES.map(({ Icone, titre, texte }) => (
                <li key={titre} className="flex items-start gap-3">
                  <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400">
                    <Icone className="w-4 h-4" />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">{titre}</span>
                    <span className="block text-xs text-slate-600 dark:text-slate-400">{texte}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Carte>
          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 p-4 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0 text-emerald-800 dark:text-emerald-300" aria-hidden="true" />
            <p className="text-xs text-emerald-900 dark:text-emerald-200">
              Sans compte, vos fichiers restent dans ce navigateur. Ils ne partent en ligne que si vous enregistrez un projet, et vous seul y avez accès tant que vous ne le partagez pas.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
