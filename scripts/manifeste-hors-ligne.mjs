// scripts/manifeste-hors-ligne.mjs — lancé automatiquement après « npm run build » (script postbuild).
// Liste tous les fichiers de l'application produits par la construction (.next/static) dans public/hors-ligne.json.
// Le service worker (public/sw.js) les télécharge à l'installation : même les parties chargées à la demande
// (exports Excel, PowerPoint, Word, carte…) fonctionnent ensuite sans réseau.
import { readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const racine = join(process.cwd(), ".next", "static");
const fichiers = [];
let taille = 0;

function parcourir(dossier) {
  for (const nom of readdirSync(dossier)) {
    const chemin = join(dossier, nom);
    const info = statSync(chemin);
    if (info.isDirectory()) parcourir(chemin);
    else if (!nom.endsWith(".map")) {
      fichiers.push("/_next/static/" + relative(racine, chemin).split(sep).join("/"));
      taille += info.size;
    }
  }
}

try {
  parcourir(racine);
} catch {
  console.warn("manifeste hors ligne : dossier .next/static introuvable, rien n'est listé.");
}
fichiers.sort();
writeFileSync(join(process.cwd(), "public", "hors-ligne.json"), JSON.stringify({ fichiers }) + "\n");
console.log(`Mode hors ligne : ${fichiers.length} fichiers listés (${(taille / 1048576).toFixed(1)} Mo avant compression).`);
