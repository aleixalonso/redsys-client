import { expect, test } from "vitest";
import { parseCardToken } from "./token";

test("accepts one to forty ASCII alphanumeric characters as card references", () => {
  expect(parseCardToken("a")).toBe("a");
  expect(parseCardToken("A1".repeat(20))).toBe("A1".repeat(20));
});

test.each(["", "A".repeat(41), "abc-def", "ábc", "abc def"])(
  "rejects malformed references without echoing them",
  (value) => {
    try {
      parseCardToken(value);
      throw new Error("Expected parseCardToken to reject");
    } catch (error) {
      expect(error).toMatchObject({ code: "malformed-parameters" });
      if (value) expect(String(error)).not.toContain(value);
    }
  },
);
