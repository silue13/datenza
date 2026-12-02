"use client";
// app/components/CorrespondanceColonnes.tsx — tableau de correspondance des colonnes entre un fichier de référence et les autres.

import { ChevronDown, Link2 } from "lucide-react";
import type { FichierEntree } from "../../lib/analyse/fusion";

type Props = {
  reference: FichierEntree;
  /** Colonnes de la référence à ne pas proposer (sa colonne clé, par exemple). */
  exclusRef: string[];
  autres: { index: number; fichier: FichierEntree; exclus: string[] }[];
  /** Pour chaque fichier (par index) : colonne de référence -> colonne retenue dans ce fichier (null = aucune). */
  correspondances: Record<number, Record<string, string | null>>;
  onChange: (indexFichier: number, colonneRef: string, colonne: string | null) => void;
};

const normal = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

export default function CorrespondanceColonnes({ reference, exclusRef, autres, correspondances, onChange }: Props) {
  const colonnesRef = reference.entetes.filter((c) => c !== "Fichier Source" && !exclusRef.includes(c));
  let nbRapprochees = 0;
  let nbRenommees = 0;
  for (const a of autres) {
    for (const c of colonnesRef) {
      const v = correspondances[a.index]?.[c];
      if (!v) continue;
      nbRapprochees++;
      if (normal(v) !== normal(c)) nbRenommees++;
    }
  }

  return (
    <details className="group rounded-xl border border-slate-200 dark:border-slate-800">
      <summary className="flex cursor-pointer list-none items-start gap-2.5 px-3.5 py-2.5 [&::-webkit-details-marker]:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 rounded-xl">
        <Link2 className="w-4 h-4 mt-0.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">Correspondance des colonnes</span>
          <span className="block text-xs text-slate-500 dark:text-slate-400">
            {nbRapprochees} colonne{nbRapprochees > 1 ? "s" : ""} rapprochée{nbRapprochees > 1 ? "s" : ""} automatiquement
            {nbRenommees ? `, dont ${nbRenommees} sous un autre nom (par exemple « CA » et « Chiffre d'affaires »)` : ""}. À vérifier si des colonnes
            identiques portent des noms différents.
          </span>
        </span>
        <ChevronDown className="w-4 h-4 mt-0.5 text-slate-500 transition-transform group-open:rotate-180 shrink-0" aria-hidden="true" />
      </summary>

      <div className="px-3.5 pb-3.5 space-y-2">
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="text-left text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <th scope="col" className="py-2 pr-3 font-semibold whitespace-nowrap">
                  {reference.nom} (référence)
                </th>
                {autres.map((a) => (
                  <th key={a.index} scope="col" className="py-2 pr-3 font-semibold whitespace-nowrap">
                    {a.fichier.nom}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {colonnesRef.map((c) => (
                <tr key={c} className="border-b border-slate-100 dark:border-slate-800/60">
                  <th scope="row" className="py-1.5 pr-3 text-left font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap">
                    {c}
                  </th>
                  {autres.map((a) => {
                    const v = correspondances[a.index]?.[c] ?? null;
                    const renommee = !!v && normal(v) !== normal(c);
                    // Une colonne déjà rattachée à une autre colonne de référence n'est plus proposée
                    const prises = new Set(
                      Object.entries(correspondances[a.index] ?? {})
                        .filter(([cr, col]) => cr !== c && col)
                        .map(([, col]) => col as string)
                    );
                    return (
                      <td key={a.index} className="py-1 pr-3">
                        <select
                          value={v ?? ""}
                          onChange={(e) => onChange(a.index, c, e.target.value || null)}
                          aria-label={`Colonne de ${a.fichier.nom} correspondant à ${c}`}
                          className={`w-full min-w-[9rem] max-w-[14rem] rounded-lg border px-2 py-1 text-xs ${
                            renommee
                              ? "border-blue-300 bg-blue-50 text-blue-900 font-semibold dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-100"
                              : v
                                ? "border-slate-200 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                                : "border-dashed border-slate-300 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
                          }`}
                        >
                          <option value="">Aucune</option>
                          {a.fichier.entetes
                            .filter((h) => h !== "Fichier Source" && !a.exclus.includes(h) && !prises.has(h))
                            .map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                        </select>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Pendant l&apos;opération, les colonnes rapprochées prennent le nom de la colonne de référence (sur fond bleu : nom différent). La colonne qui identifie
          chaque ligne se règle au-dessus.
        </p>
      </div>
    </details>
  );
}
