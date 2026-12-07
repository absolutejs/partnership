/** Host adapters retain control of authorized sources, storage, billing and delivery. */
export type OutreachResearchRoute<Evidence> = {
  id: string;
  research: (question: string) => Promise<{
    status: "complete" | "partial" | "unavailable";
    evidence: Evidence[];
  }>;
};

export type OutreachResearchAttempt = {
  route: string;
  question: string;
  status: "complete" | "partial" | "unavailable";
  evidenceCount: number;
};

export type OutreachDecision<Plan> =
  | { status: "ready"; plan: Plan }
  | { status: "hypothesis"; plan: Plan; question: string }
  | { status: "missing"; question: string };

/** Resolve an opportunity before writing. Each relevant route gets one bounded
 * attempt at the outstanding question. Errors from billing or cancellation
 * propagate. An interrupted search cannot establish research exhaustion. */
export async function prepareOutreachOpportunity<Evidence, Plan>(input: {
  evidence: readonly Evidence[];
  routes: readonly OutreachResearchRoute<Evidence>[];
  evidenceKey?: (evidence: Evidence) => string;
  assess: (evidence: readonly Evidence[]) => Promise<OutreachDecision<Plan>>;
}) {
  const evidence = [...input.evidence];
  const seen = input.evidenceKey ? new Set(evidence.map(input.evidenceKey)) : null;
  const attempts: OutreachResearchAttempt[] = [];
  let decision = await input.assess(evidence);
  for (const route of input.routes) {
    if (decision.status === "ready") break;
    const question = decision.question;
    const result = await route.research(question);
    attempts.push({ route: route.id, question, status: result.status, evidenceCount: result.evidence.length });
    const added = result.evidence.filter(fact => {
      if (!seen || !input.evidenceKey) return true;
      const key = input.evidenceKey(fact);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (added.length) {
      evidence.push(...added);
      decision = await input.assess(evidence);
    }
  }

  if (decision.status !== "ready" && attempts.some(attempt => attempt.status !== "complete")) {
    return { status: "interrupted" as const, question: decision.question, attempts, evidence };
  }
  return { ...decision, attempts, evidence };
}
