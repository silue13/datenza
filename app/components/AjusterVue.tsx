"use client";
import { useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import { AVANT_IMPRESSION, type DetailAvantImpression } from "../../lib/impression";

/** Attend que les tuiles visibles du fond de carte soient chargées (au plus `delaiMax` ms). */
function attendreTuiles(conteneur: HTMLElement, delaiMax = 3000): Promise<void> {
  return new Promise((resolve) => {
    const debut = Date.now();
    const verifier = () => {
      const enAttente = conteneur.querySelector(".leaflet-tile-pane img.leaflet-tile:not(.leaflet-tile-loaded)");
      if (!enAttente || Date.now() - debut > delaiMax) resolve();
      else setTimeout(verifier, 100);
    };
    // Laisse à Leaflet le temps de demander les tuiles du nouveau cadrage
    setTimeout(verifier, 150);
  });
}

/**
 * Recadre la carte sur les lieux localisés, qu'ils soient en Côte d'Ivoire ou ailleurs dans le monde.
 *
 * Avant l'impression, la carte est remise sur ce cadrage même si l'utilisateur l'a déplacée ou zoomée :
 * - bouton « Imprimer » de l'application : recadrage, attente des tuiles puis `onPreteAImprimer`, qui fige la carte en image ;
 * - impression lancée par le navigateur (Ctrl+P) : recadrage immédiat de la carte affichée.
 *
 * Le recadrage se fait sans animation : un zoom animé de Leaflet programme un minuteur de 250 ms
 * que `map.remove()` n'annule pas. Si la carte est démontée entre-temps (changement de `key` du
 * MapContainer : colonne, période, cercles/zones), ce minuteur s'exécute sur une carte détruite et
 * lève « Cannot read properties of undefined (reading '_leaflet_pos') ».
 */
export default function AjusterVue({
  points,
  onPreteAImprimer,
}: {
  points: { lat: number; lng: number }[];
  onPreteAImprimer?: (conteneur: HTMLElement) => Promise<void>;
}) {
  const map = useMap();
  const rappel = useRef(onPreteAImprimer);
  useEffect(() => {
    rappel.current = onPreteAImprimer;
  }, [onPreteAImprimer]);

  useEffect(() => {
    if (points.length === 0) return;
    let actif = true;

    // Carte démontée, ou conteneur détaché du DOM
    const disponible = () => actif && !!(map as unknown as { _mapPane?: HTMLElement })._mapPane && !!map.getContainer()?.isConnected;

    const recadrer = () => {
      if (!disponible()) return;
      map.invalidateSize({ animate: false });
      if (points.length === 1) {
        map.setView([points[0].lat, points[0].lng], 6, { animate: false });
        return;
      }
      map.fitBounds(
        points.map((p) => [p.lat, p.lng] as [number, number]),
        { padding: [30, 30], maxZoom: 8, animate: false }
      );
    };

    map.whenReady(recadrer);

    const avantImpressionApplication = (e: Event) => {
      const { attendre } = (e as CustomEvent<DetailAvantImpression>).detail;
      if (!disponible()) return;
      recadrer();
      const conteneur = map.getContainer();
      attendre(attendreTuiles(conteneur).then(() => (disponible() && rappel.current ? rappel.current(conteneur) : undefined)));
    };
    const apresImpression = () => {
      if (disponible()) map.invalidateSize({ animate: false });
    };

    // Carte masquée puis réaffichée (changement d'étape, préparation de l'impression) : Leaflet doit relire sa taille
    let tailleConnue = "";
    const observateur =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(([entree]) => {
            const { width, height } = entree.contentRect;
            const taille = `${Math.round(width)}x${Math.round(height)}`;
            if (!width || !height || taille === tailleConnue) return;
            const premiere = tailleConnue === "";
            tailleConnue = taille;
            if (!premiere && disponible()) map.invalidateSize({ animate: false });
          })
        : null;
    observateur?.observe(map.getContainer());

    // La mise en page d'impression (carte moins haute) n'est appliquée qu'après « beforeprint » : on recadre aussi à ce moment-là
    const mediaImpression = window.matchMedia?.("print");
    const changementImpression = (e: MediaQueryListEvent) => (e.matches ? recadrer() : apresImpression());

    window.addEventListener(AVANT_IMPRESSION, avantImpressionApplication);
    window.addEventListener("beforeprint", recadrer);
    window.addEventListener("afterprint", apresImpression);
    mediaImpression?.addEventListener?.("change", changementImpression);
    return () => {
      actif = false;
      observateur?.disconnect();
      window.removeEventListener(AVANT_IMPRESSION, avantImpressionApplication);
      window.removeEventListener("beforeprint", recadrer);
      window.removeEventListener("afterprint", apresImpression);
      mediaImpression?.removeEventListener?.("change", changementImpression);
    };
  }, [map, points]);
  return null;
}
