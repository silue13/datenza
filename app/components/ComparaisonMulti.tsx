"use client";
// app/components/ComparaisonMulti.tsx — réglages de la comparaison ligne à ligne de plusieurs fichiers.

import { ArrowDown, ArrowUp } from "lucide-react";
import type { FichierEntree } from "../../lib/analyse/fusion";
import ColonnesACocher from "./ColonnesACocher";

type PropsReglages = {
  fichiers: FichierEntree[];
  /** Ordre des fichiers (indices dans `fichiers`), par exemple chronologique. */
  ordre: number[];
  onOrdre: (ordre: number[]) => void;
  cles: string[];
  onCle: (indexFichier: number, cle: string) => void;
  colonnes: string[];
  colonnesExclues: string[];
  onBasculerColonne: (colonne: string) => void;
};

export function ReglagesComparaisonMulti({ fichiers, ordre, onOrdre, cles, onCle, colonnes, colonnesExclues, onBasculerColonne }: PropsReglages) {
  const deplacer = (pos: number, sens: -1 | 1) => {
    const n = [...ordre];
    const cible = pos + sens;
    if (cible < 0 || cible >= n.length) return;
    [n[pos], n[cible]] = [n[cible], n[pos]];
    onOrdre(n);
  };
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">Ordre des fichiers et colonne qui identifie chaque ligne</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Mettez les fichiers dans l&apos;ordre (par exemple janvier, février, mars) : « apparue » et « disparue » se lisent dans cet ordre. Les colonnes
            proposées viennent des valeurs communes aux fichiers ; vérifiez-les.
          </p>
        </div>
        <ol className="rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
          {ordre.map((iF, pos) => (
            <li key={iF} className="flex flex-wrap sm:flex-nowrap items-center gap-2 px-3 py-2">
              <span
                aria-hidden="true"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-100 dark:bg-blue-950 text-[11px] font-bold tabular-nums text-blue-700 dark:text-blue-300"
              >
                {pos + 1}
              </span>
              <span className="flex-1 min-w-0 truncate text-sm font-medium text-slate-800 dark:text-slate-200" title={fichiers[iF].nom}>
                {fichiers[iF].nom}
              </span>
              <select
                value={cles[pos] ?? ""}
                onChange={(e) => onCle(iF, e.target.value)}
                aria-label={`Colonne qui identifie chaque ligne dans ${fichiers[iF].nom}`}
                className="w-full sm:w-52 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-sm text-slate-800 dark:text-slate-100 truncate"
              >
                {fichiers[iF].entetes.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
              <span className="flex shrink-0">
                <button
                  type="button"
                  onClick={() => deplacer(pos, -1)}
                  disabled={pos === 0}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                  aria-label={`Monter ${fichiers[iF].nom}`}
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => deplacer(pos, 1)}
                  disabled={pos === ordre.length - 1}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                  aria-label={`Descendre ${fichiers[iF].nom}`}
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
              </span>
            </li>
          ))}
        </ol>
      </div>
      <ColonnesACocher
        colonnes={colonnes}
        colonnesExclues={colonnesExclues}
        onBasculer={onBasculerColonne}
        vide="Aucune colonne n'est rapprochée entre les fichiers : seules les présences et absences seront comparées. Indiquez les colonnes qui se correspondent dans « Correspondance des colonnes » ci-dessous."
      />
    </div>
  );
}
