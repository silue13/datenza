"use client";

// Parcours de la page Analyse en étapes : un rail numéroté en haut, une étape affichée à la fois.
// Les étapes masquées restent montées (leur état est conservé et les graphiques alimentent le PowerPoint),
// et elles sont toutes imprimées dans le rapport PDF.
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";

import { ETAPES_ANALYSE, type Etape } from "../../lib/analyse/etapes";

export { ETAPES_ANALYSE, type Etape };

export function RailEtapes({
  etapes,
  actif,
  onChoisir,
  indications = {},
}: {
  etapes: Etape[];
  actif: string;
  onChoisir: (id: string) => void;
  /** Petite information propre à chaque étape (« 7 colonnes », « 4 graphiques »…). */
  indications?: Record<string, string | undefined>;
}) {
  const boutons = useRef<(HTMLButtonElement | null)[]>([]);
  const indexActif = Math.max(0, etapes.findIndex((e) => e.id === actif));

  // Flèches gauche/droite, Début, Fin : déplacement d'une étape à l'autre au clavier
  const surTouche = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const cible =
      e.key === "ArrowRight" ? (i + 1) % etapes.length
      : e.key === "ArrowLeft" ? (i - 1 + etapes.length) % etapes.length
      : e.key === "Home" ? 0
      : e.key === "End" ? etapes.length - 1
      : -1;
    if (cible < 0) return;
    e.preventDefault();
    onChoisir(etapes[cible].id);
    boutons.current[cible]?.focus();
  };

  return (
    <nav aria-label="Parcours de l'analyse" className="print:hidden sticky top-0 z-30 -mx-3.5 sm:mx-0 px-3.5 sm:px-0 pt-1 pb-2 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur">
      <div
        role="tablist"
        aria-label="Étapes de l'analyse"
        className="flex items-stretch overflow-x-auto scrollbar-none rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm"
      >
        {etapes.map((etape, i) => {
          const estActif = i === indexActif;
          const estPasse = i < indexActif;
          return (
            <button
              key={etape.id}
              ref={(el) => {
                boutons.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`onglet-${etape.id}`}
              aria-selected={estActif}
              aria-controls={`etape-${etape.id}`}
              tabIndex={estActif ? 0 : -1}
              onClick={() => onChoisir(etape.id)}
              onKeyDown={(e) => surTouche(e, i)}
              className={`group relative flex min-w-[8.5rem] flex-1 items-center gap-2.5 px-3 py-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${
                estActif ? "bg-blue-50/70 dark:bg-blue-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-800/60"
              } ${i > 0 ? "border-l border-slate-100 dark:border-slate-800" : ""}`}
            >
              <span
                aria-hidden="true"
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums transition-colors ${
                  estActif
                    ? "bg-blue-600 text-white shadow-sm shadow-blue-600/30"
                    : estPasse
                      ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {i + 1}
              </span>
              <span className="min-w-0">
                <span className={`block text-[13px] font-semibold leading-tight ${estActif ? "text-blue-800 dark:text-blue-200" : "text-slate-800 dark:text-slate-100"}`}>
                  {etape.titre}
                </span>
                <span className="block truncate text-[11px] leading-tight text-slate-500 dark:text-slate-400">
                  {indications[etape.id] ?? etape.resume}
                </span>
              </span>
              {/* Trait sous l'étape affichée */}
              {estActif && <span aria-hidden="true" className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-blue-600" />}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export function PanneauEtape({
  etape,
  numero,
  actif,
  description,
  precedente,
  suivante,
  onChoisir,
  imprimer = true,
  children,
}: {
  etape: Etape;
  numero: number;
  actif: boolean;
  description: string;
  precedente?: Etape;
  suivante?: Etape;
  onChoisir: (id: string) => void;
  /** Faux : l'étape n'apparaît pas dans le PDF (ex. : l'étape des exports elle-même). */
  imprimer?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      role="tabpanel"
      id={`etape-${etape.id}`}
      aria-labelledby={`onglet-${etape.id}`}
      className={`${actif ? "" : "hidden"} ${imprimer ? "panneau-imprimable print:block" : "print:hidden"} space-y-4 sm:space-y-5 print:space-y-3 print:pt-4`}
    >
      {/* Pas de <header> : la feuille d'impression masque les en-têtes, et ce titre doit figurer dans le PDF */}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <span className="text-blue-600 dark:text-blue-400 tabular-nums">{numero}.</span> {etape.titre}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-2xl">{description}</p>
        </div>
      </div>

      {children}

      {(precedente || suivante) && (
        <div className="print:hidden flex items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 pt-4">
          {precedente ? (
            <button
              type="button"
              onClick={() => onChoisir(precedente.id)}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white transition cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              {precedente.titre}
            </button>
          ) : (
            <span />
          )}
          {suivante && (
            <button
              type="button"
              onClick={() => onChoisir(suivante.id)}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 transition cursor-pointer"
            >
              Étape suivante : {suivante.titre}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </section>
  );
}
