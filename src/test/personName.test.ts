import { describe, expect, it } from "vitest";
import { normalizePersonName } from "@/lib/personName";

describe("person-name normalization", () => {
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