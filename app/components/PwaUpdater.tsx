"use client";

import { useEffect } from "react";
import { estVersionPerimee, rechargerPourNouvelleVersion } from "../../lib/erreurs";

export default function PwaUpdater() {
  // Code chargé à la demande (export Word, carte…) introuvable après une mise en ligne : on recharge la nouvelle version
  useEffect(() => {
    // Sans réseau, un morceau introuvable ne signifie pas une nouvelle version : recharger ne servirait à rien
    const surRejet = (e: PromiseRejectionEvent) => {
      if (navigator.onLine && estVersionPerimee(e.reason)) rechargerPourNouvelleVersion();
    };
    const surErreur = (e: ErrorEvent) => {
      if (navigator.onLine && estVersionPerimee(e.error ?? e.message)) rechargerPourNouvelleVersion();
    };
    window.addEventListener("unhandledrejection", surRejet);
    window.addEventListener("error", surErreur);
    return () => {
      window.removeEventListener("unhandledrejection", surRejet);
      window.removeEventListener("error", surErreur);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    // En développement, un cache rendrait les modifications invisibles : aucun service worker
    if (process.env.NODE_ENV !== "production") return;

    // Une mise à jour remplace un service worker déjà actif ; la toute première installation, non
    const avaitUnControleur = Boolean(navigator.serviceWorker.controller);
    let rechargementPrevu = false;
    const rechargerQuandMasque = () => {
      if (document.visibilityState === "hidden") window.location.reload();
    };

    // Mode hors ligne (public/sw.js). L'adresse porte la version du site : chaque mise en ligne installe
    // un nouveau service worker, qui renouvelle les pages enregistrées.
    const version = process.env.NEXT_PUBLIC_VERSION_SITE ?? "1";
    navigator.serviceWorker
      .register(`/sw.js?v=${encodeURIComponent(version)}`, { scope: "/" })
      .then((registration) => registration.update())
      .catch(() => {
        // Navigation privée, stockage plein… : l'application fonctionne simplement sans mode hors ligne
      });

    // Nouvelle version active : on ne recharge jamais sous les yeux de l'utilisateur (travail en cours),
    // seulement quand l'onglet passe en arrière-plan. Les données importées sont conservées dans le navigateur.
    const surNouvelleVersion = () => {
      if (!avaitUnControleur || rechargementPrevu) return;
      rechargementPrevu = true;
      document.addEventListener("visibilitychange", rechargerQuandMasque);
    };
    navigator.serviceWorker.addEventListener("controllerchange", surNouvelleVersion);

    // Revérifier quand l'utilisateur revient sur l'application
    const verifierAuRetour = () => {
      navigator.serviceWorker.getRegistration().then((reg) => reg?.update()).catch(() => {});
    };
    window.addEventListener("focus", verifierAuRetour);

    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", surNouvelleVersion);
      document.removeEventListener("visibilitychange", rechargerQuandMasque);
      window.removeEventListener("focus", verifierAuRetour);
    };
  }, []);

  return null;
}