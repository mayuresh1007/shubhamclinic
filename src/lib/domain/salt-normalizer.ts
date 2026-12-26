/**
 * Produces a deterministic, order-independent salt/strength key used to match
 * therapeutic substitutes across brands (e.g. "Paracetamol IP 650 mg" and
 * "Paracetamol 650mg" both normalize to "paracetamol-650mg").
 */
const PHARMACOPOEIA_NOISE = new Set([
  "ip",
  "bp",
  "usp",
  "nf",
  "sr",
  "er",
  "pr",
  "xr",
  "cr",
  "dr",
  "dt",
  "md",
  "hcl",
  "hydrochloride",
  "sodium",
  "potassium",
  "calcium",
  "trihydrate",
  "dihydrate",
  "monohydrate",
  "hemihydrate",
  "maleate",
  "fumarate",
  "tartrate",
  "succinate",
  "besylate",
  "mesylate",
  "w/v",
  "w/w",
  "tablets",
  "tablet",
  "capsules",
  "capsule",
  "chewable",
  "dispersible",
  "sustained",
  "extended",
  "release",
  "optizorb",
  "fast",
  "gastro",
  "resistant",
]);

function normalizeSingleComponent(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/(\d+(?:\.\d+)?)\s*(mcg|mg|gm|g|ml|iu|%)\b/g, (_, num: string, unit: string) => {
      const normalizedUnit = unit === "gm" ? "g" : unit;
      return `${num}${normalizedUnit}`;
    })
    .replace(/[^a-z0-9.%]+/g, " ")
    .trim();

  const tokens = cleaned
    .split(/\s+/)
    .filter((token) => token.length > 0 && !PHARMACOPOEIA_NOISE.has(token));

  return tokens.join("-");
}

export function normalizeSaltKey(composition: string, genericNameFallback?: string): string {
  const source = composition.trim() || genericNameFallback?.trim() || "";
  if (!source) return "";

  const parts = source
    .split("+")
    .map((part) => normalizeSingleComponent(part))
    .filter((part) => part.length > 0);

  if (parts.length === 0 && genericNameFallback?.trim()) {
    return normalizeSingleComponent(genericNameFallback);
  }

  parts.sort();
  return parts.join("+");
}
