import { describe, expect, it } from "vitest";
import { normalizePersonName, personNameCorrection } from "@/lib/personName";

describe("person-name normalization", () => {
  it("preserves an issued invoice name on focus/blur without explicit edits", () => {
    expect(personNameCorrection("ANAND KUMAR", "ANAND KUMAR", false)).toBe("ANAND KUMAR");
  });
  it("normalizes a deliberate owner name correction", () => {
    expect(personNameCorrection("ANAND KUMAR", "v.s. mcDONALD", true)).toBe("V.S. McDonald");
  });
  it.each([
    ["anand KUMAR singh", "Anand Kumar Singh"],
    ["  anand   KUMAR\n singh  ", "Anand Kumar Singh"],
    ["d'souza", "D'Souza"],
    ["o'BRIEN", "O'Brien"],
    ["d’souza", "D’Souza"],
    ["mcDONALD", "McDonald"],
    ["macdonald", "MacDonald"],
    ["v.s. a.k. smith", "V.S. A.K. Smith"],
    ["anne-marie o'brien", "Anne-Marie O'Brien"],
    ["ali BIN salim", "Ali bin Salim"],
    ["juan DE cruz", "Juan de Cruz"],
    ["vincent VAN gogh", "Vincent van Gogh"],
    ["ahmed AL hassan", "Ahmed al Hassan"],
    ["al hassan", "Al Hassan"],
    ["ÉLODIE DUPONT", "Élodie Dupont"],
    ["", ""],
  ])("normalizes %s to %s", (before, after) => {
    expect(normalizePersonName(before)).toBe(after);
    expect(normalizePersonName(after)).toBe(after);
  });
});