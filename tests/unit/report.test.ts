import { describe, expect, it } from "vitest";
import { CONTACT_EMAIL } from "../../app/utils/contact";
import { buildReportMailLink } from "../../app/utils/report";

describe("buildReportMailLink", () => {
  it("prepares an e-mail that names what is reported", () => {
    const mailLink = new URL(
      buildReportMailLink({
        label: "Tournoi « Coupe & Co ? »",
        url: "https://petankup.example/tournaments/abc",
      }),
    );

    expect(mailLink.protocol).toBe("mailto:");
    expect(mailLink.pathname).toBe(CONTACT_EMAIL);
    expect(mailLink.searchParams.get("subject")).toBe(
      "Signalement : Tournoi « Coupe & Co ? »",
    );
    expect(mailLink.searchParams.get("body")).toContain(
      "https://petankup.example/tournaments/abc",
    );
  });

  it("encodes spaces as %20, since mail apps show a plus sign as is", () => {
    const mailLink = buildReportMailLink({ label: "Joueur « A+B »", url: "x" });
    expect(mailLink).not.toContain("+");
  });
});
