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
