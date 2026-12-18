import { createRedsysClient, parseOrderId, toAmountInCents } from "../dist/esm/index.js";
import { assert, clientOptions, endpoints, fakeTransport } from "./lib/fixture.mjs";

try {
  const issuedToken = "0123456789ABCDEF";
  const transactionId = "fixturetid1";
  const amount = toAmountInCents(100);
  const tokenizeClient = createRedsysClient(
    clientOptions(
      fakeTransport(
        (request, fields) => {
          assert(request.url === endpoints.process, "Wrong tokenisation endpoint");
          assert(fields.Ds_Merchant_Identifier === "REQUIRED", "Missing reference request");
          assert(
            fields.Ds_Merchant_Cof_Ini === "S" && fields.Ds_Merchant_Cof_Type === "R",
            "Wrong initial COF fields",
          );
        },
        {
          Ds_Merchant_Identifier: issuedToken,
          Ds_Merchant_Cof_Txnid: transactionId,
          Ds_ExpiryDate: "2812",
        },
      ),
    ),
  );
  const initial = await tokenizeClient.tokenize({
    order: parseOrderId("1234567907"),
    amount,
    card: { pan: "4548814479727229", expiryDate: "2812", cvv2: "123" },
    cofType: "R",
    emv3ds: { threeDSInfo: "CardData" },
  });
  assert(initial.outcome === "tokenized", `Unexpected tokenisation outcome: ${initial.outcome}`);
  if (initial.outcome !== "tokenized") throw new Error("Missing tokenised result");
  assert(
    initial.token === issuedToken && initial.transactionId === transactionId,
    "Wrong issued reference",
  );
  const token = initial.token;
  const txnid = initial.transactionId;
  const chargeClient = createRedsysClient(
    clientOptions(
      fakeTransport((request, fields) => {
        assert(request.url === endpoints.process, "Wrong reference payment endpoint");
        assert(
          fields.Ds_Merchant_Identifier === token && fields.Ds_Merchant_Cof_Txnid === txnid,
          "Missing reference or transaction id",
        );
      }),
    ),
  );
  const charged = await chargeClient.chargeToken({
    order: parseOrderId("1234567908"),
    amount,
    token,
    cof: { txnid, type: "R" },
  });
  assert(
    charged.outcome === "authorised",
    `Unexpected reference charge outcome: ${charged.outcome}`,
  );
  const mitClient = createRedsysClient(
    clientOptions(
      fakeTransport((request, fields) => {
        assert(request.url === endpoints.process, "Wrong MIT endpoint");
        assert(
          fields.Ds_Merchant_Identifier === token && fields.Ds_Merchant_Cof_Txnid === txnid,
          "Missing MIT reference or transaction id",
        );
        assert(
          fields.Ds_Merchant_Excep_SCA === "MIT" &&
            fields.Ds_Merchant_DirectPayment === "true" &&
            fields.Ds_Merchant_Cof_Ini === "N",
          "Wrong MIT fields",
        );
      }),
    ),
  );
  const mit = await mitClient.chargeMit({
    order: parseOrderId("1234567909"),
    amount,
    token,
    cof: { txnid, type: "R" },
  });
  assert(mit.outcome === "authorised", `Unexpected MIT outcome: ${mit.outcome}`);
  console.log(
    `tokenisation: initial=${initial.outcome}, reference=${charged.outcome}, mit=${mit.outcome}`,
  );
} catch (error) {
  console.error("tokenisation: failed", error);
  process.exitCode = 1;
}
