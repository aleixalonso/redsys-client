import { expect, test, vi } from "vitest";
import { createRedsysClient } from "./client";
import {
  base64ToBytes,
  decodeMerchantParameters,
  encodeMerchantParameters,
} from "./merchant/codec";
import { parseOrderId } from "./merchant/order";
import { toAmountInCents } from "./merchant/parameters";
import { isAuthorisedResponse } from "./merchant/response";
import { parseCardToken } from "./merchant/token";
import { parseMerchantKey } from "./signature/key";
import { createSigner } from "./signature/signer";
import type { HttpRequest, HttpTransport } from "./transport/http";
import { REDSYS_REST_ENDPOINTS } from "./transport/rest";

const merchantKey = parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");
const order = parseOrderId("1234567890");
const input = {
  order,
  amount: toAmountInCents(100),
  card: { pan: "4548810000000003", expiryDate: "2812", cvv2: "123" },
};
const responseParameters = {
  Ds_Order: order,
  Ds_Response: "0000",
  Ds_Amount: "100",
  Ds_Currency: "978",
  Ds_MerchantCode: "999008881",
  Ds_TransactionType: "0",
};

function client(transport: HttpTransport) {
  return createRedsysClient({
    merchantKey,
    merchantCode: "999008881",
    terminal: "001",
    environment: "test",
    transport,
  });
}
function fake(
  value: Record<string, unknown> = responseParameters,
  status = 200,
  inspect?: (request: HttpRequest, parameters: Record<string, unknown>) => void,
): HttpTransport {
  return {
    async send(request) {
      const envelope: unknown = JSON.parse(request.body);
      expect(envelope).toBeTypeOf("object");
      const body = envelope as Record<string, string>;
      const decoded = decodeMerchantParameters(body.Ds_MerchantParameters);
      expect(decoded.ok).toBe(true);
      if (!decoded.ok) throw decoded.error;
      expect(body.Ds_Signature).toBe(
        await createSigner(body.Ds_SignatureVersion as "HMAC_SHA512_V2", merchantKey).sign(
          body.Ds_MerchantParameters as ReturnType<typeof encodeMerchantParameters>,
          decoded.value.Ds_Merchant_Order as typeof order,
        ),
      );
      inspect?.(request, decoded.value);
      const encoded = encodeMerchantParameters(value);
      return {
        status,
        headers: {},
        body: JSON.stringify({
          Ds_SignatureVersion: "HMAC_SHA512_V2",
          Ds_MerchantParameters: encoded,
          Ds_Signature: await createSigner("HMAC_SHA512_V2", merchantKey).sign(
            encoded,
            value.Ds_Order as typeof order,
          ),
        }),
      };
    },
  };
}

test("authorised, denied and challenge responses classify after signature verification", async () => {
  expect((await client(fake()).processPayment(input)).outcome).toBe("authorised");
  const denied = await client(fake({ ...responseParameters, Ds_Response: "190" })).processPayment(
    input,
  );
  expect(denied).toMatchObject({ outcome: "denied", responseCode: "190" });
  const challenge = await client(
    fake({
      ...responseParameters,
      Ds_EMV3DS: {
        threeDSInfo: "ChallengeRequest",
        acsURL: "https://acs.test",
        creq: "abc",
        protocolVersion: "2.2.0",
      },
    }),
  ).processPayment(input);
  expect(challenge).toMatchObject({
    outcome: "challengeRequired",
    challenge: { acsURL: "https://acs.test", creq: "abc" },
  });
});

test("MOTO sends signed card parameters to the process endpoint and classifies approval", async () => {
  const api = client(
    fake({ ...responseParameters, Ds_SecurePayment: "0" }, 200, (request, parameters) => {
      expect(request.url).toBe(REDSYS_REST_ENDPOINTS.test.process);
      expect(parameters).toMatchObject({
        Ds_Merchant_TransactionType: "0",
        Ds_Merchant_DirectPayment: "moto",
        Ds_Merchant_Pan: input.card.pan,
        Ds_Merchant_ExpiryDate: input.card.expiryDate,
        Ds_Merchant_CVV2: input.card.cvv2,
      });
      expect(parameters).not.toHaveProperty("Ds_Merchant_EMV3DS");
    }),
  );
  expect(await api.processMotoPayment(input)).toMatchObject({
    outcome: "authorised",
    parameters: { Ds_Response: "0000", Ds_SecurePayment: "0" },
  });
});

test("Bizum signs an RTP request and treats accepted initiation as pending", async () => {
  const result = await client(
    fake(
      { ...responseParameters, Ds_Response: "9998", Ds_RtpResponse: "BIZ00000" },
      200,
      (request, parameters) => {
        expect(request.url).toBe(REDSYS_REST_ENDPOINTS.test.rtp);
        expect(parameters).toMatchObject({
          Ds_Merchant_TransactionType: "0",
          Ds_Merchant_PayMethods: "z",
          Ds_Merchant_Bizum_MobileNumber: "+34700000000",
          Ds_Merchant_MerchantURL: "https://merchant.test/notify",
        });
      },
    ),
  ).processBizum({
    order,
    amount: input.amount,
    mobileNumber: "+34700000000",
    merchantUrl: "https://merchant.test/notify",
  });
  expect(result).toMatchObject({ outcome: "pending", parameters: { Ds_RtpResponse: "BIZ00000" } });
});

const rtpCheckOrder = parseOrderId("1612280107");
const rtpCheckResponse = {
  Ds_RtpStatus: "OK",
  Ds_RtpResponse: "BIZ00000",
  Ds_RtpDescription: "Operacion realizada correctamente",
  Ds_MerchantCode: "999008881",
  Ds_Terminal: "871",
  // The guide's sample response uses a different order from its request.
  Ds_Order: parseOrderId("1612280505"),
  Ds_Currency: "978",
  Ds_Amount: "145",
};
const rtpCheckInput = { order: rtpCheckOrder, mobileNumber: "+34700000000" };

test("RTP availability check signs the guide example and verifies its response", async () => {
  const api = createRedsysClient({
    merchantKey,
    merchantCode: "999008881",
    terminal: "871",
    environment: "test",
    transport: fake(rtpCheckResponse, 200, (request, parameters) => {
      expect(request.url).toBe(REDSYS_REST_ENDPOINTS.test.checkRtp);
      expect(parameters).toEqual({
        Ds_Merchant_MerchantCode: "999008881",
        Ds_Merchant_Terminal: "871",
        Ds_Merchant_Order: rtpCheckOrder,
        Ds_Merchant_Bizum_MobileNumber: "+34700000000",
        Ds_Merchant_Amount: "145",
        Ds_Merchant_Currency: "978",
      });
    }),
  });
  expect(
    await api.checkRtpUser({ ...rtpCheckInput, amount: toAmountInCents(145), currency: "978" }),
  ).toMatchObject({
    outcome: "rtpAvailable",
    version: "HMAC_SHA512_V2",
    parameters: rtpCheckResponse,
  });
});

test.each([
  ["OK", "BIZ00000", "rtpAvailable"],
  ["KO", "BIZ00000", "bizumWithoutRtp"],
  ["KO", "BIZ00009", "noBizum"],
  ["KO", "BIZ00001", "rejected"],
] as const)("RTP check classifies %s and %s as %s", async (status, code, outcome) => {
  const result = await client(
    fake({ ...rtpCheckResponse, Ds_RtpStatus: status, Ds_RtpResponse: code }),
  ).checkRtpUser(rtpCheckInput);
  expect(result.outcome).toBe(outcome);
  if (outcome === "noBizum" || outcome === "rejected") {
    expect(result).toMatchObject({ responseCode: code });
  }
});

test.each([
  { Ds_RtpStatus: undefined },
  { Ds_RtpStatus: "UNKNOWN" },
  { Ds_RtpResponse: undefined },
  { Ds_RtpResponse: "BIZ00X00" },
])("RTP check rejects malformed response fields: %j", async (fields) => {
  expect(
    await client(fake({ ...rtpCheckResponse, ...fields })).checkRtpUser(rtpCheckInput),
  ).toMatchObject({
    outcome: "error",
    error: { code: "invalid-response" },
  });
});

test("RTP check omits optional fields and emits supplied consultations", async () => {
  const seen: Record<string, unknown>[] = [];
  const api = client(fake(rtpCheckResponse, 200, (_request, parameters) => seen.push(parameters)));
  await api.checkRtpUser(rtpCheckInput);
  await api.checkRtpUser({
    ...rtpCheckInput,
    amount: toAmountInCents(145),
    currency: "978",
    cofTxnid: "ABC123",
    excepSca: "Y",
  });
  expect(seen[0]).toEqual({
    Ds_Merchant_MerchantCode: "999008881",
    Ds_Merchant_Terminal: "001",
    Ds_Merchant_Order: rtpCheckOrder,
    Ds_Merchant_Bizum_MobileNumber: "+34700000000",
  });
  expect(seen[1]).toMatchObject({
    Ds_Merchant_Amount: "145",
    Ds_Merchant_Currency: "978",
    Ds_Merchant_Cof_Txnid: "ABC123",
    Ds_Merchant_Excep_SCA: "Y",
  });
});

test.each(["", "1234", "+1234567890123456", "347 000 000"])(
  "RTP check rejects invalid mobile numbers before transport",
  async (mobileNumber) => {
    const send = vi.fn(fake().send);
    expect(await client({ send }).checkRtpUser({ ...rtpCheckInput, mobileNumber })).toMatchObject({
      outcome: "error",
      error: { code: "malformed-parameters" },
    });
    expect(send).not.toHaveBeenCalled();
  },
);

test.each(["", "too-long-for-the-field", "A_B"])(
  "RTP check rejects invalid COF transaction ids before transport",
  async (cofTxnid) => {
    const send = vi.fn(fake().send);
    expect(await client({ send }).checkRtpUser({ ...rtpCheckInput, cofTxnid })).toMatchObject({
      outcome: "error",
      error: { code: "malformed-parameters" },
    });
    expect(send).not.toHaveBeenCalled();
  },
);

test("RTP check endpoint override wins over the environment", async () => {
  const api = createRedsysClient({
    merchantKey,
    merchantCode: "999008881",
    terminal: "871",
    environment: "test",
    checkRtpEndpoint: "https://example.test/check-rtp",
    transport: fake(rtpCheckResponse, 200, (request) => {
      expect(request.url).toBe("https://example.test/check-rtp");
    }),
  });
  expect((await api.checkRtpUser(rtpCheckInput)).outcome).toBe("rtpAvailable");
});

test("RTP check returns transport and signature errors", async () => {
  expect(await client(fake(rtpCheckResponse, 500)).checkRtpUser(rtpCheckInput)).toMatchObject({
    outcome: "error",
    error: { code: "http-status" },
  });
  expect(
    await client({
      send: async () => {
        throw new Error("offline");
      },
    }).checkRtpUser(rtpCheckInput),
  ).toMatchObject({ outcome: "error", error: { code: "transport" } });
  const valid = fake(rtpCheckResponse);
  const tampered: HttpTransport = {
    async send(request) {
      const response = await valid.send(request);
      const envelope = JSON.parse(response.body);
      return { ...response, body: JSON.stringify({ ...envelope, Ds_Signature: "invalid" }) };
    },
  };
  expect(await client(tampered).checkRtpUser(rtpCheckInput)).toMatchObject({
    outcome: "error",
    error: { code: "invalid-signature" },
  });
});

test("wallet payment and preauthorisation send the guide's XPAY mapping", async () => {
  const seen: Record<string, unknown>[] = [];
  const api = client(
    fake(responseParameters, 200, (_request, parameters) => seen.push(parameters)),
  );
  await api.processPayment({
    order,
    amount: input.amount,
    xpay: { origin: "Apple", type: "WEB", data: "AB12" },
  });
  await api.processPayment({
    order,
    amount: input.amount,
    xpay: { origin: "Android", type: "InApp", data: "YWJj" },
  });
  await api.preauthorize({
    order,
    amount: input.amount,
    xpay: { origin: "Apple", type: "InApp", data: "CD34" },
  });
  expect(seen).toMatchObject([
    {
      Ds_Merchant_TransactionType: "0",
      DS_XPAYDATA: "AB12",
      DS_XPAYTYPE: "Apple",
      DS_XPAYORIGEN: "WEB",
    },
    {
      Ds_Merchant_TransactionType: "0",
      DS_XPAYDATA: "YWJj",
      DS_XPAYTYPE: "Google",
      DS_XPAYORIGEN: "InApp",
    },
    {
      Ds_Merchant_TransactionType: "1",
      DS_XPAYDATA: "CD34",
      DS_XPAYTYPE: "Apple",
      DS_XPAYORIGEN: "InApp",
    },
  ]);
  const request = await api.createPaymentRequest({
    order,
    amount: input.amount,
    xpay: { origin: "Android", type: "WEB", data: "YWJj" },
  });
  expect(decodeMerchantParameters(request.body.Ds_MerchantParameters)).toMatchObject({
    ok: true,
    value: { DS_XPAYDATA: "YWJj", DS_XPAYTYPE: "Google", DS_XPAYORIGEN: "WEB" },
  });
});

test.each(["processPayment", "preauthorize"] as const)(
  "%s rejects blank wallet data without using the transport",
  async (operation) => {
    const send = vi.fn(fake().send);
    const result = await client({ send })[operation]({
      order,
      amount: input.amount,
      xpay: { origin: "Apple", type: "WEB", data: "  " },
    });
    expect(result).toMatchObject({ outcome: "error", error: { code: "malformed-parameters" } });
    expect(send).not.toHaveBeenCalled();
  },
);

test("Bizum classifies signed RTP denial and missing response code", async () => {
  const bizum = { order, amount: input.amount, mobileNumber: "+34700000000" };
  expect(
    await client(fake({ ...responseParameters, Ds_RtpResponse: "BIZ00009" })).processBizum(bizum),
  ).toMatchObject({ outcome: "denied", responseCode: "BIZ00009" });
  expect(await client(fake(responseParameters)).processBizum(bizum)).toMatchObject({
    outcome: "error",
    error: { code: "invalid-response" },
  });
});

test.each([undefined, "", "347 000 000", "1234", "+1234567890123456"])(
  "Bizum rejects malformed mobile numbers before transport",
  async (mobileNumber) => {
    const send = vi.fn(fake().send);
    const result = await client({ send }).processBizum({
      order,
      amount: input.amount,
      mobileNumber: mobileNumber as string,
    });
    expect(result).toMatchObject({ outcome: "error", error: { code: "malformed-parameters" } });
    if (result.outcome === "error" && mobileNumber)
      expect(result.error.message).not.toContain(mobileNumber);
    expect(send).not.toHaveBeenCalled();
  },
);

test.each([
  ["missing card", { order, amount: input.amount }],
  ["supplied EMV3DS", { ...input, emv3ds: { threeDSInfo: "CardData" as const } }],
] as const)("MOTO rejects %s without calling the transport", async (_reason, invalidInput) => {
  const send = vi.fn(fake().send);
  expect(await client({ send }).processMotoPayment(invalidInput)).toMatchObject({
    outcome: "error",
    error: { code: "malformed-parameters" },
  });
  expect(send).not.toHaveBeenCalled();
});

test("MOTO classifies a signed denial", async () => {
  const api = client(fake({ ...responseParameters, Ds_Response: "0190", Ds_SecurePayment: "0" }));
  expect(await api.processMotoPayment(input)).toMatchObject({
    outcome: "denied",
    responseCode: "0190",
  });
});

test("operations map transaction types and the process endpoint", async () => {
  const seen: string[] = [];
  const transport = fake(responseParameters, 200, (request, parameters) => {
    expect(request.url).toBe(REDSYS_REST_ENDPOINTS.test.process);
    seen.push(String(parameters.Ds_Merchant_TransactionType));
  });
  const api = client(transport);
  await api.processPayment(input);
  await api.preauthorize(input);
  await api.confirm(input);
  await api.refund(input);
  await api.cancel(input);
  expect(seen).toEqual(["0", "1", "2", "3", "9"]);
});

test("payment maps all English input fields to Ds_Merchant fields", async () => {
  const api = client(fake());
  const request = await api.createPaymentRequest({
    ...input,
    description: "Book",
    merchantData: "opaque",
    merchantUrl: "https://merchant.test/notify",
    urlOk: "https://merchant.test/ok",
    urlKo: "https://merchant.test/ko",
    titular: "Customer",
    consumerLanguage: "001",
    payMethods: "C",
    excepSca: "TRA",
    cof: { ini: "S", txnid: "tx", type: "R" },
    emv3ds: { threeDSInfo: "CardData" },
  });
  const decoded = decodeMerchantParameters(request.body.Ds_MerchantParameters);
  expect(decoded).toMatchObject({
    ok: true,
    value: {
      Ds_Merchant_Amount: "100",
      Ds_Merchant_Pan: input.card.pan,
      Ds_Merchant_ExpiryDate: input.card.expiryDate,
      Ds_Merchant_CVV2: "123",
      Ds_Merchant_ProductDescription: "Book",
      Ds_Merchant_MerchantData: "opaque",
      Ds_Merchant_MerchantURL: "https://merchant.test/notify",
      Ds_Merchant_UrlOK: "https://merchant.test/ok",
      Ds_Merchant_UrlKO: "https://merchant.test/ko",
      Ds_Merchant_Titular: "Customer",
      Ds_Merchant_ConsumerLanguage: "001",
      Ds_Merchant_PayMethods: "C",
      Ds_Merchant_Excep_SCA: "TRA",
      Ds_Merchant_Cof_Ini: "S",
      Ds_Merchant_Cof_Txnid: "tx",
      Ds_Merchant_Cof_Type: "R",
      Ds_Merchant_EMV3DS: { threeDSInfo: "CardData" },
    },
  });
});

test("card check calls iniciaPeticionREST and extracts 3DS fields", async () => {
  const api = client(
    fake(
      {
        Ds_Order: order,
        Ds_Card_PSD2: "Y",
        Ds_EMV3DS: {
          protocolVersion: "2.2.0",
          threeDSServerTransID: "server-id",
          threeDSMethodURL: "https://method.test",
        },
      },
      200,
      (request, parameters) => {
        expect(request.url).toBe(REDSYS_REST_ENDPOINTS.test.initiate);
        expect(parameters.Ds_Merchant_TransactionType).toBe("0");
        expect(parameters.Ds_Merchant_EMV3DS).toEqual({ threeDSInfo: "CardData" });
      },
    ),
  );
  expect(await api.checkCard(input)).toMatchObject({
    outcome: "ok",
    protocolVersion: "2.2.0",
    threeDSServerTransID: "server-id",
    threeDSMethodURL: "https://method.test",
    psd2: true,
  });
});

test("card check requests DCC and returns a signed offer", async () => {
  const api = client(
    fake(
      {
        Ds_Order: order,
        Ds_EMV3DS: { protocolVersion: "2.2.0", threeDSServerTransID: "server-id" },
        Ds_DCC: {
          InfoMonedaTarjeta: { monedaDCC: "840", importeDCC: "23.37", markUp: 0.03 },
          InfoMonedaComercio: { monedaCome: "978", importeCome: "20.00" },
        },
      },
      200,
      (request, parameters) => {
        expect(request.url).toBe(REDSYS_REST_ENDPOINTS.test.initiate);
        expect(parameters.Ds_Merchant_DCC).toBe("Y");
      },
    ),
  );
  expect(await api.checkCard({ ...input, dcc: true })).toMatchObject({
    outcome: "ok",
    dcc: {
      card: { currency: "840", amount: "23.37", markUp: "0.03" },
      merchant: { currency: "978", amount: "20.00" },
    },
  });
});

test("card check omits DCC unless requested and returns no unavailable offer", async () => {
  for (const dcc of [undefined, { dataDCC: "No se aplica DCC" }]) {
    const api = client(
      fake(
        {
          Ds_Order: order,
          Ds_EMV3DS: { protocolVersion: "2.2.0", threeDSServerTransID: "server-id" },
          ...(dcc ? { Ds_DCC: dcc } : {}),
        },
        200,
        (_request, parameters) => expect(parameters).not.toHaveProperty("Ds_Merchant_DCC"),
      ),
    );
    expect(await api.checkCard(input)).not.toHaveProperty("dcc");
  }
});

test("payment and preauthorisation echo the DCC selection and surface response fields", async () => {
  const api = client(
    fake(
      {
        ...responseParameters,
        Ds_Currency_DCC: "840",
        Ds_Amount_DCC: "23.37",
        Ds_CurrencyName_DCC: "USD",
        Ds_Markup_DCC: "3.0%25",
        Ds_ExchangeRate_DCC: "1.123",
        Ds_ExchangeRateBCE_DCC: "1,136092",
        Ds_PercentageOverBCE_DCC: "3.0%25",
      },
      200,
      (_request, parameters) => {
        expect(parameters.Ds_Merchant_DCC).toEqual({ monedaDCC: "840", importeDCC: "23.37" });
      },
    ),
  );
  for (const result of [
    await api.processPayment({ ...input, dcc: { currency: "840", amount: "23.37" } }),
    await api.preauthorize({ ...input, dcc: { currency: "840", amount: "23.37" } }),
  ]) {
    expect(result).toMatchObject({
      outcome: "authorised",
      parameters: { Ds_Markup_DCC: "3.0%25", Ds_ExchangeRateBCE_DCC: "1,136092" },
    });
  }
});

test("tokenize sends initial CIT fields and returns the verified card reference", async () => {
  const token = "0123456789ABCDEF0123456789ABCDEF01234567";
  const api = client(
    fake(
      {
        ...responseParameters,
        Ds_Merchant_Identifier: token,
        Ds_Merchant_Cof_Txnid: "transaction-id",
        Ds_ExpiryDate: "2812",
        Ds_Card_Number: "454881******0003",
        Ds_Card_Last4: "0003",
      },
      200,
      (request, parameters) => {
        expect(request.url).toBe(REDSYS_REST_ENDPOINTS.test.process);
        expect(parameters).toMatchObject({
          Ds_Merchant_TransactionType: "0",
          Ds_Merchant_Identifier: "REQUIRED",
          Ds_Merchant_Cof_Ini: "S",
          Ds_Merchant_Cof_Type: "R",
          Ds_Merchant_Pan: input.card.pan,
          Ds_Merchant_ExpiryDate: input.card.expiryDate,
          Ds_Merchant_CVV2: input.card.cvv2,
          Ds_Merchant_Excep_SCA: "TRA",
          Ds_Merchant_EMV3DS: { threeDSInfo: "CardData" },
        });
      },
    ),
  );
  expect(
    await api.tokenize({
      ...input,
      cofType: "R",
      excepSca: "TRA",
      emv3ds: { threeDSInfo: "CardData" },
    }),
  ).toMatchObject({
    outcome: "tokenized",
    token: parseCardToken(token),
    transactionId: "transaction-id",
    expiryDate: "2812",
    cardLast4: "0003",
    cardNumber: "454881******0003",
  });
});

test("tokenize preserves denial and challenge classification", async () => {
  expect(
    await client(fake({ ...responseParameters, Ds_Response: "0190" })).tokenize(input),
  ).toMatchObject({ outcome: "denied", responseCode: "0190" });
  expect(
    await client(
      fake({
        ...responseParameters,
        Ds_EMV3DS: { threeDSInfo: "ChallengeRequest", acsURL: "https://acs.test", creq: "abc" },
      }),
    ).tokenize(input),
  ).toMatchObject({ outcome: "challengeRequired", challenge: { creq: "abc" } });
});

test("tokenize rejects missing card before transport and missing or malformed issued references after approval", async () => {
  const send = vi.fn(fake().send);
  expect(
    await client({ send }).tokenize({ order, amount: input.amount } as Parameters<
      ReturnType<typeof client>["tokenize"]
    >[0]),
  ).toMatchObject({ outcome: "error", error: { code: "malformed-parameters" } });
  expect(send).not.toHaveBeenCalled();
  for (const reference of [undefined, "bad-reference"]) {
    expect(
      await client(
        fake({
          ...responseParameters,
          ...(reference ? { Ds_Merchant_Identifier: reference } : {}),
        }),
      ).tokenize(input),
    ).toMatchObject({ outcome: "error", error: { code: "invalid-response" } });
  }
});

test("chargeToken sends reference without card fields and uses payment classification", async () => {
  const token = parseCardToken("0123456789ABCDEF0123456789ABCDEF01234567");
  const api = client(
    fake(responseParameters, 200, (request, parameters) => {
      expect(request.url).toBe(REDSYS_REST_ENDPOINTS.test.process);
      expect(parameters).toMatchObject({
        Ds_Merchant_Identifier: token,
        Ds_Merchant_Cof_Txnid: "tx",
        Ds_Merchant_Cof_Type: "R",
        Ds_Merchant_Group: "group",
      });
      expect(parameters).not.toHaveProperty("Ds_Merchant_Pan");
      expect(parameters).not.toHaveProperty("Ds_Merchant_ExpiryDate");
      expect(parameters).not.toHaveProperty("Ds_Merchant_CVV2");
    }),
  );
  expect(
    await api.chargeToken({
      token,
      order,
      amount: input.amount,
      cof: { txnid: "tx", type: "R", group: "group" },
    }),
  ).toMatchObject({ outcome: "authorised" });
  expect(
    await client(fake({ ...responseParameters, Ds_Response: "0190" })).chargeToken({
      token,
      order,
      amount: input.amount,
    }),
  ).toMatchObject({ outcome: "denied", responseCode: "0190" });
});

test("chargeToken rejects 3RI with EMV 3DS 2.1.0 and sends ordinary token payments", async () => {
  const send = vi.fn(fake().send);
  const api = client({ send });
  const payment = {
    order,
    amount: input.amount,
    token: parseCardToken("0123456789ABCDEF0123456789ABCDEF01234567"),
  };
  expect(
    await api.chargeToken({
      ...payment,
      emv3ds: { threeDSInfo: "3RI-Recurring", protocolVersion: "2.1.0" },
    }),
  ).toMatchObject({ outcome: "error", error: { code: "malformed-parameters" } });
  expect(send).not.toHaveBeenCalled();

  expect(
    await api.chargeToken({ ...payment, emv3ds: { threeDSInfo: "AuthenticationData" } }),
  ).toMatchObject({ outcome: "authorised" });
  expect(send).toHaveBeenCalledOnce();
});

test("chargeToken rejects malformed references without sending or echoing them", async () => {
  const send = vi.fn(fake().send);
  const value = "bad-reference";
  const result = await client({ send }).chargeToken({
    token: value as ReturnType<typeof parseCardToken>,
    order,
    amount: input.amount,
  });
  expect(result).toMatchObject({ outcome: "error", error: { code: "malformed-parameters" } });
  if (result.outcome === "error") expect(result.error.message).not.toContain(value);
  expect(send).not.toHaveBeenCalled();
});

test("MIT sends exemption, direct payment, COF and reference fields", async () => {
  const token = parseCardToken("0123456789ABCDEF0123456789ABCDEF01234567");
  const api = client(
    fake(responseParameters, 200, (_request, parameters) => {
      expect(parameters).toMatchObject({
        Ds_Merchant_TransactionType: "0",
        Ds_Merchant_Excep_SCA: "MIT",
        Ds_Merchant_DirectPayment: "true",
        Ds_Merchant_Cof_Ini: "N",
        Ds_Merchant_Cof_Txnid: "tid",
        Ds_Merchant_Cof_Type: "R",
        Ds_Merchant_Group: "group",
        Ds_Merchant_Identifier: token,
      });
      expect(parameters).not.toHaveProperty("Ds_Merchant_EMV3DS");
      expect(parameters).not.toHaveProperty("Ds_Merchant_Pan");
    }),
  );
  expect(
    await api.chargeMit({
      order,
      amount: input.amount,
      token,
      cof: { txnid: "tid", type: "R", group: "group" },
    }),
  ).toMatchObject({ outcome: "authorised" });
});

test("MIT accepts a COF TID without a reference and rejects missing or malformed credentials", async () => {
  const api = client(
    fake(responseParameters, 200, (_request, parameters) => {
      expect(parameters.Ds_Merchant_Cof_Txnid).toBe("tid");
      expect(parameters).not.toHaveProperty("Ds_Merchant_Identifier");
    }),
  );
  expect(await api.chargeMit({ order, amount: input.amount, cof: { txnid: "tid" } })).toMatchObject(
    { outcome: "authorised" },
  );
  const send = vi.fn(fake().send);
  const invalid = client({ send });
  expect(await invalid.chargeMit({ order, amount: input.amount })).toMatchObject({
    outcome: "error",
    error: {
      code: "malformed-parameters",
      message: "MIT requires a card reference or a COF transaction id",
    },
  });
  expect(
    await invalid.chargeMit({
      order,
      amount: input.amount,
      token: "bad-reference" as ReturnType<typeof parseCardToken>,
    }),
  ).toMatchObject({
    outcome: "error",
    error: { code: "malformed-parameters", message: "Invalid card reference" },
  });
  expect(send).not.toHaveBeenCalled();
});

test.each(["3RI-Recurring", "3RI-OTA"] as const)(
  "%s requires EMV 3DS 2.2.0 and prior authentication",
  async (threeDSInfo) => {
    const send = vi.fn(fake().send);
    const api = client({ send });
    for (const emv3ds of [
      {
        threeDSInfo,
        protocolVersion: "2.1.0",
        threeDSRequestorPriorAuthenticationInfo: { threeDSReqPriorRef: "acs-id" },
      },
      { threeDSInfo, protocolVersion: "2.2.0" },
      { threeDSInfo, protocolVersion: "2.2.0", threeDSRequestorPriorAuthenticationInfo: {} },
    ]) {
      expect(await api.processPayment({ order, amount: input.amount, emv3ds })).toMatchObject({
        outcome: "error",
        error: { code: "malformed-parameters" },
      });
    }
    expect(send).not.toHaveBeenCalled();
  },
);

test("3RI carries typed prior authentication and ordinary authentication remains valid", async () => {
  const seen: string[] = [];
  const api = client(
    fake(responseParameters, 200, (_request, parameters) => {
      const emv3ds = parameters.Ds_Merchant_EMV3DS as Record<string, unknown>;
      seen.push(String(emv3ds.threeDSInfo));
      if (emv3ds.threeDSInfo === "3RI-OTA")
        expect(emv3ds).toMatchObject({
          protocolVersion: "2.2.0",
          threeDSRequestorPriorAuthenticationInfo: { threeDSReqPriorRef: "acs-id" },
        });
    }),
  );
  expect(
    await api.processPayment({
      order,
      amount: input.amount,
      emv3ds: {
        threeDSInfo: "3RI-OTA",
        protocolVersion: "2.2.0",
        threeDSRequestorAuthenticationInd: "02",
        threeDSRequestorPriorAuthenticationInfo: { threeDSReqPriorRef: "acs-id" },
      },
    }),
  ).toMatchObject({ outcome: "authorised" });
  expect(
    await api.processPayment({
      order,
      amount: input.amount,
      emv3ds: {
        threeDSInfo: "3RI-Recurring",
        protocolVersion: "2.2.0",
        threeDSRequestorPriorAuthenticationInfo: { threeDSReqPriorAuthMethod: "02" },
      },
    }),
  ).toMatchObject({ outcome: "authorised" });
  expect(
    await api.processPayment({ order, amount: input.amount, emv3ds: { threeDSInfo: "CardData" } }),
  ).toMatchObject({ outcome: "authorised" });
  expect(
    await api.processPayment({
      order,
      amount: input.amount,
      emv3ds: { threeDSInfo: "AuthenticationData" },
    }),
  ).toMatchObject({ outcome: "authorised" });
  expect(seen).toEqual(["3RI-OTA", "3RI-Recurring", "CardData", "AuthenticationData"]);
});

test("payment and preauthorisation reject the OTA initial authentication flag before transport", async () => {
  const send = vi.fn(fake().send);
  const api = client({ send });
  for (const submit of [api.processPayment, api.preauthorize]) {
    expect(await submit({ ...input, ota: true })).toMatchObject({
      outcome: "error",
      error: {
        code: "malformed-parameters",
        message:
          "OTA applies only to the initial type 7 authentication signed with createPaymentRequest",
      },
    });
  }
  expect(send).not.toHaveBeenCalled();
});

test("OTA initial authentication signs type 7 and the OTA flag", async () => {
  const api = client(fake());
  const request = await api.createPaymentRequest(
    { order, amount: input.amount, ota: true },
    { transactionType: "7" },
  );
  const decoded = decodeMerchantParameters(request.body.Ds_MerchantParameters);
  if (!decoded.ok) throw decoded.error;
  expect(decoded.value).toMatchObject({ Ds_Merchant_TransactionType: "7", Ds_Merchant_OTA: "S" });
  const normal = await api.createPaymentRequest({ order, amount: input.amount });
  const normalDecoded = decodeMerchantParameters(normal.body.Ds_MerchantParameters);
  if (!normalDecoded.ok) throw normalDecoded.error;
  expect(normalDecoded.value.Ds_Merchant_TransactionType).toBe("0");
  expect(normalDecoded.value).not.toHaveProperty("Ds_Merchant_OTA");
});

test("SIS, HTTP and network failures return typed errors", async () => {
  const sis = client({
    send: async () => ({ status: 200, headers: {}, body: '{"errorCode":"SIS0042"}' }),
  });
  expect(await sis.processPayment(input)).toMatchObject({
    outcome: "error",
    error: { code: "sis-error", sisCode: "SIS0042" },
  });
  const http = client(fake(responseParameters, 500));
  expect(await http.processPayment(input)).toMatchObject({
    outcome: "error",
    error: { code: "http-status", status: 500 },
  });
  const offline = client({
    send: async () => {
      throw new Error("offline");
    },
  });
  expect(await offline.processPayment(input)).toMatchObject({
    outcome: "error",
    error: { code: "transport" },
  });
  const timeout = client({
    send: async () => {
      throw Object.assign(new Error("timeout"), { code: "timeout" });
    },
  });
  expect(await timeout.processPayment(input)).toMatchObject({
    outcome: "error",
    error: { code: "transport" },
  });
});

test("tampering, missing fields, malformed base64 and non-object JSON fail safely", async () => {
  const valid = encodeMerchantParameters(responseParameters);
  const signature = await createSigner("HMAC_SHA512_V2", merchantKey).sign(valid, order);
  const envelopes = [
    {
      Ds_SignatureVersion: "HMAC_SHA512_V2",
      Ds_MerchantParameters: encodeMerchantParameters({ ...responseParameters, Ds_Amount: "200" }),
      Ds_Signature: signature,
    },
    { Ds_SignatureVersion: "HMAC_SHA512_V2", Ds_MerchantParameters: valid },
    {
      Ds_SignatureVersion: "HMAC_SHA512_V2",
      Ds_MerchantParameters: "%%%",
      Ds_Signature: signature,
    },
    42,
  ];
  for (const [index, envelope] of envelopes.entries()) {
    const api = client({
      send: async () => ({ status: 200, headers: {}, body: JSON.stringify(envelope) }),
    });
    expect(await api.processPayment(input)).toMatchObject({
      outcome: "error",
      error: { code: index === 0 ? "invalid-signature" : "invalid-response" },
    });
  }
  expect(base64ToBytes(valid).length).toBeGreaterThan(0);
});

test("authorised response code truth table", () => {
  expect(isAuthorisedResponse("0000", "0")).toBe(true);
  expect(isAuthorisedResponse("0099", "1")).toBe(true);
  expect(isAuthorisedResponse("0100", "0")).toBe(false);
  expect(isAuthorisedResponse("900", "3")).toBe(true);
  expect(isAuthorisedResponse("900", "2")).toBe(true);
  expect(isAuthorisedResponse("0900", "2")).toBe(true);
  expect(isAuthorisedResponse("0900", "3")).toBe(true);
  expect(isAuthorisedResponse("0000", "3")).toBe(false);
  expect(isAuthorisedResponse("400", "9")).toBe(true);
  expect(isAuthorisedResponse("0400", "9")).toBe(true);
  expect(isAuthorisedResponse("900", "9")).toBe(false);
  expect(isAuthorisedResponse("0000", "9")).toBe(false);
  expect(isAuthorisedResponse("900", "8")).toBe(true);
  expect(isAuthorisedResponse("0900", "8")).toBe(true);
  expect(isAuthorisedResponse("0000", "8")).toBe(false);
  expect(isAuthorisedResponse("400", "45")).toBe(true);
  expect(isAuthorisedResponse("0400", "45")).toBe(true);
  expect(isAuthorisedResponse("900", "45")).toBe(true);
  expect(isAuthorisedResponse("0900", "45")).toBe(true);
  expect(isAuthorisedResponse("0000", "45")).toBe(false);
  expect(isAuthorisedResponse("400", "47")).toBe(true);
  expect(isAuthorisedResponse("0400", "47")).toBe(true);
  expect(isAuthorisedResponse("900", "47")).toBe(false);
  expect(isAuthorisedResponse("0000", "47")).toBe(false);
  expect(isAuthorisedResponse("900", "48")).toBe(true);
  expect(isAuthorisedResponse("0900", "48")).toBe(true);
  expect(isAuthorisedResponse("0400", "46")).toBe(true);
  expect(isAuthorisedResponse("400", "46")).toBe(true);
  expect(isAuthorisedResponse("0000", "44")).toBe(true);
  expect(isAuthorisedResponse("0099", "44")).toBe(false);
});

test("MOTO preauthorisation signs type 1, lowercase flag and card data", async () => {
  const api = client(
    fake({ ...responseParameters, Ds_TransactionType: "1" }, 200, (_request, parameters) => {
      expect(parameters).toMatchObject({
        Ds_Merchant_TransactionType: "1",
        Ds_Merchant_DirectPayment: "moto",
        Ds_Merchant_Pan: input.card.pan,
        Ds_Merchant_ExpiryDate: input.card.expiryDate,
        Ds_Merchant_CVV2: input.card.cvv2,
      });
    }),
  );
  expect(await api.preauthorizeMoto(input)).toMatchObject({ outcome: "authorised" });
});

test("MOTO preauthorisation validates card and EMV3DS before transport", async () => {
  const send = vi.fn(fake().send);
  const api = client({ send });
  for (const candidate of [
    { order, amount: input.amount },
    { ...input, emv3ds: { threeDSInfo: "CardData" as const } },
  ]) {
    expect(await api.preauthorizeMoto(candidate)).toMatchObject({
      outcome: "error",
      error: { code: "malformed-parameters" },
    });
  }
  expect(send).not.toHaveBeenCalled();
});

test("partial confirmation signs type 48 and accepts the full authorised amount", async () => {
  const api = client(
    fake(
      { ...responseParameters, Ds_Response: "900", Ds_TransactionType: "48", rts: "rts-1" },
      200,
      (_request, parameters) => {
        expect(parameters).toMatchObject({
          Ds_Merchant_TransactionType: "48",
          Ds_Merchant_Amount: "100",
          Ds_Merchant_AuthorisationCode: "auth",
          Ds_Merchant_TransactionDate: "20261203",
          Ds_Merchant_MerchantData: "opaque",
        });
      },
    ),
  );
  expect(
    await api.confirmPartial({
      order,
      amount: input.amount,
      authorisedAmount: input.amount,
      authorisationCode: "auth",
      transactionDate: "20261203",
      merchantData: "opaque",
    }),
  ).toMatchObject({
    outcome: "authorised",
    parameters: { rts: "rts-1" },
  });
});

test("partial confirmation rejects an amount above the authorised amount before transport", async () => {
  const send = vi.fn(fake().send);
  const result = await client({ send }).confirmPartial({
    order,
    amount: toAmountInCents(101),
    authorisedAmount: input.amount,
  });
  expect(result).toMatchObject({
    outcome: "error",
    error: {
      code: "malformed-parameters",
      message: "Partial confirmation cannot exceed the authorised amount",
    },
  });
  expect(send).not.toHaveBeenCalled();
});

test("refund cancellation signs type 46 and classifies cancellation codes", async () => {
  for (const [code, outcome] of [
    ["0400", "authorised"],
    ["0190", "denied"],
  ] as const) {
    const api = client(
      fake(
        { ...responseParameters, Ds_Response: code, Ds_TransactionType: "46" },
        200,
        (_request, parameters) => {
          expect(parameters.Ds_Merchant_TransactionType).toBe("46");
        },
      ),
    );
    expect(await api.cancelRefund({ order, amount: input.amount })).toMatchObject({ outcome });
  }
});

test("payment cancellation signs and classifies the Redsys card example", async () => {
  // Redsys operative page, fetched 2026-12-17: https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/devolver-o-anular-un-pago/
  const saleOrder = parseOrderId("7230");
  const api = createRedsysClient({
    merchantKey,
    merchantCode: "999008881",
    terminal: "249",
    environment: "test",
    transport: fake(
      {
        Ds_Order: saleOrder,
        Ds_Response: "0400",
        Ds_Amount: "2000",
        Ds_Currency: "978",
        Ds_MerchantCode: "999008881",
        Ds_Terminal: "249",
        Ds_TransactionType: "45",
        Ds_AuthorisationCode: "103858",
        Ds_ProcessedPayMethod: "78",
      },
      200,
      (_request, parameters) => {
        expect(parameters).toMatchObject({
          Ds_Merchant_TransactionType: "45",
          Ds_Merchant_Order: saleOrder,
          Ds_Merchant_Amount: "2000",
          Ds_Merchant_Currency: "978",
        });
      },
    ),
  });
  expect(
    await api.cancelPayment({ order: saleOrder, amount: toAmountInCents(2000), currency: "978" }),
  ).toMatchObject({ outcome: "authorised" });
});

test("Bizum-processed payment cancellation accepts refund code and denies other codes", async () => {
  // Bizum guide RS.TE.CEL.MAN.0033 v2.6 §6.2, p.21.
  for (const [code, outcome] of [
    ["0900", "authorised"],
    ["0190", "denied"],
  ] as const) {
    const api = client(
      fake({ ...responseParameters, Ds_Response: code, Ds_TransactionType: "45" }),
    );
    expect(await api.cancelPayment({ order, amount: input.amount })).toMatchObject({ outcome });
  }
});

test("authentication-confirmation cancellation signs type 47 and classifies responses", async () => {
  // The operative page has no type-47 example; amount and currency follow the live parameter table.
  for (const [code, outcome] of [
    ["0400", "authorised"],
    ["400", "authorised"],
    ["0190", "denied"],
  ] as const) {
    const api = client(
      fake(
        { ...responseParameters, Ds_Response: code, Ds_TransactionType: "47" },
        200,
        (_request, parameters) => {
          expect(parameters).toMatchObject({
            Ds_Merchant_TransactionType: "47",
            Ds_Merchant_Order: order,
            Ds_Merchant_Amount: "100",
            Ds_Merchant_Currency: "978",
          });
        },
      ),
    );
    expect(
      await api.cancelAuthenticationConfirmation({ order, amount: input.amount }),
    ).toMatchObject({ outcome });
  }
});

test("authentication confirmation signs type 8 and classifies responses", async () => {
  for (const [code, outcome] of [
    ["0900", "authorised"],
    ["900", "authorised"],
    ["0190", "denied"],
  ] as const) {
    const api = client(
      fake(
        { ...responseParameters, Ds_Response: code, Ds_TransactionType: "8" },
        200,
        (_request, parameters) => {
          expect(parameters).toMatchObject({
            Ds_Merchant_TransactionType: "8",
            Ds_Merchant_Order: order,
            Ds_Merchant_Amount: "100",
            Ds_Merchant_Currency: "978",
          });
        },
      ),
    );
    expect(await api.confirmAuthentication({ order, amount: input.amount })).toMatchObject({
      outcome,
    });
  }
});

test("RTS appears only on a refund when supplied", async () => {
  const seen: Record<string, unknown>[] = [];
  const api = client(
    fake(responseParameters, 200, (_request, parameters) => seen.push(parameters)),
  );
  await api.refund({ order, amount: input.amount, rts: "rts-1" });
  await api.refund({ order, amount: input.amount });
  await api.confirm({ order, amount: input.amount, rts: "rts-1" });
  await api.cancel({ order, amount: input.amount, rts: "rts-1" });
  await api.cancelRefund({ order, amount: input.amount, rts: "rts-1" });
  await api.cancelPayment({ order, amount: input.amount, rts: "rts-1" });
  await api.cancelAuthenticationConfirmation({ order, amount: input.amount, rts: "rts-1" });
  await api.confirmAuthentication({ order, amount: input.amount, rts: "rts-1" });
  expect(seen[0]?.Ds_Merchant_Rts).toBe("rts-1");
  for (const parameters of seen.slice(1)) expect(parameters).not.toHaveProperty("Ds_Merchant_Rts");
});

test("reference deactivation signs amount-free type 44 and classifies signed responses", async () => {
  const token = parseCardToken("0123456789ABCDEF");
  for (const [code, outcome] of [
    ["0000", "deactivated"],
    ["0190", "denied"],
  ] as const) {
    const api = client(
      fake(
        {
          Ds_Order: order,
          Ds_Response: code,
          Ds_MerchantCode: "999008881",
          Ds_TransactionType: "44",
        },
        200,
        (_request, parameters) => {
          expect(parameters).toMatchObject({
            Ds_Merchant_TransactionType: "44",
            Ds_Merchant_Identifier: token,
          });
          expect(parameters).not.toHaveProperty("Ds_Merchant_Amount");
          expect(parameters).not.toHaveProperty("Ds_Merchant_Currency");
        },
      ),
    );
    expect(await api.deactivateReference({ order, token })).toMatchObject({ outcome });
  }
});

test("reference deactivation rejects malformed references without echoing or sending them", async () => {
  const send = vi.fn(fake().send);
  const value = "bad-reference";
  const result = await client({ send }).deactivateReference({
    order,
    token: value as ReturnType<typeof parseCardToken>,
  });
  expect(result).toMatchObject({ outcome: "error", error: { code: "malformed-parameters" } });
  if (result.outcome === "error") expect(result.error.message).not.toContain(value);
  expect(send).not.toHaveBeenCalled();
});

test("PayPal shipping request and response fields pass through the signed flow", async () => {
  const fields = {
    PayPal_PayerId: "payer",
    PayPal_PayerMail: "payer@example.test",
    PayPal_Token: "paypal-token",
    PayPal_TransactionId: "transaction",
    PayPal_CountryCode: "ES",
    PayPal_PaymentStatus: "Completed",
    AddressStatus: "Confirmed",
    ShipToName: "Recipient",
    ShipToSecondaryName: "Second",
    ShipToStreet: "Street",
    ShipToStreet2: "Street 2",
    ShipToSecondAddr1: "Address 1",
    ShipToSecondAddr2: "Address 2",
    ShipToCity: "City",
    ShipToSecondaryCit: "Other city",
    ShipToState: "State",
    ShipToSecondaryState: "Other state",
    ShipToZip: "12345",
    ShipToSecondaryZip: "54321",
    ShipToCountryCode: "ES",
    ShipToSecondaryCountryCode: "PT",
    ShipToPhoneNum: "123",
    ShipToSecondaryPhoneNum: "456",
  };
  const seen: Record<string, unknown>[] = [];
  const api = client(
    fake({ ...responseParameters, ...fields }, 200, (_request, parameters) =>
      seen.push(parameters),
    ),
  );
  expect(
    await api.processPayment({
      order,
      amount: input.amount,
      payMethods: "p",
      shippingAddressPyp: true,
    }),
  ).toMatchObject({ outcome: "authorised", parameters: fields });
  await api.processPayment({ order, amount: input.amount, payMethods: "p" });
  await api.processPayment({
    order,
    amount: input.amount,
    payMethods: "p",
    shippingAddressPyp: false,
  });
  expect(seen[0]).toMatchObject({
    Ds_Merchant_PayMethods: "p",
    Ds_Merchant_ShippingAddressPyp: "S",
  });
  expect(seen[1]).not.toHaveProperty("Ds_Merchant_ShippingAddressPyp");
  expect(seen[2]).not.toHaveProperty("Ds_Merchant_ShippingAddressPyp");
});

test("reference deactivation rejects a response with an invalid signature", async () => {
  const valid = fake({
    Ds_Order: order,
    Ds_Response: "0000",
    Ds_MerchantCode: "999008881",
    Ds_TransactionType: "44",
  });
  const api = client({
    async send(request) {
      const response = await valid.send(request);
      const envelope = JSON.parse(response.body) as Record<string, string>;
      return { ...response, body: JSON.stringify({ ...envelope, Ds_Signature: "invalid" }) };
    },
  });
  expect(
    await api.deactivateReference({ order, token: parseCardToken("0123456789ABCDEF") }),
  ).toMatchObject({
    outcome: "error",
    error: { code: "invalid-signature" },
  });
});

test("frozen client input and options work for request creation and payment processing", async () => {
  const frozenCard = Object.freeze({ ...input.card });
  const frozenInput = Object.freeze({ ...input, card: frozenCard });
  const frozenOptions = Object.freeze({
    merchantKey,
    merchantCode: "999008881",
    terminal: "001",
    environment: "test" as const,
    transport: fake(responseParameters, 200, (_request, parameters) => {
      expect(parameters).not.toHaveProperty("Ds_Merchant_MerchantURL");
    }),
  });
  const api = createRedsysClient(frozenOptions);
  const request = await api.createPaymentRequest(frozenInput);
  const decoded = decodeMerchantParameters(request.body.Ds_MerchantParameters);
  if (!decoded.ok) throw decoded.error;
  expect(decoded.value).not.toHaveProperty("Ds_Merchant_MerchantURL");
  expect((await api.processPayment(frozenInput)).outcome).toBe("authorised");
});

test("card check treats only Y as the PSD2 affirmative value", async () => {
  const api = client(
    fake({
      Ds_Order: order,
      Ds_Card_PSD2: "1",
      Ds_EMV3DS: { protocolVersion: "2.2.0", threeDSServerTransID: "server-id" },
    }),
  );
  expect(await api.checkCard(input)).toMatchObject({ outcome: "ok", psd2: false });
});
