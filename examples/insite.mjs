import {
  createInSiteRequest,
  createSigner,
  parseOrderId,
  toAmountInCents,
} from "../dist/esm/index.js";
import { assert, clientOptions, decode, endpoints, merchantKey } from "./lib/fixture.mjs";

try {
  const order = parseOrderId("1234567900");
  const request = await createInSiteRequest(
    { order, amount: toAmountInCents(100), idOper: "fixture-id-oper" },
    clientOptions(undefined),
  );
  const fields = decode(request.body.Ds_MerchantParameters);
  assert(request.url === endpoints.process, "Wrong inSite test endpoint");
  assert(fields.Ds_Merchant_IdOper === "fixture-id-oper", "Missing operation id");
  assert(
    fields.Ds_Merchant_Order === order && fields.Ds_Merchant_Amount === "100",
    "Wrong order or amount",
  );
  assert(
    fields.Ds_Merchant_Currency === "978" && fields.Ds_Merchant_TransactionType === "0",
    "Wrong payment fields",
  );
  assert(
    request.body.Ds_Signature ===
      (await createSigner(request.body.Ds_SignatureVersion, merchantKey).sign(
        request.body.Ds_MerchantParameters,
        order,
      )),
    "Invalid signature",
  );
  console.log("insite: signed test request verified");
} catch (error) {
  console.error("insite: failed", error);
  process.exitCode = 1;
}
