# redsys-client

[![Build Status](https://github.com/aleixalonso/redsys-client/actions/workflows/test-code.yml/badge.svg?branch=main)](https://github.com/aleixalonso/redsys-client/actions/workflows/test-code.yml)
[![npm version](https://img.shields.io/npm/v/redsys-client)](https://www.npmjs.com/package/redsys-client)
[![Coverage](https://raw.githubusercontent.com/aleixalonso/redsys-client/main/coverage-badge.svg)](https://github.com/aleixalonso/redsys-client/actions/workflows/test-code.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)

Build the parameter block, sign it, and verify Redsys notifications for the HTML redirect integration.

## Install

```sh
npm install redsys-client
```

## Redirect request

```ts
import {
  createRedirectRequest,
  parseMerchantKey,
  parseOrderId,
  toAmountInCents,
} from "redsys-client";

const merchantKey = parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");
const amount = toAmountInCents(1000);
const order = parseOrderId("1234567890");
const request = createRedirectRequest(
  {
    Ds_Merchant_MerchantCode: "999008881",
    Ds_Merchant_Terminal: "1",
    Ds_Merchant_TransactionType: "0",
    Ds_Merchant_Amount: amount,
    Ds_Merchant_Currency: "978",
    Ds_Merchant_Order: order,
    Ds_Merchant_MerchantURL: "https://www.example.com/notification",
  },
  { merchantKey },
);

const inputs = Object.entries(request.fields)
  .map(([name, value]) => `<input type="hidden" name="${name}" value="${value}">`)
  .join("\n");
const html = `<form method="${request.method}" action="${request.url}">\n${inputs}\n</form>`;
// Send html in your response; submit the form to open the payment gateway.
// Ds_SignatureVersion comes from request.fields alongside the other two inputs.
```

## Notification

Read the three posted fields from the incoming request and verify them before using the outcome:

```ts
import { parseMerchantKey, verifyNotification } from "redsys-client";

const merchantKey = parseMerchantKey("sq7HjrUOBfKmC576ILgskD5srU870gJ7");
const result = verifyNotification(
  {
    signatureVersion: body.Ds_SignatureVersion,
    merchantParameters: body.Ds_MerchantParameters,
    signature: body.Ds_Signature,
  },
  merchantKey,
);

if (!result.ok) {
  switch (result.reason) {
    case "invalid-signature":
      return reject("invalid-signature");
    case "unsupported-version":
      console.warn("Unsupported Redsys signature version", result.version);
      break;
    case "malformed":
      console.warn("Malformed Redsys notification", result.error);
      break;
  }
  return reject(result.reason);
}

recordPaymentOutcome(result.parameters.Ds_Order, result.parameters.Ds_Response);
```

## Signature versions

`HMAC_SHA512_V2` is the default. Choose `HMAC_SHA256_V1` explicitly per client with `{ merchantKey, version: "HMAC_SHA256_V1" }`; the version must match the terminal's key configuration. Both versions use the same merchant key. The verifier reads the version from the posted `Ds_SignatureVersion`, so one handler accepts both.

## Base64 on the wire

The library emits base64url without padding for `Ds_MerchantParameters` and `Ds_Signature`. When verifying, it accepts standard base64 and base64url, with or without padding.

## What changed in 2.0

- V2 is the default signature version, with V1 available explicitly.
- `Ds_SignatureVersion` is always emitted.
- Branded `MerchantParameters` includes the previously missing contract fields.
- Wire values use base64url without padding.
- `verifyNotification` returns a result and never throws.
- `isMerchantSignatureValid` returns `false` instead of throwing.
- The amount is serialised as a string.

## Migrating from 1.x

The deprecated `Redsys` class still works and still signs with V1. Existing callers receive base64url parameters and signatures, and `Ds_Merchant_Amount` is now a JSON string. Invalid orders and non-integer amounts throw `PaymentError` before signing. `isMerchantSignatureValid` returns `false` for malformed input instead of throwing.

**1.x**

```ts
const signature = new Redsys(params).createMerchantSignature(secret);
```

**2.0**

```ts
const signature = createRedirectRequest(params, {
  merchantKey: parseMerchantKey(secret),
  version: "HMAC_SHA256_V1",
}).fields.Ds_Signature;
```

For the new call, construct `params` with `parseOrderId` and `toAmountInCents` as shown above.

## Layout

Modules are split by responsibility: `signature/`, `merchant/`, `transport/`, and `notification/`. `src/index.ts` is the only public code surface, and `.` is the only code entry in the `exports` map. CI enforces dependency rules with dependency-cruiser.

## Useful resources

- Official Redsys [documentation](https://canales.redsys.es/canales/ayuda/documentacion/Manual%20integracion%20para%20conexion%20por%20Redireccion.pdf)
- [Test Parameters](https://pagosonline.redsys.es/entornosPruebas.html)
