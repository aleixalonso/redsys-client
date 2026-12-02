# Roadmap

3.0.0 covers redirection, REST payments, EMV3DS v2, and REST notifications.

The next card should close the notification gaps and add the first requested REST extensions, starting with the smallest public contracts.

Every item below lists its planned public signature so the owner can approve or cut it before implementation. Status describes library support, not what Redsys supports.

## Integration types

| Capability | Redsys label | Status | Planned signature |
| --- | --- | --- | --- |
| Redirection | redirección | shipped in 3.0.0 | `createRedirectRequest(parameters, { merchantKey, version?, endpoint? }): Promise<RedirectRequest>` |
| REST | REST | shipped in 3.0.0 | `createRedsysClient(options): RedsysClient` |
| inSite | inSite | shipped in 3.2.0 | `createInSiteRequest(input: PaymentInput, options: RedsysClientOptions): Promise<PaymentRequest>` |
| inApp (Android/iOS) | inApp | later | `createInAppRequest(input: PaymentInput, options: RedsysClientOptions): Promise<PaymentRequest>` |
| MOTO | MOTO | shipped in 3.2.0 | `processMotoPayment(input: PaymentInput): Promise<PaymentResult>` (`Ds_Merchant_DirectPayment: "moto"`) |
| PayGold | PayGold | later | `createPayGoldLink(input: PayGoldInput): Promise<PayGoldResult>` (`Ds_Merchant_TransactionType: "15"`) |
| Módulos de pago | Módulos de pago | out of scope | no library surface; merchants verify notifications with `parseRestNotification` |

## Operations

| Capability | Redsys label | Status | Planned signature |
| --- | --- | --- | --- |
| Authorisation | Autorización | shipped in 3.0.0 | `client.processPayment(input: PaymentInput): Promise<PaymentResult>` |
| Preauthorisation | Preautorización | shipped in 3.0.0 | `client.preauthorize(input: PaymentInput): Promise<PaymentResult>` |
| Confirmation | Confirmación | shipped in 3.0.0 | `client.confirm(input: TransactionInput): Promise<PaymentResult>` |
| Refund | Devolución | shipped in 3.0.0 | `client.refund(input: TransactionInput): Promise<PaymentResult>` |
| Cancellation | Anulación | shipped in 3.0.0 | `client.cancel(input: TransactionInput): Promise<PaymentResult>` |
| Card validation | Validación de tarjeta (iniciaPeticion) | shipped in 3.0.0 | `client.checkCard(input: CardCheckInput): Promise<CardCheckResult>` |
| Card authentication | Autenticación de tarjeta (transactionType `17`, PUCE) | later | `client.authenticateCard(input: CardAuthenticationInput): Promise<PaymentResult>` |
| Bizum | Bizum | later | `client.processBizum(input: BizumInput): Promise<PaymentResult>` (the `payMethods: "z"` field already exists; the dedicated flow does not) |

## Advanced

| Capability | Redsys label | Status | Planned signature |
| --- | --- | --- | --- |
| DCC | DCC | shipped in 3.3.0 | `checkCard({ ..., dcc: true })` returning `dcc?: DccInfo`, and `processPayment({ ..., dcc: { currency, amount } })` |
| CIT tokenisation | Tokenización CIT | shipped in 3.3.0 | `client.tokenize(input: TokenizationInput): Promise<TokenizationResult>` and `client.chargeToken(input: TokenPaymentInput): Promise<PaymentResult>` |
| MIT tokenisation | Tokenización MIT | later | `client.chargeMit(input: MitPaymentInput): Promise<PaymentResult>` with `Ds_Merchant_Excep_SCA: "MIT"` plus the COF fields |
| 3RI / OTA | 3RI / OTA | later | `emv3ds: { threeDSRequestorAuthenticationInd, threeDSRequestorPriorAuthenticationInfo }` |

## Other payment methods

| Capability | Redsys label | Status | Planned signature |
| --- | --- | --- | --- |
| Bizum | Bizum | later | see Operations; `payMethods: "z"` is typed today |
| Apple Pay | Apple Pay | later | `xpay: { origin: "Apple", type: "WEB" \| "InApp", data: string }` on `PaymentInput` (`DS_XPAYDATA`, `DS_XPAYORIGIN`, `DS_XPAYTYPE`) |
| Google Pay | Google Pay | later | same `xpay` field with `origin: "Android"` |
| PayPal | PayPal | later | `payMethods: "p"` plus the PayPal response fields typed on `PaymentResponseParameters` |

## SCA / PSD2

| Capability | Redsys label | Status | Planned signature |
| --- | --- | --- | --- |
| Exemptions | Exenciones | shipped in 3.0.0 | `excepSca?: "LWV" \| "TRA" \| "MIT" \| "COR" \| "ATD"` |
| 3DS v2 frictionless / challenge | 3DS v2 frictionless / challenge | shipped in 3.0.0 | `PaymentResult` `authorised` / `challengeRequired` |
| MIT notification and recurring billing | MIT notification and recurring billing | later | see Tokenización MIT |

## Notifications

| Capability | Redsys label | Status | Planned signature |
| --- | --- | --- | --- |
| REST JSON | REST JSON | shipped in 3.0.0 | `parseRestNotification(body, merchantKey): Promise<NotificationResult>` |
| Redirection POST (form) | Redirección POST (form) | shipped in 3.1.0 | `parseRedirectNotification(body, merchantKey): Promise<NotificationResult>` |
| SOAP | SOAP | shipped in 3.1.0 | `parseSoapNotification(xml, merchantKey): Promise<NotificationResult>`; `createSoapNotificationResponse(outcome, merchantKey): Promise<string>` |

SOAP needs a small XML reader written in-house because the package has zero runtime dependencies.

## What the next card should contain

1. Add Bizum payments with `client.processBizum(input: BizumInput): Promise<PaymentResult>`, reusing the
   existing `payMethods: "z"` field and typing the Bizum response parameters.
2. Add Apple Pay and Google Pay with `xpay: { origin: "Apple" | "Android", type: "WEB" | "InApp", data }` on
   `PaymentInput` (`Ds_XPAYDATA`, `Ds_XPAYORIGIN`, `DS_XPAYTYPE`).
3. Add MIT tokenisation as `client.chargeMit(input: MitPaymentInput): Promise<PaymentResult>` with
   `Ds_Merchant_Excep_SCA: "MIT"` plus the COF fields the recurring operations need, after the COF
   specification is reconciled with the parameter workbook.
4. Add 3RI and OTA with `emv3ds: { threeDSRequestorAuthenticationInd, threeDSRequestorPriorAuthenticationInfo }`.
