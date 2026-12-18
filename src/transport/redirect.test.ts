import { expect, test } from "vitest";
import { PaymentError } from "../errors";
import { decodeMerchantParameters } from "../merchant/codec";
import { parseOrderId } from "../merchant/order";
import { type MerchantParameters, toAmountInCents } from "../merchant/parameters";
import { parseMerchantKey } from "../signature/key";
import { createSigner } from "../signature/signer";
import { createRedirectRequest, createRtpBackupRequest, REDSYS_ENDPOINTS } from "./redirect";

const merchantKey = parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");
const params: MerchantParameters = {
  Ds_Merchant_MerchantCode: "999008881",
  Ds_Merchant_Terminal: "1",
  Ds_Merchant_TransactionType: "0",
  Ds_Merchant_Amount: toAmountInCents(999),
  Ds_Merchant_Currency: "978",
  Ds_Merchant_Order: parseOrderId("1234567890"),
  Ds_Merchant_MerchantURL: "https://example.test/notify",
  Ds_Merchant_UrlOK: undefined,
};

test("redirect defaults to V2 and signs the exact encoded payload", async () => {
  const request = await createRedirectRequest(params, { merchantKey });
  expect(request.url).toBe(REDSYS_ENDPOINTS.production);
  expect(request.method).toBe("POST");
  expect(request.fields.Ds_SignatureVersion).toBe("HMAC_SHA512_V2");
  expect(request.fields.Ds_Signature).toBe(
    await createSigner("HMAC_SHA512_V2", merchantKey).sign(
      request.fields.Ds_MerchantParameters,
      params.Ds_Merchant_Order,
    ),
  );
  const decoded = decodeMerchantParameters(request.fields.Ds_MerchantParameters);
  expect(decoded.ok).toBe(true);
  if (decoded.ok) {
    expect(decoded.value.Ds_Merchant_Amount).toBe("999");
    expect(Object.values(decoded.value)).not.toContain(undefined);
  }
});

test.each([
  { environment: "test" as const, expected: REDSYS_ENDPOINTS.test },
  { environment: "production" as const, expected: REDSYS_ENDPOINTS.production },
])(
  "redirect selects the $environment endpoint and signs the encoded payload",
  async ({ environment, expected }) => {
    const request = await createRedirectRequest(params, { merchantKey, environment });
    expect(request.url).toBe(expected);
    expect(request.fields.Ds_Signature).toBe(
      await createSigner(request.fields.Ds_SignatureVersion, merchantKey).sign(
        request.fields.Ds_MerchantParameters,
        params.Ds_Merchant_Order,
      ),
    );
  },
);

test("redirect endpoint wins over the test environment", async () => {
  const request = await createRedirectRequest(params, {
    merchantKey,
    environment: "test",
    endpoint: "https://example.test/pay",
  });
  expect(request.url).toBe("https://example.test/pay");
  expect(request.fields.Ds_Signature).toBe(
    await createSigner(request.fields.Ds_SignatureVersion, merchantKey).sign(
      request.fields.Ds_MerchantParameters,
      params.Ds_Merchant_Order,
    ),
  );
});

test("redirect supports V1 and endpoint override", async () => {
  const request = await createRedirectRequest(params, {
    merchantKey,
    version: "HMAC_SHA256_V1",
    endpoint: "https://example.test/pay",
  });
  expect(request.url).toBe("https://example.test/pay");
  expect(request.fields.Ds_SignatureVersion).toBe("HMAC_SHA256_V1");
  expect(request.fields.Ds_Signature).toBe(
    await createSigner("HMAC_SHA256_V1", merchantKey).sign(
      request.fields.Ds_MerchantParameters,
      params.Ds_Merchant_Order,
    ),
  );
});

const backupIdOper = "18446848272627838632289363136087587";
const backupOriginal: MerchantParameters = {
  Ds_Merchant_Order: parseOrderId("1765796037"),
  Ds_Merchant_Amount: toAmountInCents(7600),
  Ds_Merchant_MerchantCode: "999008881",
  Ds_Merchant_Currency: "978",
  Ds_Merchant_TransactionType: "0",
  Ds_Merchant_Terminal: "810",
  Ds_Merchant_PayMethods: "p",
  Ds_Merchant_Bizum_IdOper: "old-id",
  Ds_Merchant_UrlOK: undefined,
};

test("RTP backup builds the signed TPV redirect from the original request", async () => {
  const request = await createRtpBackupRequest(
    {
      original: backupOriginal,
      rtpResponse: { Ds_RtpResponse: "BIZ00233", Ds_Bizum_IdOper: backupIdOper },
    },
    { merchantKey, environment: "test" },
  );
  expect(request.url).toBe(REDSYS_ENDPOINTS.test);
  expect(request.method).toBe("POST");
  expect(Object.keys(request.fields).sort()).toEqual([
    "Ds_MerchantParameters",
    "Ds_Signature",
    "Ds_SignatureVersion",
  ]);
  const decoded = decodeMerchantParameters(request.fields.Ds_MerchantParameters);
  if (!decoded.ok) throw decoded.error;
  expect(decoded.value).toMatchObject({
    Ds_Merchant_Order: "1765796037",
    Ds_Merchant_Amount: "7600",
    Ds_Merchant_MerchantCode: "999008881",
    Ds_Merchant_Currency: "978",
    Ds_Merchant_TransactionType: "0",
    Ds_Merchant_Terminal: "810",
    Ds_Merchant_PayMethods: "z",
    Ds_Merchant_Bizum_IdOper: backupIdOper,
  });
  expect(Object.values(decoded.value)).not.toContain(undefined);
  expect(request.fields.Ds_Signature).toBe(
    await createSigner(request.fields.Ds_SignatureVersion, merchantKey).sign(
      request.fields.Ds_MerchantParameters,
      backupOriginal.Ds_Merchant_Order,
    ),
  );
});

test.each([undefined, "BIZ00000"])("RTP backup rejects wrong response code %s", async (code) => {
  await expect(
    createRtpBackupRequest(
      {
        original: backupOriginal,
        rtpResponse: { Ds_RtpResponse: code, Ds_Bizum_IdOper: backupIdOper },
      },
      { merchantKey },
    ),
  ).rejects.toMatchObject({ code: "malformed-parameters" });
});

test.each([undefined, "", "  "])("RTP backup rejects missing operation id %s", async (id) => {
  await expect(
    createRtpBackupRequest(
      {
        original: backupOriginal,
        rtpResponse: { Ds_RtpResponse: "BIZ00233", Ds_Bizum_IdOper: id },
      },
      { merchantKey },
    ),
  ).rejects.toBeInstanceOf(PaymentError);
  await expect(
    createRtpBackupRequest(
      {
        original: backupOriginal,
        rtpResponse: { Ds_RtpResponse: "BIZ00233", Ds_Bizum_IdOper: id },
      },
      { merchantKey },
    ),
  ).rejects.toMatchObject({ code: "malformed-parameters" });
});
