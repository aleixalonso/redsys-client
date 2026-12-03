import { expect, test } from "vitest";
import { decodeMerchantParameters } from "../merchant/codec";
import { parseOrderId } from "../merchant/order";
import { type MerchantOperationParameters, toAmountInCents } from "../merchant/parameters";
import { parseMerchantKey } from "../signature/key";
import { createSigner } from "../signature/signer";
import { createPaymentRequest, REDSYS_REST_ENDPOINTS } from "./rest";

type AssertRequest<T extends Parameters<typeof createPaymentRequest>[0]> = T;
type AmountFreePayment = MerchantOperationParameters & { Ds_Merchant_TransactionType: "0" };
// @ts-expect-error Type 0 requires an amount and currency.
type _RejectAmountFreePayment = AssertRequest<AmountFreePayment>;

test("REST request signs exact serialized Ds_MerchantParameters", async () => {
  const merchantKey = parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");
  const order = parseOrderId("1234567890");
  const request = await createPaymentRequest(
    {
      Ds_Merchant_MerchantCode: "999008881",
      Ds_Merchant_Terminal: "001",
      Ds_Merchant_TransactionType: "0",
      Ds_Merchant_Amount: toAmountInCents(100),
      Ds_Merchant_Currency: "978",
      Ds_Merchant_Order: order,
      Ds_Merchant_MerchantURL: "https://example.test/notify",
    },
    { merchantKey, endpoint: REDSYS_REST_ENDPOINTS.test.process },
  );
  expect(request.url).toBe(REDSYS_REST_ENDPOINTS.test.process);
  expect(request.method).toBe("POST");
  expect(request.headers).toEqual({ "Content-Type": "application/json" });
  expect(request.body.Ds_Signature).toBe(
    await createSigner("HMAC_SHA512_V2", merchantKey).sign(
      request.body.Ds_MerchantParameters,
      order,
    ),
  );
  expect(decodeMerchantParameters(request.body.Ds_MerchantParameters)).toMatchObject({
    ok: true,
    value: { Ds_Merchant_Amount: "100" },
  });
});

test("frozen input parameters remain unchanged and omit an empty merchant URL", async () => {
  const merchantKey = parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");
  const parameters = Object.freeze({
    Ds_Merchant_MerchantCode: "999008881",
    Ds_Merchant_Terminal: "001",
    Ds_Merchant_TransactionType: "0" as const,
    Ds_Merchant_Amount: toAmountInCents(100),
    Ds_Merchant_Currency: "978",
    Ds_Merchant_Order: parseOrderId("1234567890"),
    Ds_Merchant_MerchantURL: "",
  });
  const request = await createPaymentRequest(parameters, {
    merchantKey,
    endpoint: REDSYS_REST_ENDPOINTS.test.process,
  });
  expect(decodeMerchantParameters(request.body.Ds_MerchantParameters)).toMatchObject({
    ok: true,
    value: { Ds_Merchant_Amount: "100" },
  });
  const decoded = decodeMerchantParameters(request.body.Ds_MerchantParameters);
  if (!decoded.ok) throw decoded.error;
  expect(decoded.value).not.toHaveProperty("Ds_Merchant_MerchantURL");
});
