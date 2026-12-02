import { expect, test } from "vitest";
import { PaymentError } from "../errors";
import { parseMerchantKey } from "./key";

test("merchant key parser accepts 24 decoded bytes", () => {
  expect(parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7")).toHaveLength(32);
});

test.each([
  "",
  "not base64!",
  Buffer.alloc(23).toString("base64"),
  Buffer.alloc(25).toString("base64"),
])("merchant key parser rejects invalid input without exposing it", (input) => {
  try {
    parseMerchantKey(input);
    throw new Error("Expected invalid key");
  } catch (error) {
    expect(error).toBeInstanceOf(PaymentError);
    expect((error as PaymentError).code).toBe("invalid-key");
    if (input) expect((error as Error).message).not.toContain(input);
  }
});
