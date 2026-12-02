# Redsys payments

Terms for a merchant's redirection and REST payment integrations with Redsys.

## Language

**Merchant key**:
The per-terminal secret shown in the Redsys administration portal, as base64 text.
_Avoid_: secret, API key, password

**Signature version**:
The choice of signature algorithm for a message: `HMAC_SHA256_V1` or `HMAC_SHA512_V2`.
_Avoid_: signature type, algorithm

**Merchant parameters**:
The encoded JSON object that carries a payment request, a REST response, or a **notification**.
_Avoid_: payload, data blob

**Order id**:
The merchant's identifier for a payment, 4 to 12 characters with the first four numeric, unique per merchant and day.
_Avoid_: order number, reference

**Amount in minor units**:
The payment amount as a whole number of cents.
_Avoid_: price, total

**Redirect request**:
The signed `Ds_SignatureVersion` / `Ds_MerchantParameters` / `Ds_Signature` triple that the browser posts to the **SIS**.
_Avoid_: form, checkout

**Notification**:
The server-to-server message Redsys posts to the merchant URL with the outcome of a payment.
_Avoid_: callback, webhook

**SIS**:
Redsys' payment gateway that receives **redirect requests** and sends **notifications**.

**REST integration**:
A server-to-server exchange of signed payment messages with Redsys, with the merchant handling the cardholder's browser steps when authentication is required.
_Avoid_: redirect integration, browser-only checkout

**iniciaPeticion**:
The Redsys REST operation that checks card details and returns information needed to start cardholder authentication.
_Avoid_: payment, authorisation

**trataPeticion**:
The Redsys REST operation that processes a payment or related transaction, including authentication data when required.
_Avoid_: card check, notification

**EMV3DS**:
The cardholder authentication protocol used to exchange issuer, card, and browser information during a 3-D Secure payment.
_Avoid_: payment authorisation, card verification code

**3DSMethod**:
An issuer-directed browser step that collects device information before authentication, when the issuer supplies a method URL.
_Avoid_: challenge, card check

**Challenge**:
An issuer-led cardholder interaction requested after an initial authentication attempt and completed before the payment is finalised.
_Avoid_: denial, 3DSMethod

**Card check**:
A preliminary card validation that returns authentication context before a payment is processed.
_Avoid_: charge, payment outcome

**Authorised response**:
A verified Redsys response whose code indicates approval for the particular transaction type.
_Avoid_: signature-valid response, challenge

**Challenge form**:
The browser form that carries the issuer's challenge request to its authentication endpoint.
_Avoid_: payment form, 3DSMethod form

**Notification outcome**:
The authorised or denied result conveyed in a verified merchant notification.
_Avoid_: transport status, browser return page
