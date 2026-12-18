import {
  createChallengeForm,
  createRedsysClient,
  createSigner,
  createThreeDSMethodForm,
  parseMerchantKey,
  parseOrderId,
  toAmountInCents,
} from "../dist/esm/index.js";

const merchantKey = parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");
const order = parseOrderId("1234567891");
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const transport = {
  async send(request) {
    if (!request.url.endsWith("/iniciaPeticionREST")) throw new Error("Unexpected endpoint");
    const encoded = /** @type {import("../dist/esm/index.js").MerchantParametersB64} */ (
      encode({
        Ds_Order: order,
        Ds_Card_PSD2: "Y",
        Ds_EMV3DS: {
          protocolVersion: "2.1.0",
          threeDSServerTransID: "fixture-server-id",
          threeDSMethodURL: "https://example.invalid/3ds-method",
        },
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
  const checked = await client.checkCard({
    order,
    amount: toAmountInCents(100),
    card: { pan: "4918019160034602", expiryDate: "2812", cvv2: "123" },
  });
  if (checked.outcome !== "ok" || !checked.threeDSMethodURL)
    throw new Error("Unexpected card-check result");
  const method = createThreeDSMethodForm({
    threeDSMethodURL: checked.threeDSMethodURL,
    threeDSServerTransID: checked.threeDSServerTransID,
    threeDSMethodNotificationURL: "https://example.invalid/method-notification",
  });
  const challenge = createChallengeForm({
    acsURL: "https://example.invalid/acs",
    creq: "fixture-creq",
    protocolVersion: checked.protocolVersion,
    threeDSServerTransID: checked.threeDSServerTransID,
  });
  console.log(
    `three-ds: checkCard=${checked.outcome}, protocol=${checked.protocolVersion}, psd2=${checked.psd2}`,
  );
  for (const [
    label,
    form,
  ] of /** @type {Array<[string, import("../dist/esm/index.js").ThreeDSForm]>} */ ([
    ["method", method],
    ["challenge", challenge],
  ])) {
    const [name, value] = Object.entries(form.fields)[0];
    console.log(`three-ds: ${label} field=${name}, length=${value.length}`);
  }
} catch (error) {
  console.error("three-ds: failed", error);
  process.exitCode = 1;
}
