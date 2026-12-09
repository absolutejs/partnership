const product = "(?:software|product|tool|platform|dashboard|system|app)";
const displayVerb = "(?:shows?|captures?|detects?|surfaces?|displays?|highlights?|tracks?|provides?|identif(?:y|ies)|generates?|records?)";
const passiveVerb = "(?:surfaced|shown|detected|provided|identified|generated|captured|displayed|tracked|recorded)";
const label = "([a-z0-9]+(?: [a-z0-9]+){0,6}?)";
const activeSignal = new RegExp(`\\b${product}\\s+(?:${displayVerb}\\s+(?:the )?${label} signals?\\b|makes?\\s+(?:the )?${label} signals? visible\\b)`, "gu");
const passiveSignal = new RegExp(`\\b(?:the|their|those|these) ${label} signals?\\s+(?:are |is )?${passiveVerb} (?:by|in|through) (?:(?:the|a|your|our|their) )?${product}\\b`, "gu");

function supportsSignal(description: string, sources: readonly string[]): boolean {
  const words = description.split(" ");
  const last = words.pop()!;
  const singular = last.replace(/(?<![sui])s$/u, "");
  const phrase = [...words, singular + "s?"].join(" ");
  const attributed = new RegExp(
    `(?:\\b${product}\\s+|^\\s*)${displayVerb}\\s+(?:the |a |an )?${phrase}(?: signals?)?(?=$|[,:]|\\s+(?:in|from|for|with|using|on|at|and|or|by|via|across)\\b)`
      + `|\\b${phrase}(?: signals?)?\\s+(?:is |are )?${passiveVerb} (?:by|in|through) (?:(?:the|our) )?${product}\\b`
      + `|\\b${product} makes? (?:the )?${phrase} signals? visible\\b`, "u");
  return sources.some(source => source.split(/[.!?;\n]/u).some(sentence =>
    !/\b(?:no|not|never|cannot|can't|couldn't|doesn't|don't|isn't|aren't|without|lack(?:s|ing)?|unable|except|if|might|would|wish|hypothetical|roadmap|planned|planning|plan to|plans to)\b/u.test(sentence)
    && attributed.test(sentence)));
}

/** Detect explicit attributions of a named signal to software. Pass only trusted
 * descriptions of the sender's capabilities. Unrecognized constructions remain
 * subject to semantic review. Product names with ordinary casing can be supplied. */
export function senderSignalCapabilityIssue(copy: string, senderSources: readonly string[], productNames: readonly string[] = []): string | undefined {
  const names = productNames.map(name => name.trim()).filter(Boolean).map(name => RegExp.escape(name));
  const named = names.length ? new RegExp(`(?<![\\p{L}\\p{N}_])(?:${names.join("|")})(?![\\p{L}\\p{N}_])`, "giu") : null;
  const normalize = (value: string) => {
    const text = named ? value.replace(named, "software") : value.replace(/\b[A-Z][a-z0-9]+[A-Z][A-Za-z0-9]*\b/gu, "software");
    return text
      .replace(/\\([^\w\s])/gu, "$1").replace(/[‐‑–—-]/gu, " ").replace(/[’]/gu, "'").toLowerCase();
  };
  const text = normalize(copy);
  const sources = senderSources.map(normalize);
  for (const pattern of [activeSignal, passiveSignal]) {
    for (const match of text.matchAll(pattern)) {
      const description = match[1] ?? match[2];
      if (description && !supportsSignal(description, sources))
        return `The sender evidence does not establish that the product provides “${description} signals”. Describe the documented capability or identify who supplies the observation.`;
    }
  }
  return undefined;
}
