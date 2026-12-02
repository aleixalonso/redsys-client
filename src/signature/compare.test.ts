import { expect, test } from "vitest";
import { constantTimeEqual } from "./compare";

test("constant-time comparison handles equal, different, and unequal-length inputs", () => {
  expect(constantTimeEqual("ñ", "ñ")).toBe(true);
  expect(constantTimeEqual("ab", "ac")).toBe(false);
  expect(constantTimeEqual("a", "ab")).toBe(false);
});
