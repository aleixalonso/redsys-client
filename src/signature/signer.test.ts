import { expect, test } from "vitest";
import { PaymentError } from "../errors";
import { parseOrderId } from "../merchant/order";
import { parseMerchantKey } from "./key";
import { createSigner } from "./signer";
import type { MerchantParametersB64, SignatureVersion } from "./types";

const key = parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");
const parameters =
  "eyJEU19NRVJDSEFOVF9BTU9VTlQiOiI5OTkiLCJEU19NRVJDSEFOVF9PUkRFUiI6IjEyMzQ1Njc4OTAiLCJEU19NRVJDSEFOVF9NRVJDSEFOVENPREUiOiI5OTkwMDg4ODEiLCJEU19NRVJDSEFOVF9DVVJSRU5DWSI6Ijk3OCIsIkRTX01FUkNIQU5UX1RSQU5TQUNUSU9OVFlQRSI6IjAiLCJEU19NRVJDSEFOVF9URVJNSU5BTCI6IjEiLCJEU19NRVJDSEFOVF9NRVJDSEFOVFVSTCI6Imh0dHA6XC9cL3d3dy5wcnVlYmEuY29tXC91cmxOb3RpZmljYWNpb24ucGhwIiwiRFNfTUVSQ0hBTlRfVVJMT0siOiJodHRwOlwvXC93d3cucHJ1ZWJhLmNvbVwvdXJsT0sucGhwIiwiRFNfTUVSQ0hBTlRfVVJMS08iOiJodHRwOlwvXC93d3cucHJ1ZWJhLmNvbVwvdXJsS08ucGhwIn0" as MerchantParametersB64;
const order = parseOrderId("1234567890");

test("V2 matches the published signature and is deterministic", () => {
  const signer = createSigner("HMAC_SHA512_V2", key);
  const signature = signer.sign(parameters, order);
  expect(signature).toBe(
    "Vjo02eSWq249IeZZp3R-ArFnGLhKY0OuzDDlx1BuVtZDC2yhczA7_11uZhsYzLZBCMFAz8u8uzGDX3AErHKmmw",
  );
  expect(signer.sign(parameters, order)).toBe(signature);
  expect(signer.sign(parameters, parseOrderId("1234567891"))).not.toBe(signature);
  expect(signature).not.toMatch(/[+/=]/);
});

test("V1 matches the legacy vector and pads 8 and 9 byte orders", () => {
  const v1 = createSigner("HMAC_SHA256_V1", key);
  expect(v1.sign(parameters, order)).toBe("Yx3zR6dIlm1GdJjKSBP9vX6qV-iedPxPSMnZGpUhfPI");
  expect(v1.sign(parameters, parseOrderId("12345678"))).toHaveLength(43);
  expect(v1.sign(parameters, parseOrderId("123456789"))).toHaveLength(43);
  expect(v1.sign(parameters, order)).not.toBe(
    createSigner("HMAC_SHA512_V2", key).sign(parameters, order),
  );
  expect(() => parseOrderId("")).toThrow(PaymentError);
});

test("signer dispatch reports its version and rejects unknown versions", () => {
  expect(createSigner("HMAC_SHA256_V1", key).version).toBe("HMAC_SHA256_V1");
  expect(createSigner("HMAC_SHA512_V2", key).version).toBe("HMAC_SHA512_V2");
  expect(() => createSigner("bad" as SignatureVersion, key)).toThrow(PaymentError);
});
