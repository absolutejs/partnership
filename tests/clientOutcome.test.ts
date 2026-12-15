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
