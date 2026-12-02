import { expect, test } from "vitest";
import { PaymentError } from "../errors";
import { bytesToBase64, encodeMerchantParameters } from "../merchant/codec";
import { parseOrderId } from "../merchant/order";
import { parseMerchantKey } from "../signature/key";
import { createSigner } from "../signature/signer";
import type { MerchantParametersB64 } from "../signature/types";
import { parseRestNotification } from "./rest";

const key = parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");
const wrongKey = parseMerchantKey(bytesToBase64(new Uint8Array(24).fill(7)));
const order = parseOrderId("1234567890");
const parameters = {
  Ds_Amount: "100",
  Ds_Order: order,
  Ds_Response: "0000",
  Ds_MerchantCode: "999008881",
  Ds_Currency: "978",
  Ds_TransactionType: "0",
};

async function signed(
  payload: Record<string, unknown> = parameters,
  encoding: "url" | "url-padded" | "standard" = "url",
) {
  const url = encodeMerchantParameters(payload);
  const encoded =
    encoding === "standard"
      ? bytesToBase64(new TextEncoder().encode(JSON.stringify(payload)))
      : encoding === "url-padded"
        ? url.padEnd(Math.ceil(url.length / 4) * 4, "=")
        : url;
  return {
    Ds_SignatureVersion: "HMAC_SHA512_V2",
    Ds_MerchantParameters: encoded,
    Ds_Signature: await createSigner("HMAC_SHA512_V2", key).sign(
      encoded as MerchantParametersB64,
      order,
    ),
  };
}

test("signed JSON notification classifies authorised and denied response codes", async () => {
  const authorised = await signed();
  expect(await parseRestNotification(JSON.stringify(authorised), key)).toMatchObject({
    ok: true,
    version: "HMAC_SHA512_V2",
    outcome: "authorised",
    parameters: { Ds_Response: "0000", Ds_Order: order },
  });
  const denied = await signed({ ...parameters, Ds_Response: "190", Ds_TransactionType: "0" });
  expect(await parseRestNotification(JSON.stringify(denied), key)).toMatchObject({
    ok: true,
    outcome: "denied",
    parameters: { Ds_Response: "190", Ds_TransactionType: "0" },
  });
});

test.each(["url-padded", "url", "standard"] as const)(
  "signed %s parameter encoding verifies verbatim",
  async (encoding) => {
    expect(await parseRestNotification(await signed(parameters, encoding), key)).toMatchObject({
      ok: true,
      outcome: "authorised",
    });
  },
);

test("form encoded signed notification verifies", async () => {
  const envelope = await signed();
  expect(await parseRestNotification(new URLSearchParams(envelope).toString(), key)).toMatchObject({
    ok: true,
    outcome: "authorised",
  });
});

test("tampering only Ds_MerchantParameters invalidates the signature", async () => {
  const envelope = await signed();
  const tampered = {
    ...envelope,
    Ds_MerchantParameters: encodeMerchantParameters({ ...parameters, Ds_Amount: "200" }),
  };
  expect(await parseRestNotification(tampered, key)).toEqual({
    ok: false,
    reason: "invalid-signature",
  });
});

test("a wrong merchant key invalidates the signature", async () => {
  expect(await parseRestNotification(await signed(), wrongKey)).toEqual({
    ok: false,
    reason: "invalid-signature",
  });
});

test("malformed JSON and missing signature resolve to malformed", async () => {
  expect(await parseRestNotification("{broken", key)).toMatchObject({
    ok: false,
    reason: "malformed",
  });
  const envelope = await signed();
  const { Ds_Signature: _missing, ...withoutSignature } = envelope;
  expect(await parseRestNotification(withoutSignature, key)).toMatchObject({
    ok: false,
    reason: "malformed",
  });
});

test.each([
  ["numeric signature version", { Ds_SignatureVersion: 1 }],
  ["null merchant parameters", { Ds_MerchantParameters: null }],
  ["object signature", { Ds_Signature: {} }],
  ["missing signature version", { Ds_SignatureVersion: undefined }],
])("%s resolves to a typed malformed failure", async (_case, replacement) => {
  const envelope: Record<string, unknown> = { ...(await signed()), ...replacement };
  if ("Ds_SignatureVersion" in replacement && replacement.Ds_SignatureVersion === undefined)
    delete envelope.Ds_SignatureVersion;
  const result = await parseRestNotification(envelope, key);
  expect(result).toMatchObject({ ok: false, reason: "malformed" });
  if (result.ok || result.reason !== "malformed") throw new Error("Expected malformed result");
  expect(result.error).toBeInstanceOf(PaymentError);
  expect(result.error.code).toBe("malformed-parameters");
});

test.each(["[]", '"x"', "null"])("non-object JSON %s resolves to malformed", async (body) => {
  expect(await parseRestNotification(body, key)).toMatchObject({ ok: false, reason: "malformed" });
});

test("invalid base64 parameters resolve to malformed", async () => {
  expect(
    await parseRestNotification({ ...(await signed()), Ds_MerchantParameters: "%%%" }, key),
  ).toMatchObject({ ok: false, reason: "malformed" });
});

test("unsupported signature version preserves the received version", async () => {
  expect(
    await parseRestNotification({ ...(await signed()), Ds_SignatureVersion: "HMAC_SHA1" }, key),
  ).toEqual({
    ok: false,
    reason: "unsupported-version",
    version: "HMAC_SHA1",
  });
});

test("refund and cancellation notifications use their transaction-specific response codes", async () => {
  const refund = await signed({ ...parameters, Ds_TransactionType: "3", Ds_Response: "900" });
  const cancellation = await signed({ ...parameters, Ds_TransactionType: "9", Ds_Response: "400" });
  expect(await parseRestNotification(refund, key)).toMatchObject({
    ok: true,
    outcome: "authorised",
    parameters: { Ds_Response: "900", Ds_TransactionType: "3" },
  });
  expect(await parseRestNotification(cancellation, key)).toMatchObject({
    ok: true,
    outcome: "authorised",
  });
});
