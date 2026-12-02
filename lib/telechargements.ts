// lib/telechargements.ts — liens vers les installateurs de DATENZA, au même endroit pour tout le site.
//
// Le numéro de version vient de public/version.json, le fichier que lit aussi l'application Android pour proposer
// une mise à jour. Le paramètre ?v= change à chaque nouvelle version : un navigateur ou un téléphone ne peut donc
// pas resservir un ancien APK gardé en cache. Pour publier une version : remplacer le fichier dans public/ et
// augmenter versionCode dans public/version.json, rien d'autre.
import infoVersion from "../public/version.json";

export const VERSION_APPLICATION = { code: infoVersion.versionCode, nom: infoVersion.versionName };

const avecVersion = (chemin: string) => `${chemin}?v=${infoVersion.versionCode}`;

export const TELECHARGEMENTS = {
  android: { href: avecVersion("/datenza.apk"), nomFichier: "DATENZA.apk" },
  windows: { href: avecVersion("/datenza.msi"), nomFichier: "DATENZA-Setup.msi" },
  mac: { href: avecVersion("/datenza.dmg"), nomFichier: "DATENZA.dmg" },
} as const;
