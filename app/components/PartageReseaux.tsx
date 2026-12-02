"use client";
// app/components/PartageReseaux.tsx — boutons pour publier le lien d'un projet partagé sur les réseaux sociaux et messageries.
// Couleurs des marques assombries quand il le faut, pour un texte blanc lisible (contraste d'au moins 4,5:1).

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Check, Link2, Mail, MessageCircle, Send, Share2 } from "lucide-react";
import { RESEAUX, lienReseau, texteDePartage, type Reseau } from "../../lib/projets/partageReseaux";

const STYLE: Record<Reseau, { couleur: string; icone: ReactNode }> = {
  whatsapp: { couleur: "bg-[#0e7a3e] hover:bg-[#0b6633]", icone: <MessageCircle className="w-3.5 h-3.5" /> },
  linkedin: { couleur: "bg-[#0A66C2] hover:bg-[#08559f]", icone: <span className="text-[11px] font-black leading-none">in</span> },
  facebook: { couleur: "bg-[#166FE5] hover:bg-[#0f63d1]", icone: <span className="text-[13px] font-black leading-none">f</span> },
  x: { couleur: "bg-black hover:bg-slate-800 dark:ring-1 dark:ring-slate-600", icone: null },
  telegram: { couleur: "bg-[#1d76a8] hover:bg-[#176a94]", icone: <Send className="w-3.5 h-3.5" /> },
  email: { couleur: "bg-slate-600 hover:bg-slate-700", icone: <Mail className="w-3.5 h-3.5" /> },
};

const BOUTON =
  "inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-white rounded-lg transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1";

const ignorer = () => () => {};

type Props = {
  url: string;
  nomProjet: string;
  /** Visiteur d'un lien partagé : texte neutre et bouton « Copier le lien » intégré. */
  visiteur?: boolean;
};

export default function PartageReseaux({ url, nomProjet, visiteur = false }: Props) {
  const texte = texteDePartage(nomProjet, visiteur);
  const [copie, setCopie] = useState<"ok" | "echec" | null>(null);
  // Menu de partage du téléphone (WhatsApp Business, Messenger, SMS…) : proposé seulement là où le navigateur le permet
  const partageNatif = useSyncExternalStore(
    ignorer,
    () => typeof navigator.share === "function",
    () => false,
  );

  async function partagerNatif() {
    try {
      await navigator.share({ title: nomProjet, text: texte, url });
    } catch {
      // Fenêtre fermée par l'utilisateur : rien à signaler
    }
  }

  async function copierLien() {
    try {
      await navigator.clipboard.writeText(url);
      setCopie("ok");
    } catch {
      setCopie("echec");
    }
    setTimeout(() => setCopie(null), 2500);
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Partager sur les réseaux sociaux">
      <span className="text-[11px] text-slate-600 dark:text-slate-400 mr-1">Partager sur :</span>
      {RESEAUX.map(({ id, nom }) => (
        <a
          key={id}
          href={lienReseau(id, url, texte)}
          target={id === "email" ? undefined : "_blank"}
          rel="noopener noreferrer"
          className={`${BOUTON} ${STYLE[id].couleur}`}
          aria-label={`Partager sur ${nom}`}
          title={`Partager sur ${nom}`}
        >
          {STYLE[id].icone}
          {nom}
        </a>
      ))}
      {partageNatif && (
        <button type="button" onClick={() => void partagerNatif()} className={`${BOUTON} bg-blue-600 hover:bg-blue-700`}>
          <Share2 className="w-3.5 h-3.5" />
          Autres applis
        </button>
      )}
      {visiteur && (
        <button
          type="button"
          onClick={() => void copierLien()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800 transition cursor-pointer"
        >
          {copie === "ok" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Link2 className="w-3.5 h-3.5" />}
          {copie === "ok" ? "Lien copié" : copie === "echec" ? "Copie impossible" : "Copier le lien"}
        </button>
      )}
    </div>
  );
}
