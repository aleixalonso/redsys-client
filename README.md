# redsys-client

[![Build Status](https://github.com/aleixalonso/redsys-client/actions/workflows/test-code.yml/badge.svg?branch=main)](https://github.com/aleixalonso/redsys-client/actions/workflows/test-code.yml)
[![npm version](https://img.shields.io/npm/v/redsys-client)](https://www.npmjs.com/package/redsys-client)
[![Coverage](https://raw.githubusercontent.com/aleixalonso/redsys-client/main/coverage-badge.svg)](https://github.com/aleixalonso/redsys-client/actions/workflows/test-code.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)

## What it does

A typed client for the Redsys payment gateway (TPV virtual), with no runtime dependencies. It builds, signs and verifies Redsys messages and parses the notifications Redsys sends back for the flows listed in [current flow coverage](docs/status.md):

- **Integrations**: redirection, REST, inSite, MOTO.
- **Operations**: authorisation, preauthorisation, confirmation, partial confirmation, authentication confirmation, refund, cancellation, refund cancellation, payment cancellation, authentication-confirmation cancellation, card validation, Bizum, Apple Pay and Google Pay wallets, DCC, CIT and MIT tokenisation, 3RI and OTA.
- **Authentication**: EMV3DS v2 frictionless and challenge, SCA exemptions.
- **Notifications**: REST JSON, redirection POST and the SIS SOAP notification, with response construction.

`HMAC_SHA512_V2` is the default; choose `HMAC_SHA256_V1` explicitly when needed. It uses WebCrypto and `fetch`, so it runs on browsers, edge runtimes and Node 22+.

That coverage also records remaining limits and merchant enablement requirements.

## Install

```sh
npm install redsys-client
```

## Quick start: a REST payment

An EEA-issued card will normally require EMV3DS, so production payments follow the walkthrough below; this quick start shows the redirect-free REST call path.

Run this on the server. Keep the merchant key and card data out of logs. This example uses public sandbox credentials and a sandbox card. `AmountInCents` is in minor units; `OrderId` must start with four digits and contain 4–12 characters. [Redsys parameters](https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/)

```ts
import { createRedsysClient, parseMerchantKey, parseOrderId, toAmountInCents } from "redsys-client";

const client = createRedsysClient({
  merchantKey: parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7"),
  merchantCode: "999008881",
  terminal: "001",
  environment: "test",
});
const result = await client.processPayment({
  order: parseOrderId("1234567890"),
  amount: toAmountInCents(100),
  card: { pan: "4548814479727229", expiryDate: "2812", cvv2: "123" },
});
switch (result.outcome) {
  case "authorised":
    // Fulfil only after checking the order and amount against your own records.
    break;
  case "denied":
    console.info(result.responseCode);
    break;
  case "challengeRequired":
    // Continue with the ACS challenge in the walkthrough below.
    break;
  case "error":
    console.error(result.error.code);
    break;
}
```

The REST payment request is sent to `trataPeticionREST`; the result is classified after its signature is checked. Manual §3, pp.11–16; §6.5.3, pp.25–27.

## The full 3DS v2 flow

This is a flow across server requests, browser pages, and notification handlers, not a single copy-paste script. Keep the merchant key, card data, and `processPayment` calls on the server. The browser submits the 3DSMethod and challenge forms to the issuer. Store the order and 3DS transaction identifiers so the callbacks can resume the same payment. Manual §6.5.1–6.5.5, pp.23–29.

1. **Check the card on the server.** Call `client.checkCard({ order, amount, card })`. For `outcome: "ok"`, retain `protocolVersion`, `threeDSServerTransID`, optional `threeDSMethodURL`, and `psd2`. An `error` result has a typed `error`. This sends `CardData` to `iniciaPeticionREST`. Manual §6.5.1, pp.23–24.

   ```ts
   const checked = await client.checkCard({ order, amount, card });
   if (checked.outcome === "error") throw checked.error;
   const { protocolVersion, threeDSServerTransID, threeDSMethodURL, psd2 } = checked;
   ```

2. **Run 3DSMethod in the browser when a URL is returned.** The server prepares `createThreeDSMethodForm({ threeDSMethodURL, threeDSServerTransID, threeDSMethodNotificationURL })`; render its `action`, `method`, `enctype`, and `fields` as a form targeting a hidden iframe. The issuer POSTs `threeDSMethodData` to your `threeDSMethodNotificationURL`. Wait at most 10 seconds, then call `parseThreeDSMethodNotification(body)` in that server handler. Use its `threeDSMethodCompletion` as `threeDSCompInd` (`"Y"`, `"N"`, or `"U"`). When `threeDSMethodURL` is absent, send `threeDSCompInd = "N"`; use `"N"` on timeout and `"U"` only when the completion value is genuinely unknown from a malformed or incomplete notification. Reject a parser failure. Manual §6.5.2, p.24.

   ```ts
   const methodForm = threeDSMethodURL
     ? createThreeDSMethodForm({ threeDSMethodURL, threeDSServerTransID, threeDSMethodNotificationURL })
     : undefined;
   let threeDSCompInd: "Y" | "N" | "U" = "N"; // Also use "N" after a 10-second timeout.
   // In the callback handler, when a method URL was returned:
   const methodNotice = parseThreeDSMethodNotification(body);
   if (!methodNotice.ok) throw methodNotice.error;
   threeDSCompInd = methodNotice.value.threeDSMethodCompletion === "unknown"
     ? "U"
     : methodNotice.value.threeDSMethodCompletion;
   ```

3. **Request authentication on the server.** Send the browser facts to your server and call `client.processPayment` with the same `order`, `amount`, and `card`. REST needs all the browser fields below in `emv3ds`; set `threeDSInfo: "AuthenticationData"`, the identifiers from step 1, the completion indicator from step 2, and a public HTTPS `notificationURL` for the ACS result. Manual §6.5.3, pp.25–27.

   | `emv3ds` field             | Source                                                                      |
   | -------------------------- | --------------------------------------------------------------------------- |
   | `browserAcceptHeader`      | The merchant server's incoming HTTP `Accept` header for the browser request |
   | `browserUserAgent`         | `navigator.userAgent`                                                       |
   | `browserJavaEnabled`       | `navigator.javaEnabled?.() ?? false`                                        |
   | `browserJavascriptEnabled` | `true` when this browser script runs                                        |
   | `browserLanguage`          | `navigator.language`                                                        |
   | `browserColorDepth`        | `String(screen.colorDepth)`                                                 |
   | `browserScreenHeight`      | `String(screen.height)`                                                     |
   | `browserScreenWidth`       | `String(screen.width)`                                                      |
   | `browserTZ`                | `String(new Date().getTimezoneOffset())`                                    |

   ```ts
   const first = await client.processPayment({
     order, amount, card,
     emv3ds: {
       threeDSInfo: "AuthenticationData", protocolVersion, threeDSServerTransID,
       threeDSCompInd, notificationURL,
       browserAcceptHeader, browserUserAgent, browserJavaEnabled,
       browserJavascriptEnabled, browserLanguage, browserColorDepth,
       browserScreenHeight, browserScreenWidth, browserTZ,
     },
   });
   ```

4. **Present a challenge if required.** For `first.outcome === "challengeRequired"`, render `createChallengeForm(first.challenge)` in the browser. Its `creq` field is POSTed to `challenge.acsURL`. The ACS POSTs `cres` to the `notificationURL` from step 3. An `authorised` or `denied` result ends the flow; an `error` result needs error handling. Manual §6.5.4, p.27.

   ```ts
   if (first.outcome === "challengeRequired") {
     const challengeForm = createChallengeForm(first.challenge);
     // Render challengeForm as a browser POST form for the ACS.
   }
   ```

5. **Finish on the server.** In the ACS callback handler, call `parseChallengeNotification(body)` and preserve its verbatim `cres`. Then call `client.processPayment` again with `threeDSInfo: "ChallengeResponse"`, the retained identifiers, and `cres`. Resend the card data on this request. Handle all four `PaymentResult` outcomes as in the quick start. Manual §6.5.5, pp.28–29.

   ```ts
   const notice = parseChallengeNotification(body);
   if (!notice.ok) throw notice.error;
   const final = await client.processPayment({
     order, amount, card,
     emv3ds: { threeDSInfo: "ChallengeResponse", protocolVersion, threeDSServerTransID, cres: notice.value.cres },
   });
   ```

## inSite payments

In the browser, load Redsys `redsysV3.js` and show its Redsys-hosted card iframes. Configure the allowed inSite domains in the merchant portal, then use `storeIdOper` to receive the operation id after the cardholder enters their card. Keep the same order used to generate that id. The id is valid for 30 minutes. The library never sees the card number, expiry or CVV. [Manual Integración inSite §8, pp.21–22](https://pagosonline.redsys.es/download/1751); [inSite developer guide](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-insite/).

On the server, create the signed REST request with the operation id and send it to the returned URL. `createInSiteRequest` prepares the request; it does not send it. The merchant parameters use `Ds_Merchant_IdOper` in place of card data.

```ts
import {
  createInSiteRequest,
  parseMerchantKey,
  parseOrderId,
  toAmountInCents,
} from "redsys-client";

const request = await createInSiteRequest(
  {
    order: parseOrderId("1234567890"), // The order used to generate idOper.
    amount: toAmountInCents(100),
    idOper, // Received from storeIdOper and sent to your server.
  },
  {
    merchantKey: parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7"),
    merchantCode: "999008881",
    terminal: "001",
    environment: "test",
  },
);
const response = await fetch(request.url, {
  method: request.method,
  headers: request.headers,
  body: JSON.stringify(request.body),
});
```

For the inSite EMV3DS card-data step in [§10.1.1, p.24](https://pagosonline.redsys.es/download/1751), pass `emv3ds: { threeDSInfo: "CardData" }` in the input and set `endpoint: REDSYS_REST_ENDPOINTS[environment].initiate` in the options. Later authentication and challenge requests also carry the operation id instead of card fields.

## MOTO payments

Mail order and telephone order (MOTO) payments serve call centres and mail-order merchants where the cardholder is not present; the merchant transcribes the card data and must handle it inside its PCI DSS scope. Ask your acquiring entity to enable manual operations (Operación Manual) on the TPV and configure the merchant portal to allow card data capture.

MOTO payments are unauthenticated and Redsys returns `Ds_SecurePayment` as `"0"`. On the server, use the configured REST client to authorise a payment:

```ts
const result = await client.processMotoPayment({
  order,
  amount,
  card: { pan, expiryDate, cvv2 },
});
```

The client refuses a MOTO call without card data and one that carries `emv3ds`, returning a `malformed-parameters` error before any request is sent.

For a MOTO preauthorisation, call `client.preauthorizeMoto({ order, amount, card })`. After approval, call the ordinary `client.confirm({ order, amount })` for transaction type `"2"`. Confirmation carries no MOTO flag because the parameter table does not allow `Ds_Merchant_DirectPayment` on type 2. Both MOTO methods emit lowercase `"moto"` as the parameter table specifies; the guide's preauthorisation sample inconsistently prints uppercase `"MOTO"`. [Redsys MOTO guide](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-moto/) · [Redsys input and output parameters](https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/)

## Bizum payments

`processBizum` starts a REST Request to Pay (RTP). Ask the acquiring entity to enable Bizum on the terminal; the cardholder's bank must also support RTP. If the bank has no RTP support, Bizum is available only through redirection. Supply a mobile number with country prefix and a merchant notification URL unless the URL is configured on the terminal.

Check availability before initiating RTP:

```ts
const availability = await client.checkRtpUser({ order, mobileNumber: "+34700000000" });
if (availability.outcome === "rtpAvailable") {
  // Start RTP with processBizum.
} else if (availability.outcome === "bizumWithoutRtp") {
  // Offer Bizum through redirection.
} else if (availability.outcome === "noBizum") {
  // Offer another payment method.
}
```

The guide §4.1.1 does not list amount or currency for `checkRtpUsuario`, while the live Bizum page example sends both. `checkRtpUser` accepts them optionally and passes them through when supplied.

```ts
const result = await client.processBizum({
  order,
  amount,
  mobileNumber: "+34700000000",
  merchantUrl: "https://merchant.example/notifications",
});
if (result.outcome === "pending") {
  // Wait for the signed payment notification before fulfilling the order.
}
```

`pending` means Redsys accepted the RTP request, not that the cardholder paid. The final result arrives later by notification. Backup is mandatory for REST Bizum integrations. When `processBizum` returns `outcome: "denied"` with `responseCode: "BIZ00233"`, build a TPV-managed backup redirect using the original request parameters and the RTP response:

```ts
import { createRtpBackupRequest } from "redsys-client";

if (result.outcome === "denied" && result.responseCode === "BIZ00233") {
  const redirect = await createRtpBackupRequest(
    { original: originalParameters, rtpResponse: result.parameters },
    { merchantKey, environment: "test" },
  );
  // POST redirect.fields as a form to redirect.url.
}
```

The response must include `Ds_Bizum_IdOper`; the helper accepts only BIZ00233. Use the `Ds_RtpBackupHtml` or `Ds_RtpBackupTemplate` fields in `parameters` for the other guide backup paths (Bizum guide §9, pp.32–39). The guide's test phone is `+34700000000`; use its amount table on p.18 to exercise the test outcomes. See [Operativa Bizum](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/) and the [Redsys Bizum integration guide, v2.6, §§4.1, 4.2 and 9](https://pagosonline.redsys.es/download/2053/).

## Apple Pay and Google Pay

Enrol the wallet before sending tokens. For Apple Pay, load the merchant ID and PKCS8 private key in the TPV administration portal; the guide says this flow can run only in production (§3.3, p.23). For Google Pay, use `gateway: "redsys"` and the FUC as `gatewayMerchantId` in the Google Pay tokenization specification, and obtain Google production access.

```ts
const result = await client.processPayment({
  order,
  amount,
  xpay: { origin: "Apple", type: "WEB", data: applePaymentDataHex },
});
```

For Apple Pay, `data` is the hexadecimal encoding of the `paymentData` object; for Google Pay, it is Base64 encoding of `paymentMethodData` with `origin: "Android"`. The client passes `data` through verbatim. `xpay` also works with `preauthorize` and `createPaymentRequest`.

The parameter workbook, “Parámetros de Entrada” rows 31–33, says `DS_XPAYORIGEN` contains the wallet and `DS_XPAYTYPE` contains `WEB`/`InApp`. The [Apple Pay guide §3.2.4](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-otros-metodos-de-pago/otros-metodos-de-pago-apple-pay/) and [Google Pay guide](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-otros-metodos-de-pago/otros-metodos-de-pago-google-pay/) agree on the reverse mapping. This client follows the guides: `origin` sends `DS_XPAYTYPE` (`Apple` or `Google`, normalising `Android` to `Google`), while `type` sends `DS_XPAYORIGEN` (`WEB` or `InApp`). The `xpay` or `google` value in `Ds_Merchant_PayMethods` only forces the hosted redirection screen; it is not part of this client's `PayMethod` type.

## PayPal

Ask the acquiring entity to enable PayPal on the terminal. The cardholder selects PayPal on Redsys' hosted screen. Use `payMethods: "p"`; the PayPal guide and older workbook show lowercase `p`, while the current live workbook prints uppercase `P`. The client follows the guide. Set `shippingAddressPyp: true` to request shipping fields (`Ds_Merchant_ShippingAddressPyp: "S"`); false or absent omits the field.

```ts
const result = await client.processPayment({
  order,
  amount,
  payMethods: "p",
  shippingAddressPyp: true,
});
if (result.outcome === "authorised") {
  const {
    PayPal_PayerId,
    PayPal_PayerMail,
    PayPal_Token,
    PayPal_TransactionId,
    PayPal_CountryCode,
    PayPal_PaymentStatus,
    ShipToName,
  } = result.parameters;
}
```

The six `PayPal_*` fields above are optional signed response fields. Redsys lists `Completed`, `Denied`, `Expired`, `Failed`, `In-Progress`, `Partially-Refunded`, `Pending`, `Refunded`, `Reversed`, and `Voided` for `PayPal_PaymentStatus`; the client also preserves an unknown string from the wire. Optional shipping fields include address, city, state, zip, country and phone for primary and secondary recipients. [Redsys PayPal guide](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-otros-metodos-de-pago/otros-metodos-de-pago-paypal/)

## Dynamic Currency Conversion (DCC)

DCC lets a cardholder choose a payment in the card's currency instead of the merchant's currency. Ask the acquiring entity to enable DCC on the TPV before using it. First check the card with `dcc: true`, show the returned offer to the cardholder, then echo its currency and decimal amount unchanged in the payment or preauthorisation request. Repeat the same `Ds_Merchant_DCC` object in every payment request in the flow, including the authorisation carrying EMV3DS authentication data and the `ChallengeResponse` confirmation (manual "Transacciones DCC con autenticación", p.34).

```ts
const check = await client.checkCard({ order, amount, card, dcc: true });
if (check.outcome === "ok" && check.dcc) {
  // Show check.dcc.card and check.dcc.merchant, then obtain the cardholder's choice.
  const result = await client.processPayment({
    order,
    amount,
    card,
    dcc: { currency: check.dcc.card.currency, amount: check.dcc.card.amount },
  });
}
```

If the SIS omits `Ds_DCC` or sends `{ dataDCC: "No se aplica DCC" }`, the check has no `dcc` offer. The SIS checks the selection against the offer and can return SIS0349 or SIS0350 for mismatched DCC data. The response exposes `Ds_Currency_DCC`, `Ds_Amount_DCC`, `Ds_CurrencyName_DCC`, `Ds_Markup_DCC`, `Ds_ExchangeRate_DCC`, `Ds_ExchangeRateBCE_DCC`, and `Ds_PercentageOverBCE_DCC` as sent, including percent encoding. In the offer, `markUp` may arrive as `"0.03"` or `0.03`; `cambioBCE` may contain a comma or a period. The client exposes both as strings without recalculation. For a refund, Redsys recalculates the exchange rate at refund time, so the returned amount may differ. [Redsys DCC guide](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/operativa-dcc/)

## CIT tokenisation

Redsys describes two ways to store a card for later cardholder initiated transactions: a Redsys-managed reference, used here, or merchant-managed card storage, which requires PCI DSS compliance. CIT operations require SCA under PSD2, so pass `emv3ds` or an applicable `excepSca` with `tokenize`. Store the returned `transactionId` and `expiryDate` with the card reference. The token is a card reference and must not be logged.

```ts
const first = await client.tokenize({
  order,
  amount,
  card,
  cofType: "R",
  emv3ds: { threeDSInfo: "CardData" },
});
if (first.outcome === "tokenized") {
  // Store first.token, first.transactionId, and first.expiryDate securely.
  const next = await client.chargeToken({
    token: first.token,
    order: nextOrder,
    amount: nextAmount,
    cof: { txnid: first.transactionId, type: "R" },
  });
}
```

`cofType` accepts eight Redsys codes: `"I"` for instalments, `"R"` for recurring, `"H"` for reauthorization, `"E"` for resubmission, `"D"` for delayed, `"M"` for incremental, `"N"` for no show, and `"C"` for other. Redsys-managed tokenisation needs no activation. Receiving `Ds_Card_Number` or `Ds_Card_Last4` requires the acquiring entity to configure card-data return. To share references between merchants, ask the entity to create a merchant grouping and pass its identifier as `cof.group` on `chargeToken`. [Redsys tokenisation](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/) · [CIT tokenisation](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/tokenizacion-cit/)

## Partial confirmation, refund cancellation and reference deactivation

Use a partial confirmation for type `"48"`; Redsys permits several confirmations up to the preauthorised total. Save the signed response's `rts` to refund that partial confirmation with type `"3"`. To cancel a refund within 48 hours, use type `"46"`. Reference deactivation uses type `"44"` and requires a fresh order id. The deactivation request has no amount or currency, and its result is `deactivated`, `denied`, or `error`.

```ts
const authorisedAmount = toAmountInCents(100);
const partialAmount = toAmountInCents(50);
const refundOrder = parseOrderId("1234567891");
const freshOrder = parseOrderId("1234567892");
const storedCardToken = parseCardToken("0123456789ABCDEF"); // Use a reference returned by tokenize.
const partial = await client.confirmPartial({ order, amount: partialAmount, authorisedAmount });
if (partial.outcome === "authorised") {
  await client.refund({ order: refundOrder, amount: partialAmount, rts: partial.parameters.rts });
}
const cancelledRefund = await client.cancelRefund({ order: refundOrder, amount: partialAmount });
const deactivated = await client.deactivateReference({ order: freshOrder, token: storedCardToken });
```

Payment cancellation uses type `"45"` with the original sale's order id within Redsys' 48-hour window. A card cancellation succeeds with `0400`; a Bizum payment processed as a refund succeeds with `0900` (Bizum guide RS.TE.CEL.MAN.0033 v2.6 §6.2, p.21). `cancel()` still sends type `9`.

Authentication-confirmation cancellation uses type `"47"` with the same order number and terminal as the confirmation, within 48 hours. The [operative page](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/devolver-o-anular-un-pago/) gives no type-47 example; the live parameter table requires amount and currency, so the method sends the original confirmation's amount and currency.

Type `"7"` (Validación de tarjeta / autenticación) authenticates a card for up to 90 days without holding funds. Send it with `createPaymentRequest(..., { transactionType: "7" })` or a redirect request, including the original amount. `confirmAuthentication` posts type `"8"` with the same order and the same or a lower amount to charge the card. See the [live parameter table](https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/) and [operative page](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/devolver-o-anular-un-pago/).

Types 44, 45, 46, 47 and 48 appear in the [live transaction table](https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/) but are absent from REST manual v4.0.1 §10, p.49.

## MIT payments

Merchant initiated transactions are cardholder absent. Use the card reference or COF transaction id (TID) from the initial CIT; `chargeMit` sends the MIT exemption, direct payment flag, and successive COF marker. One-click payments where the cardholder is present are CIT, not MIT, and still need SCA.

```ts
const result = await client.chargeMit({
  order: nextOrder,
  amount: nextAmount,
  token: first.token,
  cof: { txnid: first.transactionId, type: "R" },
});
```

MIT and other SCA exemptions require activation by the acquiring entity. REST manual §9.2, p.38. [Redsys tokenisation](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/) · [Redsys SCA and PSD2](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autenticacion-reforzada-sca-y-normativa-psd2/)

## 3RI and OTA

Three-requestor-initiated (3RI) follow-up charges need EMV 3DS 2.2.0 and `threeDSRequestorPriorAuthenticationInfo` from the initial operation. OTA means _Autenticación de Viajes Online_: a travel agency authenticates the full amount once, then charges each merchant's part through 3RI. Telephone orders use the separate MOTO flow.

```ts
const initial = await client.createPaymentRequest(
  {
    order,
    amount,
    card,
    emv3ds: { threeDSInfo: "CardData" },
    ota: true,
  },
  { transactionType: "7" },
);
// Send initial.body and verify the signed response. Retain
// Ds_EMV3DS.threeDSRequestorPriorAuthenticationInfo from it.
const followUp = await client.processPayment({
  order: nextOrder,
  amount: nextAmount,
  emv3ds: {
    threeDSInfo: "3RI-OTA",
    protocolVersion: "2.2.0",
    threeDSRequestorPriorAuthenticationInfo: priorAuthentication,
  },
});
```

Confirm 3RI and OTA enablement with the acquiring entity. The REST manual §9.3, p.39 temporarily withdraws its chapter pending card brand specifications, while the parameter table retains the OTA flag and 3RI fields. [Redsys input parameters](https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/) · [Redsys REST integration](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/)

## Notifications

Give `parseRestNotification` the raw JSON request body or a parsed object and the merchant key. It checks the signed envelope before returning `parameters` and `outcome`. Match the verified order, amount, and merchant code to your records, then update the payment idempotently: Redsys may retry a notification. Manual §3, pp.15–16. For legacy SOAP, see [SIS SOAP notifications](#sis-soap-notifications).

```ts
const notice = await parseRestNotification(requestBody, merchantKey);
if (!notice.ok) {
  switch (notice.reason) {
    case "invalid-signature":
      break; // Reject the body.
    case "unsupported-version":
      break; // Inspect notice.version.
    case "malformed":
      break; // Inspect notice.error.
  }
} else if (notice.outcome === "authorised") {
  // Record notice.parameters.Ds_Order once.
} else {
  // Record the denied outcome once.
}
```

The fourth branch is the successful `ok: true` branch, with `outcome: "authorised" | "denied"`. The parser's failure reasons are `invalid-signature`, `unsupported-version`, and `malformed`. Manual §3, pp.15–16.

For redirection, pass the raw `application/x-www-form-urlencoded` POST body sent to `Ds_Merchant_MerchantURL` to `parseRedirectNotification`. It also accepts a `URLSearchParams` or a map of the three posted fields. The verified result exposes the decoded `parameters` and `outcome`. Redirection manual RS.TE.CEL.MAN.0039 v4.2, [§7, pp.15–16](https://pagosonline.redsys.es/download/1735).

```ts
import { parseMerchantKey, parseRedirectNotification } from "redsys-client";

const merchantKey = parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");

async function handleNotification(request: Request) {
  const requestBody = await request.text();
  const notice = await parseRedirectNotification(requestBody, merchantKey);
  if (notice.ok) {
    const { Ds_Order, Ds_Response } = notice.parameters;
    // Match Ds_Order to your records before applying the outcome.
    console.log(Ds_Order, Ds_Response, notice.outcome);
  }
}
```

### SIS SOAP notifications

For `InotificacionSIS.procesaNotificacionSIS`, pass either the raw SOAP request body or its decoded `XML` parameter to `parseSoapNotification`. Return the signed response string from the SOAP method. Match the verified order, amount, and merchant code to your records before recording the outcome. [Redirection manual §8.3, pp.44–47](https://canales.redsys.es/canales/ayuda/documentacion/Manual%20integracion%20para%20conexion%20por%20Redireccion.pdf).

```ts
import {
  createSoapNotificationResponse,
  parseMerchantKey,
  parseSoapNotification,
} from "redsys-client";

const merchantKey = parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");

// Invoke this from your SOAP service's procesaNotificacionSIS method.
async function procesaNotificacionSIS(
  xml: string,
  recordPaymentOnce: (
    order: string,
    amount: string,
    merchantCode: string,
    outcome: "authorised" | "denied",
  ) => Promise<boolean>,
): Promise<string> {
  const notice = await parseSoapNotification(xml, merchantKey);
  if (!notice.ok) {
    // Log notice.reason; an invalid signature may include notice.error.
    return createSoapNotificationResponse("KO", merchantKey);
  }
  const { Ds_Order, Ds_Amount, Ds_MerchantCode } = notice.parameters;
  const recorded = await recordPaymentOnce(Ds_Order, Ds_Amount, Ds_MerchantCode, notice.outcome);
  return createSoapNotificationResponse(recorded ? "OK" : "KO", merchantKey);
}
```

The HMAC key is the decoded merchant-key bytes, a library decision: the manual only says “la clave obtenida del módulo de administración.”

The signature covers the literal `<Request>` element. Pre-formatting or re-serialising it invalidates the check.

There is no Redsys reference vector; this SOAP path is verified against self-generated fixtures and has not been checked against a live SIS.

The parser passes through the DTD's `Ds_CardCountry` field as declared (§8.3, p.44). The manual's own example uses `Ds_Card_Country` (§8.3, pp.44–46), which passes through as an extra `Ds_*` value.

Return the response string from the SOAP method: KO or a missing/invalid answer voids the operation (9914/9913). [Manual §8.3, p.45](https://canales.redsys.es/canales/ayuda/documentacion/Manual%20integracion%20para%20conexion%20por%20Redireccion.pdf).

## Endpoints and test data

### Redirect endpoint selection

`createRedirectRequest` takes `environment: "test" | "production"` (default `"production"`). An explicit `endpoint` wins over `environment`.

```ts
const request = await createRedirectRequest(parameters, { merchantKey, environment: "test" });
```

InSite requests take the same `environment` option through `RedsysClientOptions`. The [redirection manual §3, p.9](https://pagosonline.redsys.es/download/1735) lists the URLs by environment, including the sandbox URL on p.19.

| Integration        | Test                                                         | Production                                           |
| ------------------ | ------------------------------------------------------------ | ---------------------------------------------------- |
| Redirection        | `https://sis-t.redsys.es:25443/sis/realizarPago`             | `https://sis.redsys.es/sis/realizarPago`             |
| iniciaPeticionREST | `https://sis-t.redsys.es:25443/sis/rest/iniciaPeticionREST`  | `https://sis.redsys.es/sis/rest/iniciaPeticionREST`  |
| trataPeticionREST  | `https://sis-t.redsys.es:25443/sis/rest/trataPeticionREST`   | `https://sis.redsys.es/sis/rest/trataPeticionREST`   |
| checkRtpUsuario    | `https://sis-t.redsys.es:25443/sis/rest/RTP/checkRtpUsuario` | `https://sis.redsys.es/sis/rest/RTP/checkRtpUsuario` |

Public sandbox merchant: `999008881`; terminal: `001`; key: `sq7HjrUOBfKmC576ILgskD5srU870gJ7`. Use any future expiry and CVV `123` for the cards below. CVV `999` or an amount ending in `96` denies; amounts ending in `72`, `73`, or `74` produce the corresponding test denial codes. Manual §12, pp.44–47; [Tarjetas y entornos de prueba](https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/tarjetas-y-entornos-de-prueba/).

| Card               | Test path                                |
| ------------------ | ---------------------------------------- |
| `4548810000000003` | Visa EMV3DS 2.2                          |
| `4548814479727229` | Frictionless 2.1                         |
| `4918019160034602` | Frictionless 2.1 with `threeDSMethodURL` |
| `4548817212493017` | Challenge 2.1                            |
| `4918019199883839` | Challenge 2.1 with `threeDSMethodURL`    |

## Errors

| Typed error              | Meaning                                                                                  |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| `PaymentError`           | Base error for invalid key, order, amount, malformed parameters, or unsupported version. |
| `TransportError`         | Network, timeout, or non-2xx HTTP failure; inspect `code` and optional `status`.         |
| `ResponseSignatureError` | A REST response signature does not match its received parameters.                        |
| `SisError`               | Redsys returned `errorCode`; inspect `sisCode` and optional `httpStatus`.                |
| `InvalidResponseError`   | The REST response envelope or decoded fields are invalid.                                |

`error` means the request or response could not be trusted or completed. `denied` means a verified Redsys response declined the operation. `challengeRequired` means a verified response asks the cardholder to authenticate with the ACS; it is not a denial. Manual §3, pp.15–16; §6.5.4, p.27.

| `errorCode`       | Meaning                                             |
| ----------------- | --------------------------------------------------- |
| `SIS0042`         | Signature error.                                    |
| `SIS0051`         | Repeated order.                                     |
| `SIS0054`         | Original operation for refund not found.            |
| `SIS0056`         | Original operation was not authorised.              |
| `SIS0057`         | Refund exceeds the allowed amount.                  |
| `SIS0063`         | Invalid card number.                                |
| `SIS0071`         | Expired card.                                       |
| `SIS0075`         | Order length outside 4–12 characters.               |
| `SIS0126`         | Duplicate operation.                                |
| `SIS0217`         | Invalid CVV2 format.                                |
| `SIS0260`         | Invalid SIS input.                                  |
| `SIS0429`         | Invalid `Ds_SignatureVersion`.                      |
| `SIS0430`         | `Ds_MerchantParameters` cannot be decoded.          |
| `SIS0431`         | Malformed JSON in merchant parameters.              |
| `SIS0444`         | Signature type differs from terminal configuration. |
| `SIS0568–SIS0594` | `iniciaPeticion` or EMV3DS rejection range.         |
| `SIS0616`         | Invalid `Ds_Merchant_Excep_SCA`.                    |

These SIS code descriptions come from _Parámetros xlsx, hoja Errores SIS_; see [Redsys input and output parameters](https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/). Manual §15, p.50 discusses `SIS0042`.

| `Ds_Response`       | Meaning                                                                         |
| ------------------- | ------------------------------------------------------------------------------- |
| `0000–0099`         | Authorised payment or preauthorisation.                                         |
| `900`               | Authorised refund or confirmation (types 2, 3, 8, 48; Bizum-processed type 45). |
| `400`               | Authorised cancellation (types 9, 45, 46, 47).                                  |
| `172`, `173`, `174` | Sandbox denial codes selected by CVV or amount suffix.                          |
| Other values        | Denied for the requested transaction type.                                      |

The authorised ranges depend on transaction type. Manual §3, pp.15–16; §12, pp.44–47.

## Signature versions and the 3DES decision

`HMAC_SHA512_V2` is the default; set `signatureVersion: "HMAC_SHA256_V1"` on `createRedsysClient` for V1. V1 key derivation requires 3DES, which WebCrypto does not provide, so this package ships one TypeScript 3DES file used only for that derivation and tested against the manual's vector. V2 uses WebCrypto AES-128-CBC and HMAC-SHA-512. This keeps V1 available on non-Node runtimes at the cost of hand-written cryptography in a narrow, vector-tested path. Manual Anexo 2, pp.62–63; [Firmar una operación](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/).

## Base64 and the two manual inconsistencies

The library emits unpadded base64url for `Ds_MerchantParameters` and `Ds_Signature`; it accepts standard base64 and base64url, with or without padding, on input. Manual §3, pp.11–13; [Firmar una operación](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/).

Manual §3, p.11 says `HMAC_SHA512_V1`. The developer site and the manual's own change log identify the current value as `HMAC_SHA512_V2`, so this package treats the p.11 value as a typo. Manual §3, p.12 says “Base 64” for merchant parameters, while p.13 and the developer site use base64url; this package emits unpadded base64url and accepts both alphabets. [Firmar una operación](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/).

## Migrating from 2.0

- Signing and verification now use async WebCrypto: await `createRedirectRequest`, `createPaymentRequest`, `verifyNotification`, and the `Redsys` façade's signing and verification methods.
- An empty `Ds_Merchant_MerchantURL` is omitted from the wire parameters.
- `TransactionType` and `ScaExemption` are literal unions.
- Everything else in the 2.0 public surface keeps its name.

```ts
// Before (2.0):
const request = createRedirectRequest(parameters, { merchantKey });
const signature = request.fields.Ds_Signature;
// Now (3.0):
const request = await createRedirectRequest(parameters, { merchantKey });
const signature = request.fields.Ds_Signature;
```

## Releases

Releases are cut by semantic-release from conventional commits on `main`: it publishes to npm with provenance, tags the commit, and opens a GitHub Release. It does not commit back to the branch, so the `version` field in `package.json` no longer tracks what is published on npm — the tag and the GitHub Release are the source of truth, and that divergence is intended.

## Layout and portability

The modules are `signature/`, `merchant/`, `transport/`, `notification/`, `threeds/`, and `client.ts`. `src/index.ts` is the single public entry. Dependency direction is enforced by dependency-cruiser, and the portability test runs signing, REST processing, and notification verification without Node's Buffer. Package output is checked with `publint` and `attw`.

## For AI coding agents

Do not guess Redsys parameter names or response rules. Use [`src/merchant/parameters.ts`](src/merchant/parameters.ts) for typed `MerchantParameters`, `RtpCheckRequestParameters`, `TransactionType`, `CofType`, `ScaExemption`, and `toWireParameters`; its TSDoc cites the Redsys manual and live parameter table. Use [`src/client.ts`](src/client.ts) for the mapping from English inputs (`PaymentInput`, `BizumInput`, `RtpCheckInput`, `TokenizationInput`, `MitPaymentInput`, `TransactionInput`) to `Ds_Merchant_*` wire keys and method defaults. Use [`src/merchant/response.ts`](src/merchant/response.ts) for `Ds_Response` classification by transaction type, and [`docs/status.md`](docs/status.md) for covered flows and known limits. The README sections above cite manual sections and record provider ambiguities.

When Redsys sources contradict each other, the TSDoc records which reading this client follows. Add no parameter or response rule without a cited Redsys source.

## Useful resources

- [Authorisation](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autorizacion/)
- [Preauthorisations and confirmations](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/preautorizaciones-y-confirmaciones/)
- [Refund or cancel a payment](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/devolver-o-anular-un-pago/)
- [Card authentication](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operacion-autenticacion/)
- [Sign an operation](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/)
- [SCA and PSD2](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autenticacion-reforzada-sca-y-normativa-psd2/)
- [Input and output parameters](https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/)
- [Test cards and environments](https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/tarjetas-y-entornos-de-prueba/)
- [REST integration](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/)
- [Tokenisation](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/)
- [Redsys manual download area](https://pagosonline.redsys.es/download/1738)
