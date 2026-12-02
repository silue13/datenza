import { describe, expect, it } from "vitest";
import infoVersion from "../public/version.json";
import { TELECHARGEMENTS } from "./telechargements";

describe("liens de téléchargement", () => {
  it("portent tous le numéro de version de public/version.json", () => {
    for (const { href } of Object.values(TELECHARGEMENTS)) expect(href).toMatch(new RegExp(`\\?v=${infoVersion.versionCode}$`));
  });

  it("concordent avec le lien annoncé à l'application Android pour la mise à jour", () => {
    expect(infoVersion.url.endsWith(TELECHARGEMENTS.android.href)).toBe(true);
  });
});
