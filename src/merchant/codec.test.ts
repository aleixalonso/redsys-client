import { expect, test } from "vitest";
import {
  bytesToBase64,
  decodeMerchantParameters,
  encodeMerchantParameters,
  fromBase64,
  normalizeBase64,
} from "./codec";

test("base64 normalization accepts standard and URL-safe base64", () => {
  expect(normalizeBase64("+/8=")).toBe("-_8");
  expect(normalizeBase64("-_8=")).toBe("-_8");
  expect(normalizeBase64("%%%")).toBeNull();
  expect(normalizeBase64("A")).toBeNull();
  expect(normalizeBase64("abc==")).toBeNull();
});

test("codec round trips Unicode JSON", () => {
  const source = { name: "niño 😀" };
  const encoded = encodeMerchantParameters(source);
  expect(decodeMerchantParameters(encoded)).toEqual({ ok: true, value: source });
  expect(
    decodeMerchantParameters(bytesToBase64(new TextEncoder().encode(JSON.stringify(source)))),
  ).toEqual({
    ok: true,
    value: source,
  });
  expect(decodeMerchantParameters(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "="))).toEqual({
    ok: true,
    value: source,
  });
});

test.each(["%%%", "e30extra", "MQ=="])(
  "codec reports malformed data without throwing",
  (encoded) => {
    const result = decodeMerchantParameters(encoded);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("malformed-parameters");
  },
);

test("legacy base64 conversion keeps the original character mapping", () => {
  expect(fromBase64("abc+/==")).toBe("abc-_");
});
