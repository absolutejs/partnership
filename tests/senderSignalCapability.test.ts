import { expect, test } from "bun:test";
import { senderSignalCapabilityIssue as issue } from "../src";

const claim = "Review the bearing wear signals surfaced in the platform.";
test("an observation attributed to software requires an attributable capability in sender evidence", () => {
  for (const source of [
    "The software tracks service dates.",
    "The software tracks bearing replacements. Technicians inspect wear.",
    "The software tracks repair history and the technicians inspect bearing wear.",
    "The software does not track bearing wear.",
    "We track bearing wear manually during visits.",
    "The software tracks bearing wear terminology changes.",
    "Our roadmap: the software detects bearing wear.",
    "Our customers track bearing wear and the platform displays their service dates.",
    "Bearing wear signals can be found in a technician's notebook.",
  ]) expect(issue(claim, [source])).toContain("sender evidence");
  expect(issue(claim, ["The platform tracks bearing wear."])).toBeUndefined();
  expect(issue(claim, ["Bearing wear signals are detected by the platform."])).toBeUndefined();
  expect(issue(claim, ["Tracks bearing wear from sensor readings."])).toBeUndefined();
});
test("scopes claims to software, preserving observations supplied by people", () => {
  expect(issue("The platform makes bearing-wear signals visible.", [])).toContain("bearing wear");
  expect(issue("SensorDesk shows bearing-wear signals.", [])).toContain("bearing wear");
  expect(issue("Orbit shows bearing-wear signals.", [], ["Orbit"])).toContain("bearing wear");
  expect(issue("The technician makes bearing-wear signals visible.", [])).toBeUndefined();
  expect(issue("Check the bearing-wear signals surfaced by a technician.", [])).toBeUndefined();
  expect(issue("Check the orders in the platform alongside your maintenance observations.", [])).toBeUndefined();
});
