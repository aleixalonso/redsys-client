import { createRedsysClient, parseOrderId, toAmountInCents } from "../dist/esm/index.js";
import { assert, clientOptions, endpoints, fakeTransport } from "./lib/fixture.mjs";

try {
  const mobileNumber = "+34700000000";
  const merchantUrl = "https://merchant.example.invalid/notify";
  const client = createRedsysClient(
    clientOptions(
      fakeTransport(
        (request, fields) => {
          assert(request.url === endpoints.rtp, "Wrong Bizum RTP endpoint");
          assert(fields.Ds_Merchant_PayMethods === "z", "Wrong payment method");
          assert(fields.Ds_Merchant_Bizum_MobileNumber === mobileNumber, "Wrong mobile number");
          assert(fields.Ds_Merchant_MerchantURL === merchantUrl, "Wrong merchant URL");
        },
        { Ds_Response: "9998", Ds_RtpResponse: "BIZ00000" },
      ),
    ),
  );
  const result = await client.processBizum({
    order: parseOrderId("1234567903"),
    amount: toAmountInCents(100),
    mobileNumber,
    merchantUrl,
  });
  assert(result.outcome === "pending", `Unexpected Bizum outcome: ${result.outcome}`);
  console.log(`bizum: outcome=${result.outcome}`);
} catch (error) {
  console.error("bizum: failed", error);
  process.exitCode = 1;
}
