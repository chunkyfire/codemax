import { describe, expect, it } from "vitest";
import { passwordMatches } from "@/lib/gate.server";

describe("site gate", () => {
  it("accepts only the exact shared password", () => {
    expect(passwordMatches("beispiel-passwort", "beispiel-passwort")).toBe(true);
    expect(passwordMatches("Beispiel-Passwort", "beispiel-passwort")).toBe(false);
    expect(passwordMatches("beispiel-passwortt", "beispiel-passwort")).toBe(false);
    expect(passwordMatches("", "beispiel-passwort")).toBe(false);
  });
  it("never throws on length mismatch (timing-safe)", () => {
    expect(passwordMatches("a", "ein-deutlich-laengeres-passwort")).toBe(false);
  });
});
