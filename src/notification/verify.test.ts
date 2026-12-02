import { expect, test } from "vitest";
import { bytesToBase64, encodeMerchantParameters } from "../merchant/codec";
import { parseOrderId } from "../merchant/order";
import { parseMerchantKey } from "../signature/key";
import { createSigner } from "../signature/signer";
import type { SignatureVersion } from "../signature/types";
import { type NotificationEnvelope, verifyNotification } from "./verify";

const key = parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");
const wrongKey = parseMerchantKey(bytesToBase64(new Uint8Array(24).fill(7)));
const order = parseOrderId("1234567890");
const parameters = {
  Ds_Amount: "999",
  Ds_Order: order,
  Ds_Response: "0000",
  Ds_MerchantCode: "999008881",
  Ds_Currency: "978",
  Ds_TransactionType: "0",
  Ds_Custom: "hello",
};

async function envelope(version: SignatureVersion): Promise<NotificationEnvelope> {
  const encoded = encodeMerchantParameters(parameters);
  return {
    signatureVersion: version,
    merchantParameters: encoded,
    signature: await createSigner(version, key).sign(encoded, order),
  };
}

test.each(["HMAC_SHA512_V2", "HMAC_SHA256_V1"] as SignatureVersion[])(
  "valid %s notification succeeds",
  async (version) => {
    expect(await verifyNotification(await envelope(version), key)).toEqual({
      ok: true,
      version,
      outcome: "authorised",
      parameters,
    });
  },
);

test("notification signs the raw posted base64 text", async () => {
  const encoded = bytesToBase64(new TextEncoder().encode(JSON.stringify(parameters)));
  const signature = await createSigner("HMAC_SHA512_V2", key).sign(
    encoded as ReturnType<typeof encodeMerchantParameters>,
    order,
  );
  expect(
    (
      await verifyNotification(
        { signatureVersion: "HMAC_SHA512_V2", merchantParameters: encoded, signature },
        key,
      )
    ).ok,
  ).toBe(true);
});

test("tampering, wrong key and invalid base64 signatures return invalid-signature", async () => {
  const valid = await envelope("HMAC_SHA512_V2");
  expect(
    await verifyNotification(
      {
        ...valid,
        merchantParameters: encodeMerchantParameters({ ...parameters, Ds_Amount: "1000" }),
      },
      key,
    ),
  ).toEqual({ ok: false, reason: "invalid-signature" });
  expect(await verifyNotification(valid, wrongKey)).toEqual({
    ok: false,
    reason: "invalid-signature",
  });
  expect(await verifyNotification({ ...valid, signature: "%%%" }, key)).toEqual({
    ok: false,
    reason: "invalid-signature",
  });
});

test("unknown version returns the received version", async () => {
  expect(
    await verifyNotification(
      { ...(await envelope("HMAC_SHA512_V2")), signatureVersion: "future" },
      key,
    ),
  ).toEqual({ ok: false, reason: "unsupported-version", version: "future" });
});

test.each(["%%%", "e30extra", "MQ=="])(
  "bad merchant parameters return malformed without throwing",
  async (merchantParameters) => {
    const result = await verifyNotification(
      { ...(await envelope("HMAC_SHA512_V2")), merchantParameters },
      key,
    );
    expect(result).toMatchObject({ ok: false, reason: "malformed" });
  },
);

test("missing and invalid order return malformed without throwing", async () => {
  const base = await envelope("HMAC_SHA512_V2");
  for (const payload of [
    { ...parameters, Ds_Order: undefined },
    { ...parameters, Ds_Order: "bad" },
  ]) {
    expect(
      await verifyNotification(
        { ...base, merchantParameters: encodeMerchantParameters(payload) },
        key,
      ),
    ).toMatchObject({ ok: false, reason: "malformed" });
  }
});

test("garbage and non-object envelopes never reject with a branded key", async () => {
  for (const body of [null, 42, "garbage", {}, []]) {
    await expect(verifyNotification(body as NotificationEnvelope, key)).resolves.toMatchObject({
      ok: false,
      reason: "malformed",
    });
  }
});
