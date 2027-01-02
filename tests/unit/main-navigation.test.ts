import { describe, expect, it } from "vitest";
import { mainTabOf } from "../../app/utils/main-navigation";

const MY_USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";

function tabOfPath(path: string, currentUserId: string | null = MY_USER_ID) {
  return mainTabOf({ path, isProfilePreview: false }, currentUserId);
}

describe("mainTabOf", () => {
  it("reconnaît l'accueil", () => {
    expect(tabOfPath("/")).toBe("home");
  });

  it("reconnaît son propre profil, avec ou sans barre finale", () => {
    expect(tabOfPath(`/profile/${MY_USER_ID}`)).toBe("profile");
    expect(tabOfPath(`/profile/${MY_USER_ID}/`)).toBe("profile");
  });

  it("ne montre pas d'onglet sur le profil d'un autre joueur", () => {
    expect(tabOfPath(`/profile/${OTHER_USER_ID}`)).toBeNull();
  });

  it("ne montre pas d'onglet sur l'aperçu de son profil", () => {
    const previewPage = {
      path: `/profile/${MY_USER_ID}`,
      isProfilePreview: true,
    };
    expect(mainTabOf(previewPage, MY_USER_ID)).toBeNull();
  });

  it.each(["/tournaments/new", "/free-matches/new", "/account", "/friends"])(
    "ne montre pas d'onglet sur %s",
    (path) => {
      expect(tabOfPath(path)).toBeNull();
    },
  );

  it("ne montre pas d'onglet sans compte", () => {
    expect(tabOfPath("/", null)).toBeNull();
  });
});
