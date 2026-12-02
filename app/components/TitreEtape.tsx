/** Titre numéroté d'une étape (même présentation sur les pages Accueil, Fusion et comparaison et Analyse). */
export default function TitreEtape({ id, numero, titre, detail }: { id: string; numero: number; titre: string; detail?: string }) {
  return (
    <div className="min-w-0">
      <h2 id={id} className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
        <span className="text-blue-600 dark:text-blue-400 tabular-nums">{numero}.</span> {titre}
      </h2>
      {detail && <p className="text-xs text-slate-500 dark:text-slate-400">{detail}</p>}
    </div>
  );
}
