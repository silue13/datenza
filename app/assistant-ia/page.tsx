"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Copy,
  FileSpreadsheet,
  Loader2,
  RotateCcw,
  Scale,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { useData } from "../context/DataContext";
import { analyserColonnes } from "../../lib/analyse/analyse";
import { construireContexte, estColonneSensible } from "../../lib/analyse/context";
import { CalculateurMesures, formaterMesure } from "../../lib/analyse/formules";
import { contientBlocRequetes, executerRequete, extraireRequetes, resultatsPourIA, type ResultatRequete } from "../../lib/analyse/requete";
import { calculerTdcAvecLimite, type Agregation } from "../../lib/analyse/tdc";
import { parseNombre, arrondir, type Cellule } from "../../lib/analyse/utils";
import TableTdc from "../components/TableTdc";
import { enregistrerFournisseur, lireFournisseur } from "../../lib/prefs";
import { appelerIAEnFlux, ErreurReponseIA } from "../../lib/ia/appelIA";
import { texteAffichableEnCours } from "../../lib/ia/flux";
import { useAuth } from "../context/AuthContext";

interface Message {
  role: "user" | "assistant";
  text: string;
  via?: string;
  /** Calculs exécutés par le moteur pour produire cette réponse. */
  calculs?: ResultatRequete[];
}

const AGGS: Record<string, Agregation> = {
  count: "nombre",
  compte: "nombre",
  nombre: "nombre",
  sum: "somme",
  somme: "somme",
  average: "moyenne",
  avg: "moyenne",
  moyenne: "moyenne",
  min: "min",
  minimum: "min",
  max: "max",
  maximum: "max",
};

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

type TdcCalcule =
  | { erreur: string }
  | {
      titre: string;
      donnees: ReturnType<typeof calculerTdcAvecLimite>["donnees"];
      agg: Agregation;
      lignes: string[];
      nbValeurs: number;
    };

function calculerTdcIA(json: string, entetes: string[], corps: Cellule[][]): TdcCalcule {
  try {
    const o = JSON.parse(json) as {
      title?: string;
      titre?: string;
      lignes?: string[];
      colonnes?: string[];
      valeurs?: string[];
      agregation?: string;
    };
    const trouver = (noms: unknown) =>
      (Array.isArray(noms) ? noms : [])
        .map((n) => entetes.find((e) => norm(e) === norm(String(n))))
        .filter((x): x is string => !!x);

    const lignes = trouver(o.lignes);
    const colonnes = trouver(o.colonnes);
    const valeurs = trouver(o.valeurs);
    const demandees =
      (o.lignes?.length ?? 0) + (o.colonnes?.length ?? 0) + (o.valeurs?.length ?? 0);

    if (lignes.length === 0 || lignes.length + colonnes.length + valeurs.length < demandees) {
      return { erreur: "une ou plusieurs colonnes demandées n'existent pas dans le fichier" };
    }
    if (lignes.some((c) => colonnes.includes(c))) {
      return { erreur: "une colonne ne peut pas être à la fois en lignes et en colonnes" };
    }

    const agg = AGGS[norm(o.agregation ?? "nombre")] ?? "nombre";
    const r = calculerTdcAvecLimite({ entetes, corps }, lignes, colonnes, valeurs, agg);
    return {
      titre: o.title ?? o.titre ?? "Tableau croisé dynamique",
      donnees: r.donnees,
      agg,
      lignes,
      nbValeurs: valeurs.length,
    };
  } catch (e) {
    return { erreur: e instanceof Error ? e.message : "bloc illisible" };
  }
}

function TdcIA({ json, entetes, corps }: { json: string; entetes: string[]; corps: Cellule[][] }) {
  const r = calculerTdcIA(json, entetes, corps);
  if ("erreur" in r) return <p className="text-rose-700 dark:text-rose-400 text-xs">Tableau croisé non généré : {r.erreur}.</p>;
  return (
    <div className="my-3 space-y-2">
      <p className="font-semibold text-slate-900 dark:text-white">{r.titre}</p>
      <TableTdc
        donnees={r.donnees}
        agregation={r.agg}
        titreLignes={r.lignes.join(" / ")}
        plusieursValeurs={r.nbValeurs > 1}
      />
      <p className="text-[11px] text-slate-600 dark:text-slate-400">Calculé par DATENZA sur toutes les lignes du fichier.</p>
    </div>
  );
}

const H = ({ children }: { children?: ReactNode }) => (
  <h4 className="text-sm font-semibold mt-3 mb-1 text-slate-900 dark:text-white">{children}</h4>
);
const BORD = "border border-slate-300 dark:border-slate-600 px-2 py-1";
const MD: Components = {
  h1: H,
  h2: H,
  h3: H,
  h4: H,
  p: ({ children }) => <p className="my-1.5 leading-relaxed">{children}</p>,
  ul: ({ children }) => <ul className="list-disc pl-5 my-1.5 space-y-0.5">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal pl-5 my-1.5 space-y-0.5">{children}</ol>,
  strong: ({ children }) => <strong className="font-semibold text-slate-900 dark:text-white">{children}</strong>,
  hr: () => <hr className="my-3 border-slate-300 dark:border-slate-600" />,
  table: ({ children }) => (
    <div className="overflow-x-auto my-2">
      <table className="text-xs border-collapse">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className={`${BORD} text-left font-semibold bg-slate-200 dark:bg-slate-700`}>{children}</th>,
  td: ({ children }) => <td className={BORD}>{children}</td>,
};

function ReponseIA({ texte, entetes, corps }: { texte: string; entetes: string[]; corps: Cellule[][] }) {
  const morceaux = texte.split(/^\s*DATENZA_TDC\s*:\s*(\{.*\})\s*$/im);
  return (
    <>
      {morceaux.map((p, i) =>
        i % 2 === 1 ? (
          <TdcIA key={i} json={p} entetes={entetes} corps={corps} />
        ) : (
          p.trim() && (
            <ReactMarkdown key={i} remarkPlugins={[remarkGfm]} components={MD}>
              {p}
            </ReactMarkdown>
          )
        )
      )}
    </>
  );
}

/** Calculs exécutés pour cette réponse : affichés pour que chaque chiffre de l'IA puisse être vérifié. */
function CalculsIA({ calculs }: { calculs: ResultatRequete[] }) {
  const cellule = (v: string | number | null) =>
    v === null ? "—" : typeof v === "number" ? v.toLocaleString("fr-FR", { maximumFractionDigits: 2 }) : v;
  return (
    <details className="mt-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/70 dark:bg-slate-900/60">
      <summary className="cursor-pointer select-none px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
        Détail des calculs : {calculs.length} calcul{calculs.length > 1 ? "s" : ""} sur toutes les lignes
      </summary>
      <div className="px-3 pb-3 space-y-3">
        {calculs.map((r, i) => (
          <div key={i}>
            <p className="text-[11px] font-bold text-slate-800 dark:text-slate-200">{r.titre}</p>
            {r.erreur ? (
              <p className="text-[11px] text-rose-700 dark:text-rose-400">{r.erreur}</p>
            ) : (
              <>
                <div className="overflow-x-auto mt-1">
                  <table className="text-[11px] border-collapse">
                    <thead>
                      <tr>
                        {r.colonnes.map((c) => (
                          <th key={c} className={`${BORD} text-left font-semibold bg-slate-200 dark:bg-slate-700`}>{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {r.lignes.map((l, j) => (
                        <tr key={j}>
                          {l.map((v, k) => (
                            <td key={k} className={`${BORD} ${typeof v === "number" ? "text-right tabular-nums" : ""}`}>{cellule(v)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                  {r.nbLignesRetenues.toLocaleString("fr-FR")} ligne(s) du fichier prises en compte
                  {r.nbLignesSansGroupe ? ` · dont ${r.nbLignesSansGroupe.toLocaleString("fr-FR")} sans valeur de regroupement, absentes du tableau` : ""}
                  {r.tronque ? ` · ${r.lignes.length} premiers résultats sur ${r.nbGroupes}` : ""}
                </p>
              </>
            )}
          </div>
        ))}
      </div>
    </details>
  );
}

export default function AssistantIAPage() {
  const { nomFichier, corps, entetes, resultat, mesures } = useData();
  const { utilisateur, chargement: chargementCompte, configure: comptesConfigures } = useAuth();
  // L'assistant consomme des appels payants : il est réservé aux comptes connectés (vérifié aussi par le serveur)
  const connexionRequise = comptesConfigures && !chargementCompte && !utilisateur;
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [chargement, setChargement] = useState(false);
  const [etape, setEtape] = useState<"reflexion" | "calcul" | "redaction">("reflexion");
  // Réponse en train d'arriver (au fil de l'eau), affichée avant d'être ajoutée à la discussion
  const [enCours, setEnCours] = useState<{ texte: string; via?: string } | null>(null);
  const [fournisseur, setFournisseur] = useState("auto");
  const [dispo, setDispo] = useState<{ id: string; nom: string }[]>([]);
  const finDiscussionRef = useRef<HTMLDivElement>(null);
  const saisieRef = useRef<HTMLTextAreaElement>(null);
  const [copie, setCopie] = useState<number | null>(null);

  // 1. Détection du mode benchmark (N fichiers)
  const estModeComparaison = entetes.includes("Fichier Source");
  const idxSource = entetes.indexOf("Fichier Source");

  const sourcesFichiers = useMemo(() => {
    if (!estModeComparaison || idxSource === -1) return [];
    return Array.from(new Set(corps.map((l) => String(l[idxSource] ?? "").trim()).filter(Boolean)));
  }, [estModeComparaison, idxSource, corps]);

  const estBenchmarkActif = estModeComparaison && sourcesFichiers.length >= 2;

  // Fichier étalon de référence
  const [sourceRefChoisie, setSourceRefChoisie] = useState<string>("");
  const refSource = sourcesFichiers.includes(sourceRefChoisie)
    ? sourceRefChoisie
    : sourcesFichiers[0] || "";

  // Découpage des lignes par source
  const corpsParSource = useMemo(() => {
    const map = new Map<string, Cellule[][]>();
    sourcesFichiers.forEach((src) => {
      map.set(src, corps.filter((l) => String(l[idxSource] ?? "").trim() === src));
    });
    return map;
  }, [sourcesFichiers, corps, idxSource]);

  // Moteurs IA disponibles
  useEffect(() => {
    fetch("/api/ai")
      .then((r) => r.json())
      .then((d: { fournisseurs?: { id: string; nom: string }[] }) => {
        const liste = d.fournisseurs ?? [];
        setDispo(liste);
        const memorise = lireFournisseur();
        setFournisseur(liste.some((f) => f.id === memorise) ? memorise : "auto");
      })
      .catch(() => {});
  }, []);

  // Défilement automatique
  useEffect(() => {
    finDiscussionRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, chargement]);
  // Pendant l'écriture : défilement immédiat (une animation par morceau de texte saccaderait l'affichage)
  useEffect(() => {
    if (enCours?.texte) finDiscussionRef.current?.scrollIntoView({ block: "end" });
  }, [enCours]);

  // 2. Contexte structuré envoyé à l'IA (Multi-Sources vs Standard)
  const contexte = useMemo(() => {
    if (corps.length === 0) return "";
    const res = resultat ?? analyserColonnes(entetes, corps, entetes);
    const baseCtx = construireContexte(nomFichier, entetes, corps, res);

    // Mesures définies par l'utilisateur : nom, formule et valeur sur les données affichées
    const calc = new CalculateurMesures(entetes, corps, mesures);
    const mesuresUtilisateur = mesures.map((m) => ({ nom: m.nom, formule: m.formule, valeur: formaterMesure(calc.calculerOuVide(m, corps), m) }));

    if (!estBenchmarkActif) {
      return JSON.stringify(mesuresUtilisateur.length ? { ...baseCtx, mesures_definies_par_l_utilisateur: mesuresUtilisateur } : baseCtx);
    }

    const colonnesUtiles = entetes.filter((h) => h !== "Fichier Source");

    // Volumétrie par source
    const volumetrie: Record<string, number> = {};
    sourcesFichiers.forEach((src) => {
      volumetrie[src] = corpsParSource.get(src)?.length || 0;
    });

    // Profilage complet des colonnes numériques par source
    const indicateursNumeriques: Record<string, unknown> = {};

    colonnesUtiles.forEach((col) => {
      const idx = entetes.indexOf(col);
      const perfSources: {
        source: string;
        somme: number;
        moyenne: number;
        mediane: number;
        min: number;
        max: number;
        effectif: number;
      }[] = [];

      sourcesFichiers.forEach((src) => {
        const lignes = corpsParSource.get(src) || [];
        const nums = lignes.map((l) => parseNombre(l[idx])).filter((n): n is number => n !== null);
        if (nums.length > 0) {
          const tri = [...nums].sort((a, b) => a - b);
          const sum = nums.reduce((a, b) => a + b, 0);
          const moy = sum / nums.length;
          const med = nums.length % 2 === 1
            ? tri[Math.floor(nums.length / 2)]
            : (tri[nums.length / 2 - 1] + tri[nums.length / 2]) / 2;

          perfSources.push({
            source: src,
            somme: arrondir(sum),
            moyenne: arrondir(moy),
            mediane: arrondir(med),
            min: arrondir(tri[0]),
            max: arrondir(tri[tri.length - 1]),
            effectif: nums.length,
          });
        }
      });

      if (perfSources.length >= 2) {
        const classement = [...perfSources].sort((a, b) => b.somme - a.somme);
        const refData = perfSources.find((p) => p.source === refSource) || perfSources[0];

        const ecartsVsRef: Record<string, { delta_somme: number; pct_somme: number; delta_moyenne: number }> = {};
        perfSources.forEach((p) => {
          if (p.source !== refData.source) {
            const dSomme = arrondir(p.somme - refData.somme);
            const pctSomme = refData.somme > 0 ? Math.round((dSomme / refData.somme) * 1000) / 10 : 0;
            const dMoy = arrondir(p.moyenne - refData.moyenne);
            ecartsVsRef[p.source] = {
              delta_somme: dSomme,
              pct_somme: pctSomme,
              delta_moyenne: dMoy,
            };
          }
        });

        indicateursNumeriques[col] = {
          leader_volume: classement[0].source,
          valeurs_par_source: perfSources,
          comparatif_vs_reference: {
            source_pivot: refData.source,
            ecarts: ecartsVsRef,
          },
        };
      }
    });

    // Profilage des colonnes catégorielles
    const dominancesCategorielles: Record<string, unknown> = {};
    colonnesUtiles.forEach((col) => {
      if (indicateursNumeriques[col]) return;
      const idx = entetes.indexOf(col);

      const topParSource: Record<string, { premiere_valeur: string; effectif: number; pourcentage: number; nb_categories: number }> = {};
      sourcesFichiers.forEach((src) => {
        const lignes = corpsParSource.get(src) || [];
        const vals = lignes.map((l) => String(l[idx] ?? "").trim()).filter(Boolean);
        const freq: Record<string, number> = {};
        vals.forEach((v) => (freq[v] = (freq[v] || 0) + 1));
        const premier = Object.entries(freq).sort((a, b) => b[1] - a[1])[0];
        if (premier) {
          topParSource[src] = {
            premiere_valeur: premier[0],
            effectif: premier[1],
            pourcentage: vals.length ? Math.round((premier[1] / vals.length) * 100) : 0,
            nb_categories: Object.keys(freq).length,
          };
        }
      });

      dominancesCategorielles[col] = topParSource;
    });

    const contexteBenchmarkMulti = {
      ...baseCtx,
      mode_analyse: "BENCHMARK_MULTI_SOURCES",
      nombre_fichiers_analyses: sourcesFichiers.length,
      liste_fichiers: sourcesFichiers,
      fichier_reference_pivot: refSource,
      volumetrie_enregistrements: volumetrie,
      synthese_indicateurs_numeriques: indicateursNumeriques,
      dominances_categorielles: dominancesCategorielles,
      consignes_specifiques_ia: `CONSIGNE CRUCIALE MULTI-SOURCES :
Vous analysez un benchmark comparatif comprenant ${sourcesFichiers.length} fichiers : ${sourcesFichiers.map((s) => `« ${s} »`).join(", ")}.
Le fichier de référence étalon est : « ${refSource} ».
1. Ne fusionnez pas aveuglément les données des différents fichiers. Traitez-les comme des entités distinctes à confronter.
2. Lorsqu'on vous interroge sur des performances, volumes, moyennes ou corrélations, présentez le comparatif des fichiers, identifiez le leader et détaillez les écarts relatifs (deltas nets et variations %) par rapport à la référence « ${refSource} ».
3. Si l'utilisateur demande d'expliquer les corrélations, détaillez comment la force et le sens du lien linéaire (coefficient r) évoluent entre les différents fichiers.
4. Si l'utilisateur demande de générer un tableau croisé dynamique (DATENZA_TDC), incluez systématiquement "Fichier Source" dans la liste des "colonnes" du JSON pour afficher le benchmark côte à côte.`,
    };

    return JSON.stringify(contexteBenchmarkMulti);
  }, [nomFichier, entetes, corps, resultat, mesures, estBenchmarkActif, sourcesFichiers, refSource, corpsParSource]);

  // 3. Suggestions dynamiques selon le mode
  const suggestions = useMemo(() => {
    if (!entetes.length || !corps.length) return [];
    const list: string[] = [];

    if (estBenchmarkActif) {
      list.push(`Quels sont les principaux écarts constatés par rapport à « ${refSource} » ?`);

      const colNum = entetes.find(
        (e) => e !== "Fichier Source" && /montant|total|ca|prix|quantite|vente|chiffre/i.test(e)
      );
      if (colNum) {
        list.push(`Quel fichier affiche le meilleur score sur « ${colNum} » ?`);
      } else {
        list.push(`Classe les ${sourcesFichiers.length} fichiers par performance globale.`);
      }

      list.push("Explique l'évolution des corrélations entre les variables de nos fichiers.");

      const colCat = entetes.find((e) => e !== "Fichier Source" && !/id|code|date|uuid|ref|num/i.test(e));
      if (colCat) {
        list.push(`Génère un TDC comparatif selon « ${colCat} » avec Fichier Source en colonnes.`);
      }

      return list.slice(0, 3);
    }

    list.push("Fais-moi un résumé des chiffres clés de ce fichier.");
    // De préférence une vraie colonne de catégories (région, produit…) d'après l'analyse du fichier
    const colCat =
      entetes.find((e) => resultat?.statistiques?.[e]?.type === "categorielle") ?? entetes.find((e) => !/id|code|date|uuid|ref|num|mois|annee|année/i.test(e));
    if (colCat) {
      list.push(`Quels sont les segments dominants selon la colonne «\u00a0${colCat}\u00a0» ?`);
      list.push(`Génère un tableau croisé dynamique selon «\u00a0${colCat}\u00a0».`);
    }
    list.push("Y a-t-il des anomalies, concentrations à risque ou valeurs atypiques ?");

    return list.slice(0, 3);
  }, [entetes, corps, resultat, estBenchmarkActif, refSource, sourcesFichiers]);

  async function envoyerQuestion(texteDirect?: string) {
    const question = (texteDirect ?? input).trim();
    if (!question || chargement) return;

    if (corps.length === 0) {
      setMessages((p) => [
        ...p,
        { role: "assistant", text: "Veuillez d'abord importer un fichier sur la page d'accueil." },
      ]);
      return;
    }

    // Les messages d'erreur affichés (« ⚠ … ») ne sont pas des réponses du modèle : on ne les lui renvoie pas
    const historique = messages
      .filter((m) => !m.text.startsWith("⚠"))
      .slice(-12)
      .map((m) => ({ role: m.role, content: m.text }));
    setMessages((p) => [...p, { role: "user", text: question }]);
    if (!texteDirect) {
      setInput("");
      if (saisieRef.current) saisieRef.current.style.height = "auto";
    }
    setChargement(true);

    const appeler = (resultatsCalculs?: string) =>
      appelerIAEnFlux(
        {
          question,
          contexte,
          historique,
          fournisseur,
          langueConversation: "auto",
          langueApp: "fr",
          calculs: true,
          ...(resultatsCalculs ? { resultatsCalculs } : {}),
        },
        (texteRecu, via) => setEnCours({ texte: texteAffichableEnCours(texteRecu), via }),
      );

    try {
      setEtape("reflexion");
      let data = await appeler();
      let calculs: ResultatRequete[] | undefined;

      // Le modèle a demandé des calculs : on les exécute ici, sur toutes les lignes, puis on lui rend les résultats
      const demandes = extraireRequetes(data.reponse);
      if (demandes && demandes.length) {
        setEnCours(null);
        setEtape("calcul");
        calculs = demandes.map((d) => executerRequete(entetes, corps, d, estColonneSensible));
        setEtape("redaction");
        data = await appeler(resultatsPourIA(calculs));
        // S'il redemande des calculs au lieu de répondre, on montre au moins les résultats obtenus
        if (contientBlocRequetes(data.reponse)) {
          data = { ...data, reponse: "Voici les résultats calculés sur l'ensemble du fichier." };
        }
      } else if (contientBlocRequetes(data.reponse)) {
        // Demande de calcul illisible ou vide : on n'affiche jamais le bloc technique à la place d'une réponse
        throw new Error("L'assistant n'a pas réussi à formuler le calcul. Reformulez la question, par exemple en nommant la colonne concernée.");
      }
      setMessages((p) => [...p, { role: "assistant", text: data.reponse, via: data.fournisseur, calculs }]);
    } catch (e) {
      // Réponse coupée en route : on garde ce qui a déjà été écrit, suivi du message d'erreur
      const partiel = e instanceof ErreurReponseIA ? texteAffichableEnCours(e.partiel) : "";
      setMessages((p) => [
        ...p,
        ...(partiel ? [{ role: "assistant" as const, text: partiel }] : []),
        { role: "assistant", text: `⚠ ${e instanceof Error ? e.message : "Impossible d'obtenir une réponse."}` },
      ]);
    } finally {
      setEnCours(null);
      setChargement(false);
    }
  }

  function copierReponse(i: number, texte: string) {
    void navigator.clipboard
      .writeText(texte.replace(/^\s*DATENZA_TDC\s*:.*$/gim, "").trim())
      .then(() => {
        setCopie(i);
        setTimeout(() => setCopie((c) => (c === i ? null : c)), 2000);
      })
      .catch(() => {});
  }

  if (corps.length === 0) {
    return (
      <div className="conteneur-page mx-auto space-y-5 sm:space-y-6 pb-16 font-sans">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Assistant IA</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">Posez vos questions sur vos données, en français : classements, écarts, tendances, tableaux croisés.</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 px-6 py-10 sm:py-14 text-center space-y-4 shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
            <FileSpreadsheet className="w-7 h-7" aria-hidden="true" />
          </div>
          <p className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">Aucun fichier n&apos;est chargé</p>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            Importez un fichier sur l&apos;accueil : l&apos;assistant pourra ensuite répondre à vos questions sur ses chiffres.
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl shadow-sm transition"
          >
            <UploadCloud className="w-4 h-4" aria-hidden="true" />
            Importer un fichier
          </Link>
        </div>
      </div>
    );
  }

  const BULLE_IA = "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-2xl rounded-tl-md";
  const nomMoteur = (id?: string) => dispo.find((f) => f.id === id)?.nom ?? id;

  return (
    <div className="conteneur-page mx-auto space-y-5 sm:space-y-6 pb-16 font-sans">
      {/* EN-TÊTE */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Assistant IA</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            {estBenchmarkActif ? (
              <>
                Comparez vos <strong className="font-semibold text-slate-800 dark:text-slate-200">{sourcesFichiers.length} fichiers</strong> en posant vos questions : écarts par rapport
                à la référence, classements, tableaux croisés.
              </>
            ) : (
              <>Posez vos questions sur vos données, en français : classements, anomalies, tendances, tableaux croisés.</>
            )}
          </p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => setMessages([])}
            disabled={chargement}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-rose-700 dark:hover:text-rose-400 border border-slate-200 dark:border-slate-700 rounded-xl transition self-start sm:self-auto cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Nouvelle discussion
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* DISCUSSION */}
        <section
          aria-label="Discussion avec l'assistant"
          className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl h-[calc(100dvh-13rem)] min-h-[460px] lg:h-[calc(100dvh-11rem)] lg:max-h-[860px] flex flex-col shadow-sm overflow-hidden"
        >
          <div className="flex-1 overflow-y-auto scrollbar-thin p-4 sm:p-5 space-y-4" aria-live="polite" aria-busy={chargement}>
            {/* Accueil de l'assistant */}
            <div className="flex items-start gap-2.5">
              <Avatar />
              <div className={`${BULLE_IA} max-w-[90%] px-4 py-3 text-sm leading-relaxed`}>
                {estBenchmarkActif ? (
                  <p>
                    Bonjour ! J&apos;ai vos <strong>{sourcesFichiers.length} fichiers</strong> sous les yeux, avec «&nbsp;{refSource}&nbsp;» comme référence. Demandez-moi
                    les écarts, le classement des fichiers ou un tableau croisé comparatif.
                  </p>
                ) : (
                  <p>
                    Bonjour ! J&apos;ai le fichier <strong>«&nbsp;{nomFichier}&nbsp;»</strong> sous les yeux ({corps.length.toLocaleString("fr-FR")} lignes). Demandez-moi un
                    classement, une tendance, les valeurs atypiques ou un tableau croisé.
                  </p>
                )}
              </div>
            </div>

            {/* Idées de questions, tant que la discussion est vide */}
            {messages.length === 0 && suggestions.length > 0 && (
              <div className="pl-0 sm:pl-10 space-y-2">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">Pour commencer, par exemple :</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {suggestions.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => void envoyerQuestion(sug)}
                      disabled={chargement || connexionRequise}
                      className="text-left px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-400 hover:bg-blue-50/60 dark:hover:bg-blue-950/30 text-xs text-slate-700 dark:text-slate-200 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 mb-1" aria-hidden="true" />
                      {sug}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m, i) =>
              m.role === "user" ? (
                <div key={i} className="flex justify-end">
                  <div className="max-w-[85%] px-4 py-2.5 rounded-2xl rounded-tr-md bg-blue-600 text-white text-sm leading-relaxed whitespace-pre-wrap shadow-sm">{m.text}</div>
                </div>
              ) : m.text.startsWith("⚠") ? (
                <div key={i} className="flex items-start gap-2.5">
                  <Avatar />
                  <div role="alert" className="max-w-[90%] flex items-start gap-2 px-4 py-3 rounded-2xl rounded-tl-md border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-sm text-rose-800 dark:text-rose-200">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{m.text.replace(/^⚠\s*/, "")}</span>
                  </div>
                </div>
              ) : (
                <div key={i} className="flex items-start gap-2.5">
                  <Avatar />
                  <div className="max-w-[90%] min-w-0 space-y-1">
                    <div className={`${BULLE_IA} px-4 py-3 text-sm leading-relaxed`}>
                      <ReponseIA texte={m.text} entetes={entetes} corps={corps} />
                      {m.calculs && m.calculs.length > 0 && <CalculsIA calculs={m.calculs} />}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <button
                        type="button"
                        onClick={() => copierReponse(i, m.text)}
                        className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                      >
                        {copie === i ? <Check className="w-3 h-3 text-emerald-700 dark:text-emerald-400" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                        {copie === i ? "Copié" : "Copier"}
                      </button>
                      {m.via && <span>Réponse de {nomMoteur(m.via)}</span>}
                    </div>
                  </div>
                </div>
              )
            )}

            {enCours?.texte && (
              <div className="flex items-start gap-2.5">
                <Avatar />
                <div className={`${BULLE_IA} max-w-[90%] min-w-0 px-4 py-3 text-sm leading-relaxed`} aria-busy="true">
                  <ReponseIA texte={enCours.texte} entetes={entetes} corps={corps} />
                  <span className="inline-block w-1.5 h-4 ml-0.5 align-middle bg-blue-600 dark:bg-blue-400 animate-pulse rounded-sm" aria-hidden="true" />
                </div>
              </div>
            )}

            {chargement && !enCours?.texte && (
              <div className="flex items-start gap-2.5">
                <Avatar />
                <div role="status" className={`${BULLE_IA} px-4 py-3 text-sm text-slate-700 dark:text-slate-300 flex items-center gap-2`}>
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  {etape === "calcul"
                    ? `Calcul sur les ${corps.length.toLocaleString("fr-FR")} lignes…`
                    : etape === "redaction"
                      ? "Calculs terminés, rédaction de la réponse…"
                      : "Lecture des données et préparation de la réponse…"}
                </div>
              </div>
            )}

            <div ref={finDiscussionRef} />
          </div>

          {/* Questions suggérées, une fois la discussion lancée */}
          {messages.length > 0 && suggestions.length > 0 && !connexionRequise && (
            <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 overflow-x-auto scrollbar-none">
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
              {suggestions.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => void envoyerQuestion(sug)}
                  disabled={chargement}
                  className="px-3 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-400 hover:text-blue-800 dark:hover:text-blue-300 text-[11px] text-slate-700 dark:text-slate-300 whitespace-nowrap transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {sug}
                </button>
              ))}
            </div>
          )}

          {connexionRequise && (
            <div className="px-4 py-3 border-t border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-sm text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span>
                <strong>Connectez-vous pour poser vos questions.</strong> L&apos;assistant est réservé aux comptes DATENZA (création gratuite).
              </span>
              <Link href="/compte" className="shrink-0 self-start sm:self-auto px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold">
                Se connecter
              </Link>
            </div>
          )}

          {/* Saisie : Entrée envoie, Maj + Entrée passe à la ligne */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!connexionRequise) void envoyerQuestion();
            }}
            className="p-3 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900"
          >
            <div className="flex items-end gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-transparent px-2 py-1.5">
              <textarea
                ref={saisieRef}
                rows={1}
                aria-label="Votre question à l'assistant IA"
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  const t = e.currentTarget;
                  t.style.height = "auto";
                  t.style.height = `${Math.min(t.scrollHeight, 160)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    if (!connexionRequise) void envoyerQuestion();
                  }
                }}
                disabled={connexionRequise}
                placeholder="Votre question…"
                className="flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none max-h-40"
              />
              <button
                type="submit"
                disabled={chargement || !input.trim() || connexionRequise}
                className="shrink-0 inline-flex items-center justify-center h-9 w-9 sm:w-auto sm:px-4 gap-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-xl transition cursor-pointer"
                aria-label="Envoyer la question"
              >
                {chargement ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Send className="w-4 h-4" aria-hidden="true" />}
                <span className="hidden sm:inline">Envoyer</span>
              </button>
            </div>
            <p className="mt-1.5 px-1 text-[11px] text-slate-500 dark:text-slate-400 hidden sm:block">Entrée pour envoyer, Maj + Entrée pour aller à la ligne. Vérifiez les chiffres importants dans le détail des calculs.</p>
          </form>
        </section>

        {/* PANNEAU : fichier, réglages, confidentialité */}
        <aside className="space-y-3 lg:sticky lg:top-4" aria-label="Fichier et réglages de l'assistant">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              Données interrogées
            </h2>
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200 break-words">{nomFichier}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {corps.length.toLocaleString("fr-FR")} lignes, {entetes.length} colonnes
              {estBenchmarkActif ? `, ${sourcesFichiers.length} fichiers comparés` : ""}
            </p>
            <Link href="/analyse" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline">
              Voir l&apos;analyse
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </Link>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Settings2 className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              Réglages
            </h2>
            <div className="space-y-1">
              <label htmlFor="moteur-ia" className="block text-xs text-slate-600 dark:text-slate-400">
                Moteur d&apos;intelligence artificielle
              </label>
              <select
                id="moteur-ia"
                value={fournisseur}
                onChange={(e) => {
                  setFournisseur(e.target.value);
                  enregistrerFournisseur(e.target.value);
                }}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-sm text-slate-800 dark:text-slate-100"
              >
                <option value="auto">Automatique (recommandé)</option>
                {dispo.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nom}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">« Automatique » passe au moteur suivant si l&apos;un d&apos;eux ne répond pas.</p>
            </div>
            {estBenchmarkActif && (
              <div className="space-y-1">
                <label htmlFor="ref-source-ia" className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                  <Scale className="w-3.5 h-3.5" aria-hidden="true" />
                  Fichier de référence pour les écarts
                </label>
                <select
                  id="ref-source-ia"
                  value={refSource}
                  onChange={(e) => setSourceRefChoisie(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-sm text-slate-800 dark:text-slate-100"
                >
                  {sourcesFichiers.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 p-4 space-y-1.5">
            <h2 className="text-sm font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              Vos données restent protégées
            </h2>
            <ul className="text-xs text-emerald-900/90 dark:text-emerald-200/90 space-y-1 list-disc pl-4">
              <li>L&apos;assistant reçoit un résumé du fichier, quelques lignes d&apos;exemple et les résultats des calculs, jamais le fichier entier.</li>
              <li>Les colonnes sensibles (noms, téléphones, e-mails…) sont masquées.</li>
              <li>Les calculs sont faits dans votre navigateur, sur toutes les lignes.</li>
              <li>Rien n&apos;est enregistré en ligne, sauf si vous enregistrez un projet.</li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Avatar() {
  return (
    <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white shadow-sm">
      <Sparkles className="w-4 h-4" />
    </span>
  );
}
