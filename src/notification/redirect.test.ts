import { expect, test } from "vitest";
import { PaymentError } from "../errors";
import { bytesToBase64, encodeMerchantParameters } from "../merchant/codec";
import { parseOrderId } from "../merchant/order";
import { parseMerchantKey } from "../signature/key";
import { createSigner } from "../signature/signer";
import type { MerchantParametersB64, SignatureVersion } from "../signature/types";
import { parseRedirectNotification } from "./redirect";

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
  version: SignatureVersion = "HMAC_SHA512_V2",
) {
  const encoded = encodeMerchantParameters(payload);
  return {
    Ds_SignatureVersion: version,
    Ds_MerchantParameters: encoded,
    Ds_Signature: await createSigner(version, key).sign(encoded as MerchantParametersB64, order),
  };
}

test("V2 signed redirection form verifies and classifies an authorised payment", async () => {
  const result = await parseRedirectNotification(
    new URLSearchParams(await signed()).toString(),
    key,
  );
  expect(result).toMatchObject({
    ok: true,
    version: "HMAC_SHA512_V2",
    outcome: "authorised",
  });
  if (!result.ok) throw new Error("Expected verified notification");
  expect(result.parameters.Ds_Order).toEqual(order);
});

test("denied payment response is classified as denied", async () => {
  const fields = await signed({ ...parameters, Ds_Response: "0190", Ds_TransactionType: "0" });
  expect(
    await parseRedirectNotification(new URLSearchParams(fields).toString(), key),
  ).toMatchObject({
    ok: true,
    outcome: "denied",
    parameters: { Ds_Response: "0190" },
  });
});

test("V1 signed redirection form also verifies", async () => {
  const fields = await signed(parameters, "HMAC_SHA256_V1");
  expect(
    await parseRedirectNotification(new URLSearchParams(fields).toString(), key),
  ).toMatchObject({
    ok: true,
    version: "HMAC_SHA256_V1",
    outcome: "authorised",
    parameters: { Ds_Order: order },
  });
});

test("URLSearchParams and a field map match the raw form body result", async () => {
  const fields = await signed();
  const form = new URLSearchParams(fields);
  const rawResult = await parseRedirectNotification(form.toString(), key);
  expect(rawResult).toMatchObject({ ok: true });
  expect(await parseRedirectNotification(form, key)).toEqual(rawResult);
  expect(await parseRedirectNotification(fields, key)).toEqual(rawResult);
});

test("percent encoding preserves standard base64 signature characters", async () => {
  let body: string | undefined;
  for (let attempt = 0; attempt < 64; attempt++) {
    const fields = await signed({ ...parameters, Ds_MerchantData: String(attempt) });
    const signature = fields.Ds_Signature.replace(/-/g, "+").replace(/_/g, "/").padEnd(88, "=");
    if (signature.includes("+") && signature.includes("/")) {
      body = new URLSearchParams({ ...fields, Ds_Signature: signature }).toString();
      break;
    }
  }

  expect(body, "Expected a signed fixture with standard base64 characters").toBeDefined();
  if (body === undefined) throw new Error("No suitable signed fixture");
  expect(body).toContain("%2B");
  expect(body).toContain("%2F");
  expect(body).toContain("%3D");
  expect(await parseRedirectNotification(body, key)).toMatchObject({ ok: true });
});

test("swapping only the signed merchant parameters invalidates the signature", async () => {
  const fields = await signed();
  const replacement = await signed({ ...parameters, Ds_Amount: "200" });
  expect(
    await parseRedirectNotification(
      { ...fields, Ds_MerchantParameters: replacement.Ds_MerchantParameters },
      key,
    ),
  ).toEqual({ ok: false, reason: "invalid-signature" });
});

test("a wrong merchant key invalidates the signature", async () => {
  expect(await parseRedirectNotification(await signed(), wrongKey)).toEqual({
    ok: false,
    reason: "invalid-signature",
  });
});

test("unsupported signature version preserves the received version", async () => {
  expect(
    await parseRedirectNotification({ ...(await signed()), Ds_SignatureVersion: "HMAC_SHA1" }, key),
  ).toEqual({ ok: false, reason: "unsupported-version", version: "HMAC_SHA1" });
});

const fieldNames = ["Ds_SignatureVersion", "Ds_MerchantParameters", "Ds_Signature"] as const;
for (const field of fieldNames) {
  test(`missing ${field} resolves to malformed`, async () => {
    const fields: Record<string, string> = { ...(await signed()) };
    delete fields[field];
    await expectMalformed(fields);
  });
  test(`empty ${field} resolves to malformed`, async () => {
    await expectMalformed({ ...(await signed()), [field]: "" });
  });
}

async function expectMalformed(body: string | URLSearchParams | Record<string, string>) {
  const result = await parseRedirectNotification(body, key);
  expect(result).toMatchObject({ ok: false, reason: "malformed" });
  if (result.ok || result.reason !== "malformed") throw new Error("Expected malformed result");
  expect(result.error).toBeInstanceOf(PaymentError);
  expect(result.error.code).toBe("malformed-parameters");
}

test("non-string signature in field map resolves to malformed", async () => {
  await expectMalformed({ ...(await signed()), Ds_Signature: null } as unknown as Record<
    string,
    string
  >);
});

test("a body without an equals sign resolves to malformed", async () => {
  await expectMalformed("not a form");
});

test("a form with only unknown fields resolves to malformed", async () => {
  await expectMalformed("foo=bar");
});

test("a form with a mis-cased signature field resolves to malformed", async () => {
  const { Ds_Signature, ...fields } = await signed();
  await expectMalformed(new URLSearchParams({ ...fields, ds_signature: Ds_Signature }).toString());
});

test("non-base64 merchant parameters resolve to malformed", async () => {
  await expectMalformed({ ...(await signed()), Ds_MerchantParameters: "%%%" });
});

test.each(["Ds_MerchantParameters", "Ds_Signature"] as const)(
  "duplicate %s form field resolves to malformed",
  async (field) => {
    const form = new URLSearchParams(await signed());
    form.append(field, form.get(field) ?? "");
    await expectMalformed(form.toString());
    await expectMalformed(form);
  },
);

test.each(["", "%", "%zz", "&&&", "Ds_SignatureVersion=", "x".repeat(100_000)])(
  "adversarial form input resolves without rejecting",
  async (body) => {
    const result = await parseRedirectNotification(body, key);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("Expected failed notification");
    expect(["malformed", "invalid-signature", "unsupported-version"]).toContain(result.reason);
  },
);

test("whitespace signature resolves without rejecting", async () => {
  expect(
    await parseRedirectNotification({ ...(await signed()), Ds_Signature: "   " }, key),
  ).toEqual({ ok: false, reason: "invalid-signature" });
});

test.each([
  ["refund", "3", "900"],
  ["cancellation", "9", "400"],
])("%s is authorised for its transaction response code", async (_name, type, response) => {
  const fields = await signed({ ...parameters, Ds_TransactionType: type, Ds_Response: response });
  expect(
    await parseRedirectNotification(new URLSearchParams(fields).toString(), key),
  ).toMatchObject({
    ok: true,
    outcome: "authorised",
    parameters: { Ds_Response: response, Ds_TransactionType: type },
  });
});
