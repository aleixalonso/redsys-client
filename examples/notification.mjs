import {
  createSigner,
  parseMerchantKey,
  parseOrderId,
  parseRestNotification,
} from "../dist/esm/index.js";

const merchantKey = parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");
const order = parseOrderId("1234567892");

try {
  const parameters = /** @type {import("../dist/esm/index.js").MerchantParametersB64} */ (
    Buffer.from(
      JSON.stringify({
        Ds_Order: order,
        Ds_Amount: "100",
        Ds_Response: "0000",
        Ds_Currency: "978",
        Ds_MerchantCode: "999008881",
        Ds_TransactionType: "0",
      }),
    ).toString("base64url")
  );
  const body = {
    Ds_SignatureVersion: "HMAC_SHA512_V2",
    Ds_MerchantParameters: parameters,
    Ds_Signature: await createSigner("HMAC_SHA512_V2", merchantKey).sign(parameters, order),
  };
  const valid = await parseRestNotification(JSON.stringify(body), merchantKey);
  if (!valid.ok || valid.outcome !== "authorised")
    throw new Error("Valid notification was rejected");
  const tamperedParameters = Buffer.from(
    JSON.stringify({
      ...JSON.parse(Buffer.from(parameters, "base64url").toString("utf8")),
      Ds_Amount: "200",
    }),
  ).toString("base64url");
  const tampered = await parseRestNotification(
    { ...body, Ds_MerchantParameters: tamperedParameters },
    merchantKey,
  );
  if (!("reason" in tampered) || tampered.reason !== "invalid-signature")
    throw new Error("Tampered notification was accepted");
  console.log(
    `notification: valid=${valid.outcome}, tampered=${"reason" in tampered ? tampered.reason : "unexpected"}`,
  );
} catch (error) {
  console.error("notification: failed", error);
  process.exitCode = 1;
}
