/** Person names only: never use for a company, reference, note or address. */
export function normalizePersonName(value: string): string {
  const particles = new Set(["bin", "de", "van", "al"]);
  const capitalize = (part: string) => part.replace(/(^|[^\p{L}\p{N}])(\p{L})/gu, (_match, prefix: string, letter: string) => prefix + letter.toUpperCase());
  return value.toLowerCase().trim().replace(/\s+/g, " ").split(" ").map((word, index) => {
    if (index > 0 && particles.has(word)) return word;
    return word.split("-").map((part) => {
      if (/^(\p{L}\.)+\p{L}?\.?$/u.test(part)) return part.toUpperCase();
      if (/^mc\p{L}{2,}$/u.test(part)) return "Mc" + capitalize(part.slice(2));
      if (/^mac\p{L}{3,}$/u.test(part)) return "Mac" + capitalize(part.slice(3));
      return capitalize(part);
    }).join("-");
  }).join(" ");
}

/** An issued invoice snapshot changes only when its name was explicitly edited. */
export function personNameCorrection(original: string, draft: string, explicitlyEdited: boolean): string {
  return explicitlyEdited ? normalizePersonName(draft) : original;
}