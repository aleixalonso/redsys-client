import {
  createRedsysClient,
  createSigner,
  parseMerchantKey,
  parseOrderId,
  toAmountInCents,
} from "../dist/esm/index.js";

const merchantKey = parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");
const order = parseOrderId("1234567890");
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const decode = (value) => JSON.parse(Buffer.from(value, "base64url").toString("utf8"));

const transport = {
  async send(request) {
    const sent = JSON.parse(request.body);
    const parameters = decode(sent.Ds_MerchantParameters);
    if (parameters.Ds_Merchant_Order !== order || parameters.Ds_Merchant_TransactionType !== "0")
      throw new Error("Unexpected payment request");
    const expected = await createSigner(sent.Ds_SignatureVersion, merchantKey).sign(
      sent.Ds_MerchantParameters,
      order,
    );
    if (sent.Ds_Signature !== expected) throw new Error("Unsigned payment request");
    const encoded = /** @type {import("../dist/esm/index.js").MerchantParametersB64} */ (
      encode({
        Ds_Order: order,
        Ds_Response: "0000",
        Ds_Amount: "100",
        Ds_Currency: "978",
        Ds_MerchantCode: "999008881",
        Ds_TransactionType: "0",
      })
    );
    return {
      status: 200,
      headers: {},
      body: JSON.stringify({
        Ds_SignatureVersion: "HMAC_SHA512_V2",
        Ds_MerchantParameters: encoded,
        Ds_Signature: await createSigner("HMAC_SHA512_V2", merchantKey).sign(encoded, order),
      }),
    };
  },
};

try {
  const client = createRedsysClient({
    merchantKey,
    merchantCode: "999008881",
    terminal: "001",
    environment: "test",
    transport,
  });
  const result = await client.processPayment({
    order,
    amount: toAmountInCents(100),
    card: { pan: "4548814479727229", expiryDate: "2812", cvv2: "123" },
  });
  if (result.outcome !== "authorised") throw new Error(`Unexpected outcome: ${result.outcome}`);
  console.log(`payment: outcome=${result.outcome}, order=****${order.slice(-4)}`);
} catch (error) {
  console.error("payment: failed", error);
  process.exitCode = 1;
}
