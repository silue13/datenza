// public/sw.js — mode hors ligne de DATENZA.
//
// Enregistré par app/components/PwaUpdater.tsx sous l'adresse /sw.js?v=<version du site> : chaque mise en ligne
// installe donc un nouveau service worker, qui renouvelle le cache des pages.
//
// Stratégies :
// - pages (navigation) : réseau d'abord (contenu toujours à jour), copie en cache ; sans réseau, la copie en cache ;
// - fichiers de l'application (/_next/static, au nom unique) : cache d'abord, ils ne changent jamais ;
// - autres fichiers du site (icônes, contours de la carte…) : la copie en cache tout de suite, mise à jour en fond ;
// - jamais en cache : /api (IA, sources en direct, partage), installateurs, version.json, autres sites.
// Les fichiers importés par l'utilisateur ne passent jamais par ici : ils restent dans son navigateur.

const VERSION = new URL(self.location.href).searchParams.get("v") || "dev";
const CACHE_PAGES = `datenza-pages-${VERSION}`;
const CACHE_STATIQUE = "datenza-statique"; // noms de fichiers uniques : partagé entre les versions
const CACHE_FICHIERS = `datenza-fichiers-${VERSION}`;
const MAX_STATIQUE = 400;

const PAGES = ["/", "/analyse", "/assistant-ia", "/fusion", "/projets", "/parametres", "/compte"];
const FICHIERS = ["/manifest.webmanifest", "/icon-192.png", "/icon-512.png", "/apple-touch-icon.png", "/geo/ci-regions.json", "/geo/ci-districts.json"];
const DELAI_RESEAU_MS = 4000;

/** Adresses des scripts et styles de l'application cités dans une page HTML. */
function ressourcesDe(html) {
  const trouvees = new Set();
  for (const m of html.matchAll(/\/_next\/static\/[^"'\s)\\]+/g)) trouvees.add(m[0]);
  return [...trouvees];
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const pages = await caches.open(CACHE_PAGES);
      const statique = await caches.open(CACHE_STATIQUE);
      const fichiers = await caches.open(CACHE_FICHIERS);
      const ressources = new Set();
      // Chaque page et tout ce qu'il faut pour l'afficher : l'application s'ouvre ensuite sans réseau.
      // Une page qui échoue n'empêche pas l'installation (elle sera mise en cache à la première visite).
      await Promise.all(
        PAGES.map(async (page) => {
          try {
            const rep = await fetch(page, { cache: "no-store" });
            if (!rep.ok) return;
            ressourcesDe(await rep.clone().text()).forEach((r) => ressources.add(r));
            await pages.put(page, rep);
          } catch {
            // hors ligne pendant l'installation : on réessaiera
          }
        }),
      );
      // Toutes les autres parties de l'application, y compris celles chargées à la demande (liste produite
      // après chaque construction par scripts/manifeste-hors-ligne.mjs)
      try {
        const liste = await fetch("/hors-ligne.json", { cache: "no-store" });
        if (liste.ok) ((await liste.json()).fichiers || []).forEach((f) => ressources.add(f));
      } catch {
        // liste absente : seules les ressources citées par les pages sont enregistrées
      }
      const dejaLa = new Set((await statique.keys()).map((r) => new URL(r.url).pathname));
      const aTelecharger = [...ressources].filter((r) => !dejaLa.has(r));
      // Par petits groupes, pour ne pas saturer une connexion mobile
      for (let i = 0; i < aTelecharger.length; i += 6) {
        await Promise.all(aTelecharger.slice(i, i + 6).map((r) => statique.add(r).catch(() => {})));
      }
      await Promise.all(FICHIERS.map((f) => fichiers.add(f).catch(() => {})));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const gardes = new Set([CACHE_PAGES, CACHE_STATIQUE, CACHE_FICHIERS]);
      for (const nom of await caches.keys()) if (nom.startsWith("datenza-") && !gardes.has(nom)) await caches.delete(nom);
      // Le cache des fichiers de l'application garde les anciennes versions un temps (onglets restés ouverts) : on le borne
      const statique = await caches.open(CACHE_STATIQUE);
      const cles = await statique.keys();
      for (const cle of cles.slice(0, Math.max(0, cles.length - MAX_STATIQUE))) await statique.delete(cle);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

function jamaisEnCache(url) {
  return (
    url.pathname.startsWith("/api/") ||
    url.pathname === "/version.json" ||
    url.pathname === "/hors-ligne.json" ||
    url.pathname === "/sw.js" ||
    /\.(apk|msi|dmg)$/i.test(url.pathname)
  );
}

/** Réseau d'abord, avec un délai : sur une connexion très lente, la copie en cache s'affiche au bout de 4 s. */
async function pageReseauDabord(requete) {
  const cache = await caches.open(CACHE_PAGES);
  const url = new URL(requete.url);
  const cle = url.pathname; // les paramètres (?source=…) n'ont pas d'effet sur le HTML de la page
  const reseau = fetch(requete).then((rep) => {
    if (rep.ok && rep.type === "basic") cache.put(cle, rep.clone()).catch(() => {});
    return rep;
  });
  try {
    return await Promise.race([
      reseau,
      new Promise((_, rejeter) => setTimeout(() => rejeter(new Error("lent")), DELAI_RESEAU_MS)),
    ]);
  } catch {
    const enCache = (await cache.match(cle)) || (await caches.match(cle));
    if (enCache) return enCache;
    try {
      return await reseau; // pas de copie : on attend quand même le réseau
    } catch {
      // Page jamais enregistrée : un message clair plutôt qu'une autre page à sa place
      return new Response(PAGE_HORS_LIGNE, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
    }
  }
}

async function statiqueCacheDabord(requete) {
  const cache = await caches.open(CACHE_STATIQUE);
  const enCache = await cache.match(requete);
  if (enCache) return enCache;
  const rep = await fetch(requete);
  if (rep.ok) cache.put(requete, rep.clone()).catch(() => {});
  return rep;
}

async function fichierPuisMiseAJour(requete) {
  const cache = await caches.open(CACHE_FICHIERS);
  const enCache = await cache.match(requete);
  const reseau = fetch(requete)
    .then((rep) => {
      if (rep.ok && rep.type === "basic") cache.put(requete, rep.clone()).catch(() => {});
      return rep;
    })
    .catch(() => undefined);
  return enCache || (await reseau) || Response.error();
}

self.addEventListener("fetch", (event) => {
  const requete = event.request;
  if (requete.method !== "GET") return;
  const url = new URL(requete.url);
  if (url.origin !== self.location.origin || jamaisEnCache(url)) return;
  // Données de navigation interne de Next.js (RSC) : réseau seulement. Sans réseau, Next.js recharge
  // la page entière, qui est alors servie depuis le cache ci-dessous.
  if (requete.headers.get("RSC") || url.searchParams.has("_rsc")) return;
  // Scripts des Web Workers : Next.js leur passe sa configuration dans la fin de l'adresse (#params=…),
  // qu'une réponse servie d'ici ferait perdre. Sans réseau, le calcul se fait alors directement sur la page.
  if (requete.destination === "worker" || requete.destination === "sharedworker") return;

  if (requete.mode === "navigate") event.respondWith(pageReseauDabord(requete));
  else if (url.pathname.startsWith("/_next/static/")) event.respondWith(statiqueCacheDabord(requete));
  else event.respondWith(fichierPuisMiseAJour(requete));
});

const PAGE_HORS_LIGNE = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>DATENZA — hors ligne</title><style>body{font-family:system-ui,sans-serif;background:#0f172a;color:#e2e8f0;display:grid;place-items:center;min-height:100vh;margin:0;padding:16px;text-align:center}
button{margin-top:16px;padding:10px 18px;border:0;border-radius:10px;background:#2563eb;color:#fff;font-weight:600;cursor:pointer}</style></head>
<body><main><h1>Pas de connexion</h1><p>Cette page n'a pas encore été enregistrée pour une utilisation hors ligne.<br>Reconnectez-vous puis réessayez.</p>
<button onclick="location.reload()">Réessayer</button> <a href="/" style="display:block;margin-top:12px;color:#93c5fd">Retour à l'accueil</a></main></body></html>`;
