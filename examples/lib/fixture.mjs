import { createSigner, parseMerchantKey, REDSYS_REST_ENDPOINTS } from "../../dist/esm/index.js";

export const merchantKey = parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");
export const merchantCode = "999008881";
export const terminal = "001";
export const endpoints = REDSYS_REST_ENDPOINTS.test;
/** @returns {import("../../dist/esm/index.js").MerchantParametersB64} */
export const encode = (value) =>
  /** @type {import("../../dist/esm/index.js").MerchantParametersB64} */ (
    Buffer.from(JSON.stringify(value)).toString("base64url")
  );
export const decode = (value) => JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
export function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export function fakeTransport(inspect, responseFields = {}) {
  return {
    async send(request) {
      const body = JSON.parse(request.body);
      const parameters = decode(body.Ds_MerchantParameters);
      const order = parameters.Ds_Merchant_Order;
      const signer = createSigner(body.Ds_SignatureVersion, merchantKey);
      assert(
        body.Ds_Signature === (await signer.sign(body.Ds_MerchantParameters, order)),
        "Invalid request signature",
      );
      inspect(request, parameters);
      const encoded = encode({
        Ds_Order: order,
        Ds_Response: "0000",
        Ds_Amount: parameters.Ds_Merchant_Amount,
        Ds_Currency: parameters.Ds_Merchant_Currency,
        Ds_MerchantCode: merchantCode,
        Ds_TransactionType: parameters.Ds_Merchant_TransactionType,
        ...responseFields,
      });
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
}

export const clientOptions = (transport) => ({
  merchantKey,
  merchantCode,
  terminal,
  environment: /** @type {const} */ ("test"),
  transport,
});
