/** Report a host-designated term when the reader first sees it without a definition.
 * Hosts choose the terms using their writing policy and supply established vocabulary
 * from the intended reader or an explicit author preference.
 */
export function recipientTerminologyIssues(
  text: string,
  vocabulary: {
    terms: readonly { term: string; explanation: string }[];
    establishedTerms?: readonly string[];
  },
): string[] {
  const established = new Set(vocabulary.establishedTerms?.map(term => term.trim()));
  const issues = new Set<string>();
  for (const entry of vocabulary.terms) {
    const term = entry.term.trim();
    if (!term || established.has(term)) continue;
    // Preserve capitalization: an abbreviation may also be an ordinary word.
    const token = new RegExp(`(?<![\\p{L}\\p{N}_])${RegExp.escape(term)}(?![\\p{L}\\p{N}_])`, "u");
    const first = token.exec(text);
    if (!first) continue;
    const explanation = entry.explanation.trim();
    const phrase = explanation.split(/\s+/u).map(word => RegExp.escape(word)).join("\\s+");
    const before = text.slice(0, first.index);
    const after = text.slice(first.index + first[0].length);
    // Both "full name (TERM)" and "TERM (full name)" define the first use.
    if (explanation && (
      (new RegExp(`(?<![\\p{L}\\p{N}_])${phrase}\\s*\\(\\s*$`, "iu").test(before) && /^\s*\)/u.test(after))
      || new RegExp(`^\\s*\\(\\s*${phrase}\\s*\\)`, "iu").test(after)
    )) continue;
    issues.add(`Explain “${term}” at first use or use plain wording.`);
  }
  return [...issues];
}

/** Restore a verified mixed-case brand in prose, without changing addresses,
 * URLs, code identifiers, abbreviations or ordinary title-cased words. */
export function restoreBrandCasing(text: string, officialName?: string, options?: { joinTitleCaseWords?: boolean }): string {
  const name = officialName?.trim();
  if (!name || !/\p{Ll}\p{Lu}/u.test(name) || !/^[\p{L}\p{N}]+$/u.test(name)) return text;
  // Only join the exact title-cased split of the verified name when the
  // caller knows the passage is about that entity. Leave ordinary prose alone.
  const split = options?.joinTitleCaseWords ? name.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2") : name;
  const pattern = split === name ? RegExp.escape(name) : `(?:${RegExp.escape(name)}|${RegExp.escape(split)})`;
  const token = new RegExp(`(?<![\\p{L}\\p{N}_@./#-])${pattern}(?![\\p{L}\\p{N}_@/-]|\\.[\\p{L}\\p{N}])`, "giu");

  return text.replace(token, (word: string, offset: number) => {
    if (word.includes(" ") && word !== split) return word;
    const start = text.lastIndexOf(" ", offset - 1) + 1;
    const prefix = text.slice(start, offset).split(/\s/u).pop() ?? "";
    if (/[:=?&%`]/u.test(prefix) || word === word.toUpperCase()) return word;

    return name;
  });
}
