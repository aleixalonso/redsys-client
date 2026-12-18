import {
  createRedsysClient,
  createRtpBackupRequest,
  parseOrderId,
  REDSYS_ENDPOINTS,
  toAmountInCents,
} from "../dist/esm/index.js";
import {
  assert,
  clientOptions,
  decode,
  endpoints,
  fakeTransport,
  merchantCode,
  merchantKey,
  terminal,
} from "./lib/fixture.mjs";

try {
  const order = parseOrderId("1234567904");
  const amount = toAmountInCents(100);
  const client = createRedsysClient(
    clientOptions(
      fakeTransport(
        (request, fields) => {
          assert(request.url === endpoints.checkRtp, "Wrong RTP check endpoint");
          assert(
            fields.Ds_Merchant_Bizum_MobileNumber === "+34700000000",
            "Wrong RTP mobile number",
          );
        },
        { Ds_RtpStatus: "OK", Ds_RtpResponse: "BIZ00000" },
      ),
    ),
  );
  const check = await client.checkRtpUser({ order, mobileNumber: "+34700000000" });
  assert(check.outcome === "rtpAvailable", `Unexpected RTP outcome: ${check.outcome}`);
  const redirect = await createRtpBackupRequest(
    {
      original: {
        Ds_Merchant_MerchantCode: merchantCode,
        Ds_Merchant_Terminal: terminal,
        Ds_Merchant_Order: order,
        Ds_Merchant_Amount: amount,
        Ds_Merchant_Currency: "978",
        Ds_Merchant_TransactionType: "0",
      },
      rtpResponse: { Ds_RtpResponse: "BIZ00233", Ds_Bizum_IdOper: "fixture-id-oper" },
    },
    { merchantKey, environment: "test" },
  );
  const fields = decode(redirect.fields.Ds_MerchantParameters);
  assert(redirect.url === REDSYS_ENDPOINTS.test, "Wrong backup redirect endpoint");
  assert(
    fields.Ds_Merchant_PayMethods === "z" && fields.Ds_Merchant_Bizum_IdOper === "fixture-id-oper",
    "Wrong backup fields",
  );
  assert(
    fields.Ds_Merchant_Order === order && fields.Ds_Merchant_Amount === "100",
    "Original payment changed",
  );
  console.log(`bizum-rtp: check=${check.outcome}, backup=signed only`);
} catch (error) {
  console.error("bizum-rtp: failed", error);
  process.exitCode = 1;
}
