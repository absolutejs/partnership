import { test, expect } from "bun:test";
import { compareClientOutcomes, type ClientOutcome } from "../src/clientOutcome";
const plan = { clients: "Studios", kpi: "Delay", idea: "Trial a repair", mechanism: "Compare repairs", reason: "Trial", example: "1", comparableResult: null, senderEvidence: { source: "S", quote: "We replace broken parts." }, recipientEvidence: { source: "R", quote: "We repair looms." } };
const first: ClientOutcome = { metric: "Hours offline", clientInput: "Service log", senderAction: "Provide replacement", partnerAction: "Fit replacement", clientAction: "Time the repair", measure: "Hours recorded", decision: "Stock part", withoutSender: "No spare available", evidence: "documented", contribution: "necessary", priority: "primary", reason: "Looms must run" };
const second: ClientOutcome = { ...first, metric: "Cost per repair", decision: "Set a repair budget" };
const run = (candidates: ClientOutcome[], preference?: string, unresolvedPreference = true) =>
 compareClientOutcomes({ plan, preference }, { generateObject: async req => ({object: req.validate({candidates,unresolvedPreference})}) });
test("choose one supported contribution and allow a meaningful preference to break a tie", async () => {
 expect(await run([first, second])).toEqual({status:"clarify", options:[first.metric, second.metric]});
 expect(await run([first, second], second.metric)).toEqual({status:"selected",outcome:second});
 expect(await run([first, second],undefined,false)).toEqual({status:"selected",outcome:first});
 expect(await run([first, {...second, metric:first.metric.toUpperCase()}])).toEqual({status:"selected",outcome:first});
 expect(await run([{...first, priority:"secondary"}, second])).toEqual({status:"selected",outcome:second});
 expect(await run([{...first, contribution:"incidental"}, second])).toEqual({status:"selected",outcome:second});
 expect((await run([{...first, contribution:"incidental"}, {...second,evidence:"unsupported"}], first.metric)).status).toBe("missing");
 expect(await run([{...first, contribution:"incidental"}, {...second,evidence:"unsupported"}])).toMatchObject({status:"missing",gap:"contribution"});
 expect(await run([{...first, evidence:"unsupported"}, {...second,evidence:"unsupported"}])).toMatchObject({status:"missing",gap:"evidence"});
 await expect(run([first])).rejects.toThrow();
});

import { selectReviewedClientOutcome } from "../src/clientOutcome";
import type { PartnershipContext } from "../src/ai";
const application = { status: "supported" as const, recipientAction: plan.recipientEvidence.quote, senderCapability: plan.senderEvidence.quote, application: "A part for a damaged loom" };
const reviewInput = { plan, application };
const pass = { status: "supported", recipientAction: "R1", senderCapability: "S1", application: "Fit a replacement" };
const reject = { status: "missing", question: "Who installs it?" };
const responses = (...answers: unknown[]) => {
  const logs: Record<string, any>[] = [];
  const ctx: PartnershipContext = { async generateObject(req) {
    logs.push(JSON.parse(req.messages[0]!.content));
    return { object: req.validate(answers.shift()) };
  }};
  return { ctx, logs };
};
const ranked = (...candidates: ClientOutcome[]) => ({ candidates, unresolvedPreference: false });
test("preserve the specific reviewed pairing and review a compatible alternative independently", async () => {
  const { ctx, logs } = responses(ranked(first, second), reject, pass);
  const result = await selectReviewedClientOutcome(reviewInput, ctx);
  expect(result).toMatchObject({status:"selected", outcome:second, plan:{kpi: second.metric}, application:{application:pass.application}});
  expect(logs[0]?.reviewedPair.senderCapability).toEqual(application.senderCapability);
  expect(logs.slice(1).map(row=>row.proposal.kpi)).toEqual([first.metric,second.metric]);
  expect(logs[1]?.contribution.withoutSender).toBe(first.withoutSender);
  expect(logs[1]?.recipient).toEqual(logs[2]?.recipient);
  for (const review of logs.slice(1)) {
    expect(review.startingProposal).toEqual({ idea: plan.idea, recipientAction: application.recipientAction, senderCapability: application.senderCapability });
    expect(review.startingProposal).not.toHaveProperty("application");
  }
});
test("never switch an explicit metric or rescue from unsupported, irrelevant or duplicate options", async () => {
  for(const [options, preference] of [
    [[first,second],first.metric], [[first,first]], [[first,{...second,priority:"irrelevant"}]], [[first,{...second,evidence:"unsupported"}]],
  ] satisfies [ClientOutcome[],string?][]) {
    const { ctx, logs } = responses(ranked(...options), reject);
    expect(await selectReviewedClientOutcome({...reviewInput,preference},ctx)).toMatchObject(reject);
    expect(logs).toHaveLength(2);
  }
});
test("repair incidental candidates once using their actual failed actions, never approve without review",async()=>{
  const failed = ranked(...[first,second].map(item=>({...item, contribution:"incidental" as const})));
  const {ctx,logs}=responses(failed,ranked(first,second),pass);
  expect((await selectReviewedClientOutcome(reviewInput,ctx)).status).toBe("selected");
  expect(logs[1]?.rejected[0].clientAction).toBe(first.clientAction);
  const again=responses(failed,failed);
  expect(await selectReviewedClientOutcome(reviewInput,again.ctx)).toMatchObject({status:"missing",gap:"contribution"});
  expect(again.logs).toHaveLength(2);
});
test("reject stale role attribution before calling the model and retain genuine member choices",async()=>{
  const {ctx,logs}=responses({...ranked(first,second),unresolvedPreference:true});
  for(const stale of [{senderCapability:"unknown"},{recipientAction:"unrelated"}])
    expect((await selectReviewedClientOutcome({plan,application:{...application,...stale}},ctx)).status).toBe("missing");
  expect(logs).toHaveLength(0);
  expect((await selectReviewedClientOutcome(reviewInput,ctx)).status).toBe("clarify");
});

test("opt-in repair removes unknown dependencies and checks at most one new mechanism", async () => {
  for (const verdict of [reject, pass]) {
    const {ctx, logs} = responses(ranked(first,first), reject, ranked(second,first), verdict);
    const result = await selectReviewedClientOutcome({...reviewInput, repairEvidenceGap:true},ctx);
    expect(result.status).toBe(verdict === pass ? "selected" : "missing");
    expect(logs).toHaveLength(4);
    expect(logs[2]?.rejected).toMatchObject([{question:reject.question}]);
    expect(logs[1]?.recipient).toEqual(logs[3]?.recipient);
    expect(logs[1]?.sender).toEqual(logs[3]?.sender);
  }
  const same = responses(ranked(first,first), reject, ranked(first,first));
  expect(await selectReviewedClientOutcome({...reviewInput,repairEvidenceGap:true},same.ctx)).toMatchObject(reject);
  const fixed = responses(ranked(first,second), reject);
  expect(await selectReviewedClientOutcome({...reviewInput,repairEvidenceGap:true,preference:first.metric},fixed.ctx)).toMatchObject(reject);
});

const resource = {format:"example", input:"sample", accessQuote:"", available:"individual",required:"individual", measurement:"consistent", fit:"specific"} as const;
const good = {...second, resource};
const withResource = {...reviewInput, planResource:true};
test("exclude infeasible resources before review, keep attribution and independently check the survivor", async()=>{
  for(const fault of [
    {input:"unknown"}, {input:"documented_access", format:"checklist", accessQuote:"We repair looms."},
    {available:"aggregate"}, {measurement:"incompatible_units"}, {measurement:"invalid_timing"},
    {measurement:"incomplete_decision"}, {fit:"interchangeable"}, {input:"own_records"},
  ] as const) {
    const {ctx,logs}=responses(ranked({...first,resource:{...resource,...fault}}, good),pass);
    expect(await selectReviewedClientOutcome(withResource,ctx)).toMatchObject({status:"selected",outcome:good});
    expect(logs).toHaveLength(2);
    expect(logs[1]?.contribution.resource).toEqual(resource);
  }
  const {ctx}=responses(ranked(good,good),reject);
  expect(await selectReviewedClientOutcome(withResource,ctx)).toMatchObject(reject);
  await expect(selectReviewedClientOutcome(withResource,responses(ranked(first,second)).ctx)).rejects.toThrow();
});
test("repair structural failure once, never widen a requested metric", async()=>{
  const bad = {...first, resource:{...resource, available:"aggregate" as const}};
  const {ctx,logs}=responses(ranked(bad,bad),ranked(bad,bad));
  expect((await selectReviewedClientOutcome(withResource,ctx)).status).toBe("missing");
  expect(logs[1]?.rejected[0].question).toContain("missing_detail");
  const exact=responses(ranked(bad,good));
  expect((await selectReviewedClientOutcome({...withResource,preference:first.metric},exact.ctx)).status).toBe("missing");
  expect(exact.logs).toHaveLength(1);
});

test("bind outcome ranking and review to the host's entire recipient records before any provider call", async () => {
  const passage = {source:"R",quote:"We repair looms. We teach operators how to measure downtime."};
  const support = {source:"activity",quote:"Studios attend a maintenance clinic."};
  const verifiedRecipientSources = new Map([[passage.source,passage.quote],[support.source,support.quote]]);
  const scoped = {...reviewInput, verifiedRecipientSources, plan:{...plan,recipientEvidence:passage},recipientSupport:support};
  for (const change of [
    {plan}, {verifiedRecipientSources:new Map()}, {recipientSupport:{...support,quote:"a maintenance clinic."}},
    {plan:{...scoped.plan,recipientEvidence:{...passage,source:"another owner"}}},
  ]) {
    const {ctx,logs}=responses();
    expect((await selectReviewedClientOutcome({...scoped,...change},ctx)).status).toBe("missing");
    expect((await compareClientOutcomes({...scoped,...change},ctx)).status).toBe("missing");
    expect(logs).toHaveLength(0);
  }
  const {ctx,logs}=responses(ranked(first,second),pass);
  expect((await selectReviewedClientOutcome(scoped,ctx)).status).toBe("selected");
  expect(logs[0]?.recipient).toEqual([passage.quote,support.quote]);
  expect(logs[1]?.recipient.R2).toBe("We teach operators how to measure downtime.");
  expect(logs[1]?.recipient.R3).toBe(support.quote);
});

const contrast = {
  recipientInput: "Damaged loom", senderOutput: "Replacement part",
  baselineAction: "Wait for a repair", changedAction: "Fit the spare",
  partnerRole: "changes_task", senderRole: "changes_decision",
} as const;
const check = { partnerChangesTask: true, senderChangesDecision: true };
const checked = { ...pass, decisionCheck: check };
const strictInput = { ...reviewInput, requireDecisionTest: true };
test("an optional decision test rejects a demonstration, context alone and an unchanged decision", async () => {
  for (const decisionTest of [
    {...contrast, senderRole:"demonstration_only" as const}, {...contrast,partnerRole:"context_only" as const},
    {...contrast, changedAction: "Wait for a repair!"}, {...contrast, senderOutput: contrast.recipientInput},
  ]) {
    const weak = ranked({...first,decisionTest},{...second,decisionTest});
    const {ctx,logs} = responses(weak,weak);
    expect(await selectReviewedClientOutcome(strictInput,ctx)).toMatchObject({status:"missing",gap:"contribution"});
    expect(logs).toHaveLength(2);
    expect(logs[1]?.rejected[0].decisionTest).toEqual(decisionTest);
    const fixed = responses(weak);
    expect((await selectReviewedClientOutcome({...strictInput, preference:first.metric},fixed.ctx)).status).toBe("missing");
  }
});
test("both roles require a positive independent verdict, including after a repair", async () => {
  const best = ranked({...first,decisionTest:contrast},{...second,priority:"irrelevant",decisionTest:contrast});
  for (const answer of [pass, {...pass,decisionCheck:{...check,partnerChangesTask:false}}, {...pass,decisionCheck:{...check,senderChangesDecision:false}}]) {
    const {ctx,logs}=responses(best,answer);
    expect((await selectReviewedClientOutcome(strictInput,ctx)).status).toBe("missing");
    expect(logs[1]?.contribution.decisionTest).toEqual(contrast);
  }
  const weak = {...first,decisionTest:{...contrast,partnerRole:"context_only"}};
  const {ctx,logs}=responses(ranked(weak,weak),best,checked);
  expect(await selectReviewedClientOutcome(strictInput,ctx)).toMatchObject({status:"selected",outcome:{decisionTest:contrast}});
  expect(logs).toHaveLength(3);
});
test("contradictory candidate prose overrides positive self-ratings before independent review", async () => {
  const base = {...first, decisionTest:contrast};
  for (const patch of [
    {partnerAction:"Supply reported figures as separate context only."},
    {withoutSender:"The same decision remains."},
    {withoutSender:"Only the sample demonstration is lost."},
    {withoutSender:"Only a hand-built sum.",clientInput:"Read a hypothetical list.",measure:"Drop in the total."},
  ]) {
    const item = {...base,...patch};
    const {ctx,logs}=responses(ranked(item,item),checked);
    expect(await selectReviewedClientOutcome({...strictInput,preference:first.metric},ctx)).toMatchObject({status:"missing",gap:"contribution"});
    expect(logs).toHaveLength(1);
  }
  for (const patch of [
    {partnerAction:"Supply spare parts, not only for context."},
    {withoutSender:"Only a manual total is available.",clientInput:"Use the actual parts ledger.",measure:"Total downtime."},
  ]) {
    const item={...base,...patch};
    const {ctx}=responses(ranked(item,item),checked);
    expect((await selectReviewedClientOutcome(strictInput,ctx)).status).toBe("selected");
  }
});

test("pass through the replacement's contribution gap or real choice instead of a stale dependency",async()=>{
  const input = {...strictInput,repairEvidenceGap:true};
  const proposed = {...first,decisionTest:contrast};
  const alternative = {...second,decisionTest:contrast};
  const weak = {...first,decisionTest:{...contrast,partnerRole:"context_only"}};
  const noValue=responses(ranked(proposed,proposed),reject,ranked(weak,weak));
  expect(await selectReviewedClientOutcome(input,noValue.ctx)).toMatchObject({status:"missing",gap:"contribution"});
  expect(noValue.logs).toHaveLength(3);
  const choice=responses(ranked(proposed,proposed),reject,{...ranked(proposed,alternative),unresolvedPreference:true});
  expect(await selectReviewedClientOutcome(input,choice.ctx)).toEqual({status:"clarify",options:[first.metric,second.metric]});
  expect(choice.logs).toHaveLength(3);
  const next={status:"missing",question:"Who can supply the replacement?"};
  const revised=responses(ranked(proposed,proposed),reject,ranked(alternative,alternative),next);
  expect(await selectReviewedClientOutcome(input,revised.ctx)).toMatchObject({...next,gap:"evidence"});
  expect(revised.logs).toHaveLength(4);
  const unknown={...proposed,evidence:"unsupported"};
  const noSpecificQuestion=responses(ranked(proposed,proposed),reject,ranked(unknown,unknown));
  expect(await selectReviewedClientOutcome(input,noSpecificQuestion.ctx)).toMatchObject(reject);
});
test("return a contribution gap after both kinds of repair without a third retry",async()=>{
  const weak={...first,decisionTest:{...contrast,senderRole:"demonstration_only"}};
  const proposed={...second,decisionTest:contrast};
  const {ctx,logs}=responses(ranked(weak,weak),ranked(proposed,proposed),reject,ranked(weak,weak));
  expect(await selectReviewedClientOutcome({...strictInput,repairEvidenceGap:true},ctx)).toMatchObject({status:"missing",gap:"contribution"});
  expect(logs).toHaveLength(4);
});

const anchored = { ...strictInput, preserveReviewedObjective: true };
const implementation = { ...first, decisionTest: contrast };
const aligned = { sameDecision: true, sameMeasure: true, sameSenderOutput: true };
const confirmed = { ...checked, objectiveCheck: aligned };
test("one equivalent implementation can pass with both independent checks", async () => {
  const {ctx,logs} = responses(ranked(implementation),confirmed);
  const result = await selectReviewedClientOutcome(anchored,ctx);
  expect(result).toMatchObject({status:"selected",plan:{kpi:"Hours offline"}});
  expect(logs[1]?.objective).toEqual({idea:plan.idea,kpi:"Delay",mechanism:plan.mechanism});
  expect(logs[1]?.objective).not.toHaveProperty("application");
  expect(logs).toHaveLength(2);
});
test("a supported label cannot silently change the reviewed objective or bypass role checks", async () => {
  for (const answer of [
    checked, {...confirmed,objectiveCheck:{sameDecision:true}}, {...confirmed,decisionCheck:undefined},
    ...Object.keys(aligned).map(key=>({...confirmed,objectiveCheck:{...aligned,[key]:false}})),
  ]) {
    const {ctx} = responses(ranked({...implementation,metric:plan.kpi}),answer);
    expect(await selectReviewedClientOutcome(anchored,ctx)).toMatchObject({status:"missing",gap:"evidence"});
  }
});
test("repair sees the rejected proxy and gets a fresh check against the original objective",async()=>{
  const wrong = {...implementation,measure:"Parts ordered",decision:"Order more parts"};
  const drift = {...confirmed,objectiveCheck:{...aligned,sameMeasure:false}};
  for (const answer of [confirmed,drift]) {
    const {ctx,logs} = responses(ranked(wrong),drift,ranked(implementation),answer);
    const result = await selectReviewedClientOutcome({...anchored,repairEvidenceGap:true},ctx);
    expect(result.status).toBe(answer===confirmed?"selected":"missing");
    expect(logs[2]?.rejected[0]).toMatchObject({measure:wrong.measure,decision:wrong.decision});
    expect(logs[2]?.rejected[0].question).toContain("measurement");
    expect(logs[3]?.objective).toEqual(logs[1]?.objective);
    expect(logs).toHaveLength(4);
  }
});
test("a member-selected alternative must pass its own independent contribution review", async()=>{
  for (const answer of [checked,reject]) {
    const {ctx,logs}=responses(ranked(implementation,{...second,decisionTest:contrast}),answer);
    const result=await selectReviewedClientOutcome({...anchored,preference:second.metric},ctx);
    expect(result.status).toBe(answer===checked?"selected":"missing");
    expect(logs[1]?.proposal.kpi).toBe(second.metric);
    expect(logs[1]?.objective).toBeUndefined();
    expect(logs[1]?.contribution.preference).toBe(second.metric);
  }
});

test("separate missing sender output from recipient research without accepting unsupported work",async()=>{
  const absent = {...implementation,priority:"irrelevant",contribution:"incidental",evidence:"unsupported",decisionTest:{...contrast,senderOutput:"Replacement part (not documented)"}};
  for(const missingInput of ["sender_output",undefined,"other_dependency","none"] as const) {
    const {ctx}=responses({candidates:[{...absent,missingInput}],unresolvedPreference:false});
    const result=await selectReviewedClientOutcome(anchored,ctx);
    expect(result.status).toBe("missing");
    if(result.status==="missing") expect(Boolean(result.senderCapabilityMissing)).toBe(!missingInput||missingInput==="sender_output");
  }
  const flagged={...implementation,missingInput:"sender_output" as const};
  const replacement=responses(ranked(implementation),reject,ranked(flagged));
  expect(await selectReviewedClientOutcome({...anchored,repairEvidenceGap:true},replacement.ctx)).toMatchObject({status:"missing",senderCapabilityMissing:true});
  const usable=responses(ranked(flagged,implementation),confirmed);
  expect((await selectReviewedClientOutcome(anchored,usable.ctx)).status).toBe("selected");
});
