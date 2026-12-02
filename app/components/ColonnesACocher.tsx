"use client";
// app/components/ColonnesACocher.tsx — choix des colonnes à comparer (toutes cochées par défaut).

type Props = {
  colonnes: string[];
  colonnesExclues: string[];
  onBasculer: (colonne: string) => void;
  /** Message affiché quand aucune colonne n'est comparable. */
  vide: string;
  aide?: string;
};

export default function ColonnesACocher({ colonnes, colonnesExclues, onBasculer, vide, aide }: Props) {
  const nbCochees = colonnes.filter((c) => !colonnesExclues.includes(c)).length;
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-slate-800 dark:text-slate-200">
        Colonnes à comparer
        {colonnes.length > 0 && (
          <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
            {nbCochees} sur {colonnes.length}
          </span>
        )}
      </legend>
      {colonnes.length === 0 ? (
        <p className="text-xs text-amber-800 dark:text-amber-300 px-3 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/60">{vide}</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5">
            {colonnes.map((c) => {
              const coche = !colonnesExclues.includes(c);
              return (
                <label
                  key={c}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition focus-within:ring-2 focus-within:ring-blue-500 ${
                    coche
                      ? "border-blue-300 bg-blue-50 text-blue-900 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-100"
                      : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-400"
                  }`}
                >
                  <input type="checkbox" checked={coche} onChange={() => onBasculer(c)} className="accent-blue-600 h-3.5 w-3.5 rounded" />
                  {c}
                </label>
              );
            })}
          </div>
          {aide && <p className="text-xs text-slate-500 dark:text-slate-400">{aide}</p>}
        </>
      )}
    </fieldset>
  );
}
