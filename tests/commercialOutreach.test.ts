import { expect, test } from "bun:test";
import { assessCommercialOpportunity, writeCommercialOutreach, type CommercialOpportunity } from "../src/commercialOutreach";
import type { PartnershipContext } from "../src/ai";

const evidence = [{ id: "recipient", text: "Repairs vintage looms for textile mills." }, { id: "sender", text: "Makes replacement shuttles." }];
const plan: CommercialOpportunity = {
  clients: "textile mills", kpi: "loom downtime", mechanism: "replacement shuttles", idea: "stage shuttles at service sites", example: "partner", reason: "repair channel",
  recipientEvidence: { source: "recipient", quote: evidence[0]!.text }, senderEvidence: { source: "sender", quote: evidence[1]!.text }, comparableResult: null,
};
const draft = { subject: "loom downtime", paragraphs: ["Can your service sites stock replacement shuttles?", "Want the stocking plan?"] };
const calls = (...responses: unknown[]): PartnershipContext => ({
  async generateObject(request) {
    if (!responses.length) throw Error("Unexpected extra call");
    return { object: request.validate(responses.shift()) };
  },
});
test("failed evidence selection cannot introduce a new source", async () => {
  const candidate = { ...plan, senderEvidence: "2", recipientEvidence: "3" };
  await expect(assessCommercialOpportunity({ evidence, policy: "" }, calls({ status: "ready", plan: candidate, question: null }))).rejects.toThrow();
  candidate.recipientEvidence = "1";
  const accepted = await assessCommercialOpportunity({ evidence, policy: "" }, calls({ status: "ready", plan: candidate, question: null }));
  expect(accepted.status === "ready" && accepted.plan.recipientEvidence).toEqual(plan.recipientEvidence);
});
test("unresolvable optional proof falls back to a prepared deliverable", async () => {
  const selected = { ...plan, recipientEvidence: 1, senderEvidence: "2", comparableResult: "absent" };
  const result = await assessCommercialOpportunity({ evidence, policy: "" }, calls({ status: "ready", plan: selected, question: null }));
  expect(result.status === "ready" && result.plan).toEqual(plan);
});

test("never offer an absent deliverable and review every repair", async () => {
  const input = { evidence, policy: "", plan, hypothesis: false, copyIssues: () => [] };
  await expect(writeCommercialOutreach(input, calls())).rejects.toThrow("prepared deliverable");
  const deliverable = { title: "Stocking plan", content: "Stage shuttles at service sites." };
  const slots = { subject: "loom downtime", proposal: "Your repair sites could test a small stocking pilot.", use: "The plan identifies the first replacement shuttles to stock.", ask: "Want the stocking plan?" };
  const revision = { ...slots, subject: "shuttle stocking" };
  const repaired = { subject: revision.subject, paragraphs: [revision.proposal, revision.use, revision.ask] };
  const result = await writeCommercialOutreach({ ...input, deliverable }, calls(slots, { issues: ["weak subject"], revision }, { issues: [], revision: null }));
  expect(result).toEqual({ status: "ready", draft: repaired });
  const held = await writeCommercialOutreach({ ...input, deliverable, copyIssues: () => ["copy too long"] }, calls(slots, { issues: [], revision: null }));
  expect(held.status).toBe("held");
  expect(held.status === "held" && held.rejectedDraft.paragraphs).toEqual([slots.proposal, slots.use, slots.ask]);
});

test("a comparable outcome does not establish a promised asset", async () => {
  const result = await writeCommercialOutreach({
    plan: { ...plan, comparableResult: { source: "case", quote: "A workshop saved six hours." } },
    evidence, policy: "", hypothesis: false, copyIssues: () => [],
  }, calls({ subject: "shuttle repairs", paragraphs: ["A workshop saved six hours.", "Want me to send the kit spec?"] }, { issues: [], revision: null }));
  expect(result.status).toBe("held");
});

test("the host owns the permission ask and an unsent worksheet cannot be called attached", async () => {
  const input = { evidence, policy: "", plan, hypothesis: true, copyIssues: () => [], deliverable: { title: "Repair plan", content: "Stage shuttles.", permissionAsk: "Want the repair plan?" } };
  const asset = { subject: "Repair plan", proposal: "Your team could stage spare shuttles.", use: "The attached plan lists service sites." };
  const revised = { ...asset, use: "The plan lists the service sites to try." };
  const pass = { recipientFit: { issue: null }, claimSupport: { issue: null }, deliverableUse: { issue: null }, singleAsk: { issue: null } };
  const result = await writeCommercialOutreach(input, calls(asset, { ...pass, revision: revised }, { ...pass, revision: null }));
  expect(result.status === "ready" && result.draft.paragraphs).toEqual([revised.proposal, revised.use, input.deliverable.permissionAsk]);
});

test("oversized resource copy can be repaired before approval", async () => {
  const input = { evidence, policy: "", plan, hypothesis: true, copyIssues: () => [], assetCopyLimits: { subjectWords: 2, sectionWords: 5 }, deliverable: { title: "Repair plan", content: "Stage shuttles." } };
  const draft = { subject: "many extra words", proposal: "We could stage shuttles.", use: "Measure downtime.", ask: "Want the plan?" };
  const repaired = { ...draft, subject: "Shuttle repairs" };
  const result = await writeCommercialOutreach(input, calls(draft, { issues: [], revision: repaired }, { issues: [], revision: null }));
  expect(result.status === "ready" && result.draft.subject).toBe(repaired.subject);
});

test("a disputed payoff needs matching verbatim evidence and no other defects", async () => {
  const resource = "Count repairs by service site before choosing where to restock.";
  const input = { evidence, policy: "", plan, hypothesis: true, copyIssues: () => [], deliverable: { title: "Stock plan", content: resource, permissionAsk: "Want the stock plan?" } };
  const note = { subject: "Stock by site", proposal: "Could spare shuttles reduce loom downtime?", use: "The worksheet counts repairs by site so you can choose where to restock." };
  const clear = { issue: null };
  const verdict = { recipientFit: clear, claimSupport: clear, deliverableUse: { issue: "Lists contents." }, singleAsk: clear, revision: null };
  const support = { supported: true, emailQuote: note.use, resourceQuote: resource };
  expect((await writeCommercialOutreach(input, calls(note, verdict, support, { usefulOutcome: true, unsupportedPromises: [], sharedTerms: ["repairs", "restock"] }))).status).toBe("ready");
  expect((await writeCommercialOutreach(input, calls(note, verdict, support, { usefulOutcome: true, unsupportedPromises: ["lifetime purchases"], sharedTerms: ["repairs", "restock"] }))).status).toBe("held");
  expect((await writeCommercialOutreach(input, calls(note, verdict, support, { usefulOutcome: true, unsupportedPromises: [], sharedTerms: ["your", "invented"] }))).status).toBe("held");
  for (const failed of [{ ...support, supported: false }, { ...support, resourceQuote: "invented" }, { ...support, emailQuote: "" }])
    expect((await writeCommercialOutreach(input, calls(note, verdict, failed))).status).toBe("held");
  expect((await writeCommercialOutreach(input, calls(note, { ...verdict, singleAsk: { issue: "Asks for two actions." } }))).status).toBe("held");
});

test("prior messages are reserved for novelty and cannot become claims in the current draft", async () => {
  const proposed = { subject: "loom downtime", paragraphs: ["Compare repairs by site to choose where to restock.", "Want the stock plan?"] };
  const previous = [{ body: "Someone reported unlimited demand." }];
  const input = { evidence, plan, history: previous, policy: "", copyIssues: () => [], hypothesis: true, deliverable: { title: "Plan", content: "Compare repairs by site." } };
  const note = { subject: proposed.subject, proposal: proposed.paragraphs[0], use: "Use the result for the next restock.", ask: proposed.paragraphs[1] };
  const ctx: PartnershipContext = { async generateObject(req) {
    const data = JSON.parse(req.messages[0]!.content as string);
    if (req.toolName === "compose_partner_note") return { object: req.validate(note) };
    if (req.toolName === "review_partner_note") {
      expect(data.history).toBeUndefined();
      expect(data.recipientEvidence).toEqual(plan.recipientEvidence);
      expect(req.systemPrompt).toContain("A documented past action or result of the recipient may explain why this proposal fits.");
      return { object: req.validate({ issues: [], revision: null }) };
    }
    expect(req.toolName).toBe("verify_followup_value"); expect(data.previous).toEqual(previous);
    return { object: req.validate({ newValueQuote: "Compare repairs by site", issue: null }) };
  } };
  expect((await writeCommercialOutreach(input, ctx)).status).toBe("ready");
  expect((await writeCommercialOutreach(input, calls(note, { issues: [], revision: null }, { newValueQuote: null, issue: "Same restock decision." }))).status).toBe("held");
});

test("a compact alternative passing host mechanics receives independent review before release", async () => {
  const input = { includeCompactAlternative: true, plan: { ...plan, comparableResult: { source: "case", quote: "One workshop saved six hours." } }, hypothesis: true, policy: "", evidence, copyIssues: (note: { paragraphs: string[] }) => note.paragraphs.join(" ").includes("excess") ? ["Over budget"] : [] };
  const primary = { ...draft, paragraphs: ["excess", "Which site would you choose?"] };
  const compact = { ...draft, paragraphs: ["Use the depot repair bay for a morning trial.", "Want the repair plan?"] };
  const seen: string[] = [];
  const result = await writeCommercialOutreach(input, {
    async generateObject(request) {
      if (request.toolName === "compose_partner_note") return { object: request.validate({ primary, compact }) };
      const { draft } = JSON.parse(request.messages[0]!.content as string);
      seen.push(draft.paragraphs[0]);
      return { object: request.validate({ issues: ["Unsupported claim"], revision: null }) };
    },
  });
  expect(seen).toEqual([compact.paragraphs[0]]);
  expect(result.status).toBe("held");
});

test("only unambiguous host-authorized evidence can become a sender result", async () => {
  const resultEvidence = { id: "repair-log", text: "We repaired three shuttles at the trial site." };
  const sources = [...evidence, resultEvidence];
  async function selectProof(key: number, ids?: string[], facts = sources) {
    const selected = { ...plan, senderEvidence: "2", recipientEvidence: "1", comparableResult: key };
    const result = await assessCommercialOpportunity({ evidence: facts, policy: "", comparableResultSourceIds: ids },
      calls({ status: "ready", plan: selected, question: null }));
    return result.status === "ready" && result.plan.comparableResult;
  }
  expect(await selectProof(3, [resultEvidence.id])).toEqual({ source: resultEvidence.id, quote: resultEvidence.text });
  expect(await selectProof(1, [resultEvidence.id])).toBeNull();
  expect(await selectProof(3, [])).toBeNull();
  expect(await selectProof(3, [resultEvidence.id], [...sources, { ...resultEvidence, text: "An unrelated operator ran a trial." }])).toBeNull();
});

test("comparison measures remain observations through selection and repair", async () => {
  const input = { evidence, plan, policy: "", hypothesis: true, measurementInformsDecisionOnly: true, copyIssues: () => [],
    deliverable: { title: "Trial worksheet", content: "Record the number of completed repairs at 60 days." } };
  const primary = { subject: "Repair trials", proposal: "Could your crew try this during its next service visit?",
    use: "At 60 days, the share of teams whose completed repair count increased would show whether the session is worth repeating.", ask: "Want the trial worksheet?" };
  const compact = { ...primary, use: "Check at 60 days whether the crew completed another repair." };
  const pass = { issues: [], revision: null };
  const selected = await writeCommercialOutreach({ ...input, includeCompactAlternative: true }, calls({ primary, compact }, pass));
  expect(selected.status === "ready" && selected.draft.paragraphs[1]).toBe(compact.use);
  const participle = { ...primary, use: "Record how many teams report their repair count increased, showing whether the session is worth repeating." };
  expect((await writeCommercialOutreach(input, calls(participle, pass))).status).toBe("held");
  const repair = await writeCommercialOutreach(input, calls(compact, { issues: ["Clarify the time frame."], revision: primary }, pass));
  expect(repair.status).toBe("held");
  for (const use of [
    "The repair count would show whether any repairs happened.",
    "The repair count can help you decide whether the session is worth repeating.",
    "Review that count together when deciding whether to repeat.",
    "The repair count alone cannot show whether the session is worth repeating.",
  ]) expect((await writeCommercialOutreach(input, calls({ ...primary, use }, pass))).status).toBe("ready");
  const agreed = { ...input, measurementInformsDecisionOnly: false, deliverable: { ...input.deliverable, content: "The team agreed to repeat if more than half of crews record an increase." } };
  expect((await writeCommercialOutreach(agreed, calls(primary, pass))).status).toBe("ready");
});

test("a proof-only introduction cannot ask a client to review an unprepared worksheet", async () => {
  const input = { evidence, policy: "", plan: { ...plan, comparableResult: plan.senderEvidence }, hypothesis: false, copyIssues: () => [] };
  const note = { ...draft, paragraphs: ["A textile mill shortened its repair cycle.", "Would it be worth having a client review the spare shuttle worksheet?"] };
  const result = await writeCommercialOutreach(input, calls(note, { issues: [], revision: null }));
  expect(result.status).toBe("held");
  if (result.status === "held") expect(result.issues.join(" ")).toContain("No deliverable has been prepared");
});

test("reassessment carries only a lead with matching current citations and never treats its claims as evidence", async () => {
  const previousHypothesis = { status: "hypothesis" as const, plan, question: "Would a repair site volunteer?" };
  const packets: { previousHypothesis?: { idea: string; kpi?: string } }[] = [];
  const ctx: PartnershipContext = { async generateObject(request) {
    packets.push(JSON.parse(request.messages[0]!.content));
    return { object: request.validate({ status: "missing", question: "What does the repair site do?", plan: null }) };
  } };
  await assessCommercialOpportunity({ evidence, previousHypothesis, policy: "" }, ctx);
  await assessCommercialOpportunity({ evidence: [...evidence, { id: "recipient", text: "Changed service." }], previousHypothesis, policy: "" }, ctx);
  expect(packets[0]?.previousHypothesis?.idea).toBe(plan.idea);
  expect(packets[0]?.previousHypothesis?.kpi).toBeUndefined();
  expect(packets[1]?.previousHypothesis).toBeUndefined();
});

test("repair starts from the alternative with fewer failures and the revision still faces independent review", async () => {
  const primary = { ...draft, paragraphs: ["A long primary — with excess details.", "Interested in the idea?"] };
  const compact = { ...draft, paragraphs: ["A trial — at your repair site.", "Interested in the idea?"] };
  const repaired = { ...draft, paragraphs: ["A trial at your repair site could reduce loom downtime.", "Interested in the idea?"] };
  const seen: string[] = [];
  const result = await writeCommercialOutreach({
    includeCompactAlternative: true, plan: { ...plan, comparableResult: { source: "case", quote: "One repair customer saved time." } },
    hypothesis: false, policy: "", evidence, copyIssues: note => {
      const text = note.paragraphs.join(" ");
      return [...(text.includes("excess") ? ["Too long"] : []), ...(text.includes("—") ? ["Use plain punctuation"] : [])];
    },
  }, { async generateObject(request) {
    if (request.toolName === "compose_partner_note") return { object: request.validate({ primary, compact }) };
    const input = JSON.parse(request.messages[0]!.content);
    seen.push(input.draft.paragraphs[0]);
    return { object: request.validate({ issues: [], revision: input.mechanical.length ? repaired : null }) };
  } });
  expect(seen).toEqual([compact.paragraphs[0], repaired.paragraphs[0]]);
  expect(result.status).toBe("ready");
});

test("planning distinguishes teaching a method from offering access", async () => {
  const context: PartnershipContext = { async generateObject(request) {
    expect(request.systemPrompt).toContain("independent exercise applying that method");
    expect(request.systemPrompt).toContain("Attribute the advice as advice");
    return { object: request.validate({ status: "missing", question: "What did the guide recommend?", plan: null }) };
  } };
  const result = await assessCommercialOpportunity({ evidence: [{ id: "guide", text: "Shuttle workshop" }, evidence[1]!], policy: "" }, context);
  expect(result.status).toBe("missing");
});
