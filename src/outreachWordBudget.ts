/** Count the preserved ask and signature against the full message limit.
 * Interpret explicit English upper bounds only. Leave approximate targets,
 * minimums and limits on individual fields to the writer. */
export function outreachWordBudget(instruction: string, maximum: number, reserved: string[] = []) {
  if (!Number.isSafeInteger(maximum) || maximum < 1) throw new RangeError("Invalid outreach word limit");
  let limit = maximum;
  const bounds = /\b(under|fewer than|less than|below|at most|up to|no more than|maximum of|max(?:imum)?|limit(?:ed)? to)\s+(\d+)\s+words?\b|\b(\d+)\s+words?\s+(?:max(?:imum)?|or (?:less|fewer))\b/giu;
  for (const match of instruction.matchAll(bounds)) {
    const prefix = instruction.slice(0, match.index).split(/[.!?;\n,]/u).at(-1) ?? "";
    const suffix = instruction.slice(match.index + match[0].length);
    if (/\b(?:subject|opening|paragraph|sentence|signature|headline|title|ask|greeting|each|ignore|avoid|not|don['’]t)\b/iu.test(prefix) ||
        /^\s+(?:each|per\b|(?:in|for) (?:the |each )?(?:subject|opening|paragraph|sentence|signature|headline|title|ask|greeting)\b)/iu.test(suffix)) continue;
    const strict = /^(?:under|fewer than|less than|below)$/iu.test(match[1] ?? "");
    limit = Math.min(limit, Math.max(0, Number(match[2] ?? match[3]) - Number(strict)));
  }
  const preserved = reserved.join(" ").trim().split(/\s+/u).filter(Boolean).length;
  return { limit, available: Math.max(0, limit - preserved) };
}
