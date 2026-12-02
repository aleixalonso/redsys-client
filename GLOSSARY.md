# Redsys payments

Terms for a merchant's redirect payment integration with Redsys.

## Language

**Merchant key**:
The per-terminal secret shown in the Redsys administration portal, as base64 text.
_Avoid_: secret, API key, password

**Signature version**:
The choice of signature algorithm for a message: `HMAC_SHA256_V1` or `HMAC_SHA512_V2`.
_Avoid_: signature type, algorithm

**Merchant parameters**:
The base64url-encoded JSON object that carries a payment request or a **notification**.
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
