"use client";

import { useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";

function abonner(rappel: () => void) {
  window.addEventListener("online", rappel);
  window.addEventListener("offline", rappel);
  return () => {
    window.removeEventListener("online", rappel);
    window.removeEventListener("offline", rappel);
  };
}

/** Bandeau affiché tant que l'appareil n'a pas de connexion : ce qui marche encore, ce qui attend le réseau. */
export default function BandeauHorsLigne() {
  // Côté serveur et au premier affichage : considéré en ligne (pas de bandeau qui clignote au chargement)
  const enLigne = useSyncExternalStore(abonner, () => navigator.onLine, () => true);
  if (enLigne) return null;
  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-xl flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 shadow-lg dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
    >
      <WifiOff className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
      <p>
        <strong>Hors ligne.</strong> Vos fichiers, analyses, graphiques et exports restent utilisables. L&apos;assistant IA, les
        comptes, les projets enregistrés et les sources en direct reviendront avec la connexion.
      </p>
    </div>
  );
}
