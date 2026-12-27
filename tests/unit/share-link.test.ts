import { describe, expect, it } from "vitest";
import { buildTournamentShareLink } from "../../app/utils/share-link";

describe("buildTournamentShareLink", () => {
  it("points to the tournament page, without tab nor query", () => {
    expect(buildTournamentShareLink("https://petankup.example", "abc")).toBe(
      "https://petankup.example/tournaments/abc",
    );
  });

  it("accepts an origin that ends with a slash", () => {
    expect(buildTournamentShareLink("http://localhost:3000/", "abc")).toBe(
      "http://localhost:3000/tournaments/abc",
    );
  });
});
