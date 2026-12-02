import {
  createPaymentRequest,
  parseMerchantKey,
  parseOrderId,
  REDSYS_REST_ENDPOINTS,
  toAmountInCents,
} from "../dist/esm/index.js";

try {
  const request = await createPaymentRequest(
    {
      Ds_Merchant_MerchantCode: "999008881",
      Ds_Merchant_Terminal: "001",
      Ds_Merchant_TransactionType: "3",
      Ds_Merchant_Order: parseOrderId("1234567893"),
      Ds_Merchant_Amount: toAmountInCents(100),
      Ds_Merchant_Currency: "978",
    },
    {
      merchantKey: parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7"),
      endpoint: REDSYS_REST_ENDPOINTS.test.process,
    },
  );
  const parameters = JSON.parse(
    Buffer.from(request.body.Ds_MerchantParameters, "base64url").toString("utf8"),
  );
  if (parameters.Ds_Merchant_TransactionType !== "3")
    throw new Error("Unexpected transaction type");
  console.log(`refund: signed fields=${Object.keys(request.body).join(", ")}`);
  console.log(`refund: merchant parameters=${JSON.stringify(parameters)}`);
} catch (error) {
  console.error("refund: failed", error);
  process.exitCode = 1;
}
