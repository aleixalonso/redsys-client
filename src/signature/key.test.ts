import { expect, test } from "vitest";
import { PaymentError } from "../errors";
import { bytesToBase64 } from "../merchant/codec";
import { parseMerchantKey } from "./key";

test("merchant key parser accepts 24 decoded bytes", () => {
  expect(parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7")).toHaveLength(32);
});

test.each([
  "",
  "not base64!",
  bytesToBase64(new Uint8Array(23)),
  bytesToBase64(new Uint8Array(25)),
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
