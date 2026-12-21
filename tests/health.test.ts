import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  createCandidateLedger,
  DEFAULT_CANDIDATE_LEDGER_POLICY,
  generateDealStructure,
  type DealStructureInput,
  type PartnershipContext,
} from "../src";
import {
  clearPartnershipHealthLog,
  createPartnershipHealthChecks,
  type PartnershipHealthCheckName,
} from "../src/health";
import { researchPartnerRevenuePipeline } from "../src/revenuePipeline";

beforeEach(() => clearPartnershipHealthLog());
afterEach(() => clearPartnershipHealthLog());

const run = async (name: PartnershipHealthCheckName) => {
  const check = createPartnershipHealthChecks({ graceMs: 0 }).find(
    (entry) => entry.name === name,
  );
  if (!check) throw new Error(`no check ${name}`);
  return check.check();
};
const times = async (count: number, call: () => Promise<unknown>) => {
  for (let index = 0; index < count; index += 1)
    await call().catch(() => undefined);
};
const failingModel: PartnershipContext = {
  generateObject: async () => {
    throw new Error("model provider: 503");
  },
};

describe("partnership health", () => {
  test("names its checks", () => {
    expect(createPartnershipHealthChecks().map((check) => check.name)).toEqual([
      "partnership_model",
      "partnership_research",
      "partnership_ledger",
    ]);
  });

  test("a failing model fails, keyed by model id", async () => {
    await times(3, () =>
      generateDealStructure({} as DealStructureInput, failingModel),
    );
    const result = await run("partnership_model");
    expect(result.status).toBe("fail");
    expect(result.observed?.failing).toHaveLength(1);
  });

  test("failing research fails; null research is an answer", async () => {
    await researchPartnerRevenuePipeline(
      { partnerName: "Acme" },
      { ...failingModel, research: async () => null },
    );
    expect((await run("partnership_research")).status).toBe("pass");
    await times(3, () =>
      researchPartnerRevenuePipeline(
        { partnerName: "Acme" },
        {
          ...failingModel,
          research: async () => {
            throw new Error("search API: ECONNREFUSED");
          },
        },
      ),
    );
    expect((await run("partnership_research")).status).toBe("fail");
  });

  test("a failing ledger store fails the ledger", async () => {
    const down = async () => {
      throw new Error("connect ECONNREFUSED 127.0.0.1:5432");
    };
    const ledger = createCandidateLedger(
      {
        findShared: down,
        listEntries: down,
        saveEntry: down,
        saveShared: down,
      },
      {
        ...DEFAULT_CANDIDATE_LEDGER_POLICY,
        fitRulesVersion: 1,
        identityRulesVersion: 1,
      },
    );
    await times(3, () =>
      ledger.entriesFor({ intakeId: null, ownerId: "o" }, "company"),
    );
    expect(await run("partnership_ledger")).toMatchObject({
      observed: { failing: ["listEntries"] },
      status: "fail",
    });
  });
});

test("an unparseable response is classified invalid", async () => {
  const { partnershipHealthEvents, recordPartnershipFailure } =
    await import("../src/healthLog");
  recordPartnershipFailure(
    "model",
    "model",
    new Error("invalid JSON response from server"),
  );
  expect(partnershipHealthEvents("model").at(-1)?.kind).toBe("invalid");
});
