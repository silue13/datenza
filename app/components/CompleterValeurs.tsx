"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Loader2, Save, Wand2, X } from "lucide-react";
import { useData, type ModificationCellule } from "../context/DataContext";
import { arrondir, estValeurVide, parseNombre, type Cellule } from "../../lib/analyse/utils";

const PAR_LOT = 50;

interface InfoColonne {
  index: number;
  nom: string;
  nbVides: number;
  numerique: boolean;
  /** Valeurs déjà présentes, les plus fréquentes d'abord (suggestions de saisie). */
  frequentes: string[];
  moyenne: number | null;
  mediane: number | null;
}

/** Nombre de cellules vides de la table principale (même règle que le taux de remplissage). */
export function compterCellulesVides(corps: Cellule[][], nbColonnes: number): number {
  let n = 0;
  for (const ligne of corps) for (let c = 0; c < nbColonnes; c++) if (estValeurVide(ligne[c])) n++;
  return n;
}

function decrireColonnes(entetes: string[], corps: Cellule[][]): InfoColonne[] {
  return entetes.map((nom, index) => {
    let nbVides = 0;
    const nombres: number[] = [];
    const comptes = new Map<string, number>();
    let nbRemplies = 0;
    for (const ligne of corps) {
      const v = ligne[index];
      if (estValeurVide(v)) {
        nbVides++;
        continue;
      }
      nbRemplies++;
      const n = parseNombre(v);
      if (n !== null) nombres.push(n);
      const texte = String(v).trim();
      comptes.set(texte, (comptes.get(texte) ?? 0) + 1);
    }
    const numerique = nbRemplies > 0 && nombres.length / nbRemplies >= 0.9;
    const frequentes = [...comptes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([t]) => t);
    let moyenne: number | null = null;
    let mediane: number | null = null;
    if (numerique && nombres.length) {
      moyenne = arrondir(nombres.reduce((a, b) => a + b, 0) / nombres.length);
      const tries = nombres.slice().sort((a, b) => a - b);
      const m = Math.floor(tries.length / 2);
      mediane = arrondir(tries.length % 2 ? tries[m] : (tries[m - 1] + tries[m]) / 2);
    }
    return { index, nom, nbVides, numerique, frequentes, moyenne, mediane };
  });
}

const cle = (ligne: number, colonne: number) => `${ligne}:${colonne}`;
const fmt = (n: number) => n.toLocaleString("fr-FR");

/**
 * Complète les cellules vides de la table principale : seules les lignes incomplètes sont listées (pas de pages à
 * parcourir), les saisies restent en attente jusqu'à « Enregistrer », qui met à jour toute l'application.
 */
export default function CompleterValeurs({ onFermer }: { onFermer: () => void }) {
  const { tablePrincipale, modifierCellules, lectureSeule } = useData();
  const { entetes, corps } = tablePrincipale;

  const [saisies, setSaisies] = useState<Map<string, string>>(() => new Map());
  const [colonneChoisie, setColonneChoisie] = useState<number>(-1);
  const [nbAffichees, setNbAffichees] = useState<number>(PAR_LOT);
  const [valeurLot, setValeurLot] = useState<string>("");
  const [message, setMessage] = useState<string>("");
  const [enregistrement, setEnregistrement] = useState(false);

  const colonnes = useMemo(() => decrireColonnes(entetes, corps), [entetes, corps]);
  const colonnesAvecVides = colonnes.filter((c) => c.nbVides > 0);
  const totalVides = colonnesAvecVides.reduce((a, c) => a + c.nbVides, 0);
  const choisie = colonneChoisie >= 0 ? colonnes[colonneChoisie] : null;

  // Lignes à compléter (toutes les colonnes, ou la colonne choisie)
  const lignes = useMemo(() => {
    const res: number[] = [];
    corps.forEach((ligne, i) => {
      if (colonneChoisie >= 0 ? estValeurVide(ligne[colonneChoisie]) : entetes.some((_, c) => estValeurVide(ligne[c]))) res.push(i);
    });
    return res;
  }, [corps, entetes, colonneChoisie]);

  // Colonnes affichées : la première (repère), puis celles à compléter, puis les autres pour le contexte
  const aCompleter = choisie ? [choisie.index] : colonnesAvecVides.map((c) => c.index);
  const premieres = [0, ...aCompleter.filter((c) => c !== 0)];
  const ordreColonnes = [...premieres, ...entetes.map((_, i) => i).filter((i) => !premieres.includes(i))];

  const nbSaisies = [...saisies.values()].filter((v) => v.trim() !== "").length;

  function saisir(ligne: number, colonne: number, valeur: string) {
    setMessage("");
    setSaisies((prev) => {
      const suivant = new Map(prev);
      if (valeur === "") suivant.delete(cle(ligne, colonne));
      else suivant.set(cle(ligne, colonne), valeur);
      return suivant;
    });
  }

  function remplirColonne(valeur: string) {
    if (!choisie || valeur.trim() === "") return;
    setMessage("");
    setSaisies((prev) => {
      const suivant = new Map(prev);
      corps.forEach((ligne, i) => {
        if (estValeurVide(ligne[choisie.index]) && !suivant.get(cle(i, choisie.index))?.trim()) suivant.set(cle(i, choisie.index), valeur);
      });
      return suivant;
    });
    setValeurLot("");
  }

  function enregistrer() {
    if (!nbSaisies || enregistrement) return;
    setEnregistrement(true);
    const modifications: ModificationCellule[] = [];
    for (const [k, texte] of saisies) {
      const v = texte.trim();
      if (!v) continue;
      const [ligne, colonne] = k.split(":").map(Number);
      const n = colonnes[colonne]?.numerique ? parseNombre(v) : null;
      modifications.push({ ligne, colonne, valeur: n ?? v });
    }
    modifierCellules(modifications);
    setSaisies(new Map());
    setNbAffichees(PAR_LOT);
    setMessage(`${fmt(modifications.length)} cellule${modifications.length > 1 ? "s" : ""} complétée${modifications.length > 1 ? "s" : ""} et enregistrée${modifications.length > 1 ? "s" : ""}. L'analyse est mise à jour.`);
    setEnregistrement(false);
  }

  function fermer() {
    if (nbSaisies && !window.confirm(`${nbSaisies} saisie(s) non enregistrée(s) seront perdues. Fermer quand même ?`)) return;
    onFermer();
  }

  const lignesAffichees = lignes.slice(0, nbAffichees);
  const idListe = (c: number) => `suggestions-col-${c}`;

  return (
    <div className="space-y-3">
      {/* En-tête : où on en est, et les deux actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">Compléter les valeurs manquantes</p>
          <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
            {totalVides
              ? `${fmt(totalVides)} cellule${totalVides > 1 ? "s" : ""} vide${totalVides > 1 ? "s" : ""} dans ${fmt(colonnesAvecVides.length)} colonne${colonnesAvecVides.length > 1 ? "s" : ""}. Seules les lignes à compléter sont affichées.`
              : "Aucune cellule vide : le fichier est complet."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fermer}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            Fermer
          </button>
          <button
            type="button"
            onClick={enregistrer}
            disabled={!nbSaisies || enregistrement || lectureSeule}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            {enregistrement ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Save className="w-3.5 h-3.5" aria-hidden="true" />}
            Enregistrer{nbSaisies ? ` (${fmt(nbSaisies)})` : ""}
          </button>
        </div>
      </div>

      {message && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/30 px-3.5 py-2 text-xs text-emerald-800 dark:text-emerald-300">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {message}
          </span>
          <Link href="/analyse" className="inline-flex items-center gap-1 font-semibold hover:underline">
            Revenir à l&apos;analyse
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {totalVides > 0 && (
        <>
          {/* Colonnes à compléter : un clic pour n'en traiter qu'une */}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Colonne à compléter">
            {[{ index: -1, nom: "Toutes", nbVides: totalVides }, ...colonnesAvecVides].map((c) => {
              const actif = colonneChoisie === c.index;
              return (
                <button
                  key={c.index}
                  type="button"
                  aria-pressed={actif}
                  onClick={() => {
                    setColonneChoisie(c.index);
                    setNbAffichees(PAR_LOT);
                    setValeurLot("");
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium transition cursor-pointer ${
                    actif
                      ? "border-blue-300 bg-blue-50 text-blue-900 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-100"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800/60"
                  }`}
                >
                  {c.nom.replace(/_/g, " ")}
                  <span className="tabular-nums rounded-md bg-amber-100 dark:bg-amber-900/50 px-1.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">{fmt(c.nbVides)}</span>
                </button>
              );
            })}
          </div>

          {/* Une colonne choisie : la remplir d'un coup */}
          {choisie && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                remplirColonne(valeurLot);
              }}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 px-3 py-2 text-xs"
            >
              <Wand2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
              <label htmlFor="valeur-lot" className="text-slate-700 dark:text-slate-300">
                Remplir les {fmt(choisie.nbVides)} cases vides de « {choisie.nom} » avec
              </label>
              <input
                id="valeur-lot"
                list={idListe(choisie.index)}
                inputMode={choisie.numerique ? "decimal" : undefined}
                value={valeurLot}
                onChange={(e) => setValeurLot(e.target.value)}
                placeholder={choisie.numerique ? "ex. 0" : "une valeur"}
                className="w-36 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button type="submit" disabled={!valeurLot.trim()} className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer">
                Appliquer
              </button>
              <span className="text-slate-400 dark:text-slate-500">ou</span>
              {(choisie.numerique
                ? [
                    { libelle: "0", valeur: "0" },
                    choisie.moyenne !== null && { libelle: `Moyenne (${fmt(choisie.moyenne)})`, valeur: String(choisie.moyenne) },
                    choisie.mediane !== null && { libelle: `Médiane (${fmt(choisie.mediane)})`, valeur: String(choisie.mediane) },
                  ]
                : [choisie.frequentes[0] !== undefined && { libelle: `La plus fréquente (${choisie.frequentes[0]})`, valeur: choisie.frequentes[0] }]
              )
                .filter((s): s is { libelle: string; valeur: string } => Boolean(s))
                .map((s) => (
                  <button
                    key={s.libelle}
                    type="button"
                    onClick={() => remplirColonne(s.valeur)}
                    className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium text-slate-700 dark:text-slate-300 hover:border-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition cursor-pointer max-w-56 truncate"
                  >
                    {s.libelle}
                  </button>
                ))}
            </form>
          )}

          {/* Suggestions de saisie : valeurs déjà présentes dans chaque colonne */}
          {colonnesAvecVides.map((c) => (
            <datalist key={c.index} id={idListe(c.index)}>
              {c.frequentes.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          ))}

          {/* Lignes à compléter, sans pagination : on fait défiler la liste */}
          <div className="max-h-[28rem] overflow-auto rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 scrollbar-thin">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 z-30">
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800">
                  <th className="p-2.5 font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap sticky left-0 z-20 bg-slate-100 dark:bg-slate-800">N°</th>
                  {ordreColonnes.map((c) => (
                    <th key={c} className={`p-2.5 font-semibold whitespace-nowrap ${colonnes[c].nbVides ? "text-slate-800 dark:text-slate-200" : "text-slate-500 dark:text-slate-400 font-medium"}`}>
                      {entetes[c].replace(/_/g, " ")}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono text-[11px]">
                {lignesAffichees.map((i) => (
                  <tr key={i} className="group hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="p-2.5 whitespace-nowrap font-sans text-slate-500 dark:text-slate-400 tabular-nums sticky left-0 z-10 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800/80">{fmt(i + 1)}</td>
                    {ordreColonnes.map((c) => {
                      const v = corps[i][c];
                      if (!estValeurVide(v) || (choisie && c !== choisie.index)) {
                        return (
                          <td key={c} className="p-2.5 whitespace-nowrap text-slate-600 dark:text-slate-400">
                            {estValeurVide(v) ? <span className="text-amber-600/70 dark:text-amber-500/60">vide</span> : String(v)}
                          </td>
                        );
                      }
                      const saisie = saisies.get(cle(i, c)) ?? "";
                      return (
                        <td key={c} className="p-1.5">
                          <input
                            aria-label={`${entetes[c]}, ligne ${i + 1}`}
                            list={idListe(c)}
                            inputMode={colonnes[c].numerique ? "decimal" : undefined}
                            value={saisie}
                            onChange={(e) => saisir(i, c, e.target.value)}
                            placeholder="à remplir"
                            className={`w-32 min-w-full px-2 py-1 rounded-lg border font-sans text-xs text-slate-900 dark:text-slate-100 placeholder:text-amber-600/70 dark:placeholder:text-amber-500/60 focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                              saisie.trim()
                                ? "border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/40"
                                : "border-amber-300 dark:border-amber-700/60 bg-amber-50/60 dark:bg-amber-950/20"
                            }`}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {fmt(lignesAffichees.length)} ligne{lignesAffichees.length > 1 ? "s" : ""} affichée{lignesAffichees.length > 1 ? "s" : ""} sur {fmt(lignes.length)} à compléter
            </span>
            {lignes.length > nbAffichees && (
              <button type="button" onClick={() => setNbAffichees((n) => n + PAR_LOT)} className="font-semibold text-blue-700 dark:text-blue-300 hover:underline cursor-pointer">
                Afficher {fmt(Math.min(PAR_LOT, lignes.length - nbAffichees))} lignes de plus
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
