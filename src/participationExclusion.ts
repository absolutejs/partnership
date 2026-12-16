/** A proposal can assign work without evidence of an existing commitment.
 * Claiming that a party has no part in an activity is a separate boundary.
 * This conservative check identifies wording to review. It never approves
 * the rest of a sentence or infers an exclusion from a positive description.
 */
const role = /\b(?:(?:takes?|took|taking) no part in|(?:has|have|had|having) no (?:role|involvement|part) in|(?:does|do|did|will|would|can) not (?:participate in|take part in|handle)|(?:is|are|was|were|will be) (?:not involved in|excluded from))\s+[^.!?;,:\n]+/giu;
const normalize = (text: string) => text.trim().toLowerCase().replace(/\s+/gu, " ");
const clause = (prefix: string) => prefix.split(/[.!?;,:\n]/u).at(-1)!.trim();
const activity = (phrase: string) => phrase.replace(/^.*?\s+(?:in|from|handle)\s+/iu, "");
const actionVerb = /^(?:supplies|shares|provides|sends|presents|prepares|delivers|offers|hosts|contributes|records|publishes|brings|reviews|creates|sets|leads|coordinates|handles|manages|reports|collects|runs|organizes|supports|makes|gives|uses|receives)\b/iu;
const independent = /\b(?:and|or|but|unless|except|if|until|because|when|while|provided|subject to|only|after|before|during|under|with|for|to|on|by)\b/iu;

export function unsupportedParticipationExclusion(text: string, excerpts: readonly string[]) {
  for (const match of text.matchAll(role)) {
    const phrase = match[0].trimEnd();
    const start = match.index;
    const prefix = text.slice(0, start);
    const lead = clause(prefix);
    const task = activity(phrase);
    // Require the cited boundary to name the same actor and activity.
    // Only the simple subject directly before the predicate or the start
    // of a coordinated action can identify the actor here.
    if (lead && task && excerpts.some(source => Array.from(source.matchAll(role)).some(citation => {
      const actor = normalize(clause(source.slice(0, citation.index)));
      return actor && (normalize(lead) === actor || (normalize(lead).startsWith(actor + " ") && actionVerb.test(normalize(lead).slice(actor.length + 1)))) &&
        normalize(activity(citation[0])) === normalize(task);
    }))) continue;

    // A single terminal coordinated predicate can be removed without
    // rewriting the positive action. Leave conditions and lists to review.
    const conjunction = /\s+and\s+$/iu.exec(prefix);
    const tail = text.slice(start + phrase.length);
    if (conjunction && !/\b(?:not|never|no|unless|neither|either)\b/iu.test(lead) && lead.split(/\s+/u).length >= 4 &&
        /^[.]?\s*$/u.test(tail) && !independent.test(task) &&
        /^[\p{L}-]+(?: [\p{L}-]+){0,3}$/u.test(task) &&
        /^(?:takes?|has|have|does|do|is|are)\b/iu.test(phrase)) {
      return { phrase, removableSuffix: conjunction[0] + phrase };
    }
    return { phrase };
  }
}
