import { describe, expect, it } from "vitest";
import { resolvePathAfterLogin } from "../../app/utils/path-after-login";

describe("resolvePathAfterLogin", () => {
  it("ramène à la page demandée, paramètres compris", () => {
    expect(resolvePathAfterLogin("/tournaments/abc")).toBe("/tournaments/abc");
    expect(resolvePathAfterLogin("/profile/abc?preview=stranger#journal")).toBe(
      "/profile/abc?preview=stranger#journal",
    );
  });

  it.each([null, undefined, ""])(
    "retombe sur l'accueil sans adresse retenue (%s)",
    (rememberedPath) => {
      expect(resolvePathAfterLogin(rememberedPath)).toBe("/");
    },
  );

  it.each(["https://example.com", "//example.com", "/\\example.com", "tournaments/abc"])(
    "refuse une adresse qui n'est pas un chemin interne (%s)",
    (rememberedPath) => {
      expect(resolvePathAfterLogin(rememberedPath)).toBe("/");
    },
  );

  it.each(["/login", "/confirm?code=abc", "/login#retour"])(
    "ne renvoie jamais vers une page de connexion (%s)",
    (rememberedPath) => {
      expect(resolvePathAfterLogin(rememberedPath)).toBe("/");
    },
  );
});
