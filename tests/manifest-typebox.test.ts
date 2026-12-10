import { describe, expect, test } from "bun:test";
import { Type } from "typebox";
import { manifest } from "../src/manifest";

describe("manifest schemas are typebox 1.x", () => {
  test("settings is a typebox object", () => {
    expect(Type.IsObject(manifest.settings)).toBe(true);
  });

  for (const [name, tool] of Object.entries(manifest.tools)) {
    test(`tool ${name} input is a typebox object or union`, () => {
      expect({
        name,
        recognised: Type.IsObject(tool.input) || Type.IsUnion(tool.input),
      }).toEqual({ name, recognised: true });
    });
  }
});
