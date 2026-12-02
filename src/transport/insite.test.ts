import { expect, test } from "vitest";
import { decodeMerchantParameters } from "../merchant/codec";
import { parseOrderId } from "../merchant/order";
import { toAmountInCents } from "../merchant/parameters";
import { parseMerchantKey } from "../signature/key";
import { createSigner } from "../signature/signer";
import { createInSiteRequest, type InSitePaymentInput } from "./insite";
import { REDSYS_REST_ENDPOINTS } from "./rest";

const merchantKey = parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");
const order = parseOrderId("1234567890");
const input: InSitePaymentInput = { order, amount: toAmountInCents(100), idOper: "idOper-abc/123" };
const options = { merchantKey, merchantCode: "999008881", terminal: "001" };

function decodedParameters(encoded: string): Record<string, unknown> {
  const decoded = decodeMerchantParameters(encoded);
  if (!decoded.ok) throw decoded.error;
  return decoded.value;
}

test.each(["test", "production"] as const)(
  "inSite %s request uses the REST process endpoint and signed envelope",
  async (environment) => {
    const request = await createInSiteRequest(input, { ...options, environment });
    expect(request.url).toBe(REDSYS_REST_ENDPOINTS[environment].process);
    expect(request.method).toBe("POST");
    expect(request.headers).toEqual({ "Content-Type": "application/json" });
    const { Ds_SignatureVersion, Ds_MerchantParameters, Ds_Signature } = request.body;
    expect(Ds_Signature).toBe(
      await createSigner(Ds_SignatureVersion, merchantKey).sign(Ds_MerchantParameters, order),
    );
    expect(decodedParameters(Ds_MerchantParameters)).toMatchObject({
      Ds_Merchant_IdOper: "idOper-abc/123",
      Ds_Merchant_TransactionType: "0",
      Ds_Merchant_Amount: "100",
      Ds_Merchant_MerchantCode: "999008881",
      Ds_Merchant_Terminal: "001",
      Ds_Merchant_Currency: "978",
      Ds_Merchant_Order: order,
    });
  },
);

test("inSite maps the optional payment fields and input currency", async () => {
  const request = await createInSiteRequest(
    {
      ...input,
      currency: "840",
      merchantUrl: "https://example.test/input-notify",
      description: "Product",
      merchantData: "data",
      urlOk: "https://example.test/ok",
      urlKo: "https://example.test/ko",
      titular: "Customer",
      consumerLanguage: "001",
      emv3ds: { threeDSInfo: "AuthenticationData" },
      excepSca: "TRA",
      payMethods: "C",
      cof: { ini: "S", txnid: "previous", type: "R" },
    },
    { ...options, currency: "978", merchantUrl: "https://example.test/default-notify" },
  );
  expect(decodedParameters(request.body.Ds_MerchantParameters)).toMatchObject({
    Ds_Merchant_Currency: "840",
    Ds_Merchant_MerchantURL: "https://example.test/input-notify",
    Ds_Merchant_ProductDescription: "Product",
    Ds_Merchant_MerchantData: "data",
    Ds_Merchant_UrlOK: "https://example.test/ok",
    Ds_Merchant_UrlKO: "https://example.test/ko",
    Ds_Merchant_Titular: "Customer",
    Ds_Merchant_ConsumerLanguage: "001",
    Ds_Merchant_EMV3DS: { threeDSInfo: "AuthenticationData" },
    Ds_Merchant_Excep_SCA: "TRA",
    Ds_Merchant_PayMethods: "C",
    Ds_Merchant_Cof_Ini: "S",
    Ds_Merchant_Cof_Txnid: "previous",
    Ds_Merchant_Cof_Type: "R",
  });
});

test("inSite excludes card fields even when a JavaScript caller supplies card", async () => {
  const withCard = {
    ...input,
    card: { pan: "4111111111111111", expiryDate: "2812", cvv2: "123" },
  } as unknown as InSitePaymentInput;
  const request = await createInSiteRequest(withCard, options);
  const parameters = decodedParameters(request.body.Ds_MerchantParameters);
  expect(parameters).not.toHaveProperty("Ds_Merchant_Pan");
  expect(parameters).not.toHaveProperty("Ds_Merchant_ExpiryDate");
  expect(parameters).not.toHaveProperty("Ds_Merchant_CVV2");
  expect(JSON.stringify(parameters)).not.toContain("4111111111111111");
});

test("InSitePaymentInput rejects card in an object literal", () => {
  const invalidInput: InSitePaymentInput = {
    ...input,
    // @ts-expect-error inSite accepts an operation id instead of card data.
    card: { pan: "4111111111111111", expiryDate: "2812", cvv2: "123" },
  };
  expect(invalidInput).toHaveProperty("card");
});

test("inSite can sign the card-data initiation step at iniciaPeticionREST", async () => {
  const request = await createInSiteRequest(
    { ...input, emv3ds: { threeDSInfo: "CardData" } },
    { ...options, environment: "test", endpoint: REDSYS_REST_ENDPOINTS.test.initiate },
  );
  expect(request.url).toBe(REDSYS_REST_ENDPOINTS.test.initiate);
  expect(decodedParameters(request.body.Ds_MerchantParameters)).toMatchObject({
    Ds_Merchant_IdOper: input.idOper,
    Ds_Merchant_EMV3DS: { threeDSInfo: "CardData" },
  });
});

test("inSite signs with an explicit HMAC_SHA256_V1 version", async () => {
  const request = await createInSiteRequest(input, {
    ...options,
    signatureVersion: "HMAC_SHA256_V1",
  });
  expect(request.body.Ds_SignatureVersion).toBe("HMAC_SHA256_V1");
  expect(request.body.Ds_Signature).toBe(
    await createSigner("HMAC_SHA256_V1", merchantKey).sign(
      request.body.Ds_MerchantParameters,
      order,
    ),
  );
});
