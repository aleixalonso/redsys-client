# Roadmap

3.0.0 covers redirection, REST payments, EMV3DS v2, and REST notifications. Version 3.4.0 adds Bizum RTP initiation and Apple Pay / Google Pay wallet fields. Version 3.5.0 adds MIT payments, 3RI fields, and the OTA flag.

The remaining work focuses on the integrations and operations marked `later` below.

Every item below lists its public or planned signature. Status describes library support, not what Redsys supports.

## Integration types

| Capability | Redsys label | Status | Planned signature |
| --- | --- | --- | --- |
| Redirection | redirección | shipped in 3.0.0 | `createRedirectRequest(parameters, { merchantKey, version?, endpoint? }): Promise<RedirectRequest>` |
| REST | REST | shipped in 3.0.0 | `createRedsysClient(options): RedsysClient` |
| inSite | inSite | shipped in 3.2.0 | `createInSiteRequest(input: PaymentInput, options: RedsysClientOptions): Promise<PaymentRequest>` |
| inApp (Android/iOS) | inApp | later | `createInAppRequest(input: PaymentInput, options: RedsysClientOptions): Promise<PaymentRequest>` |
| MOTO | MOTO | shipped in 3.2.0 (payment) and 3.6.0 (preauthorisation) | `processMotoPayment(input: PaymentInput): Promise<PaymentResult>` and `preauthorizeMoto(input: PaymentInput): Promise<PaymentResult>` (`Ds_Merchant_DirectPayment: "moto"`) |
| PayGold | PayGold | later | `createPayGoldLink(input: PayGoldInput): Promise<PayGoldResult>` (`Ds_Merchant_TransactionType: "15"`) |
| Módulos de pago | Módulos de pago | out of scope | no library surface; merchants verify notifications with `parseRestNotification` |

## Operations

| Capability | Redsys label | Status | Planned signature |
| --- | --- | --- | --- |
| Authorisation | Autorización | shipped in 3.0.0 | `client.processPayment(input: PaymentInput): Promise<PaymentResult>` |
| Preauthorisation | Preautorización | shipped in 3.0.0 | `client.preauthorize(input: PaymentInput): Promise<PaymentResult>` |
| Confirmation | Confirmación | shipped in 3.0.0 | `client.confirm(input: TransactionInput): Promise<PaymentResult>` |
| Authentication confirmation | Confirmación Autenticación (type 8) | shipped in 3.8.0 | `client.confirmAuthentication(input: TransactionInput): Promise<PaymentResult>` |
| Partial confirmation | Confirmación Parcial de Preautorización | shipped in 3.6.0 | `client.confirmPartial(input: PartialConfirmationInput): Promise<PaymentResult>` |
| Refund | Devolución | shipped in 3.0.0 | `client.refund(input: TransactionInput): Promise<PaymentResult>` |
| Cancellation | Anulación | shipped in 3.0.0 | `client.cancel(input: TransactionInput): Promise<PaymentResult>` |
| Refund cancellation | Anulación de devolución | shipped in 3.6.0 | `client.cancelRefund(input: TransactionInput): Promise<PaymentResult>` |
| Payment cancellation | Anulación de autorización (type 45) | shipped in 3.8.0 | `client.cancelPayment(input: TransactionInput): Promise<PaymentResult>` |
| Authentication-confirmation cancellation | Anulación de confirmación de autenticación (type 47) | shipped in 3.8.0 | `client.cancelAuthenticationConfirmation(input: TransactionInput): Promise<PaymentResult>` |
| Card validation | Validación de tarjeta (iniciaPeticion) | shipped in 3.0.0 | `client.checkCard(input: CardCheckInput): Promise<CardCheckResult>` |
| Card authentication | Autenticación de tarjeta (transactionType `17`, PUCE) | later | `client.authenticateCard(input: CardAuthenticationInput): Promise<PaymentResult>` |
| Bizum | Bizum | RTP initiation shipped in 3.4.0; check and backup shipped in this release | `client.processBizum(input: BizumInput): Promise<PaymentResult>`; `client.checkRtpUser(input: RtpCheckInput): Promise<RtpCheckResult>`; `createRtpBackupRequest(input, options)` |

## Advanced

| Capability | Redsys label | Status | Planned signature |
| --- | --- | --- | --- |
| DCC | DCC | shipped in 3.3.0 | `checkCard({ ..., dcc: true })` returning `dcc?: DccInfo`, and `processPayment({ ..., dcc: { currency, amount } })` |
| CIT tokenisation | Tokenización CIT | shipped in 3.3.0 | `client.tokenize(input: TokenizationInput): Promise<TokenizationResult>` and `client.chargeToken(input: TokenPaymentInput): Promise<PaymentResult>` |
| Reference deactivation | Borrar Referencia | shipped in 3.6.0 | `client.deactivateReference(input: ReferenceDeactivationInput): Promise<ReferenceDeactivationResult>` |
| MIT tokenisation | Tokenización MIT | shipped in 3.5.0 | `client.chargeMit(input: MitPaymentInput): Promise<PaymentResult>` with the MIT exemption, direct payment, and COF fields |
| 3RI / OTA | 3RI / OTA | shipped in 3.5.0 | `PaymentInput.emv3ds` 3RI fields; `ota?: boolean`; `createPaymentRequest(input, { transactionType: "7" })` |

## Other payment methods

| Capability | Redsys label | Status | Planned signature |
| --- | --- | --- | --- |
| Bizum | Bizum | RTP initiation shipped in 3.4.0; check and backup shipped in this release | see Operations; `payMethods: "z"` remains available |
| Apple Pay | Apple Pay | shipped in 3.4.0 | `xpay: { origin: "Apple", type: "WEB" \| "InApp", data: string }` on `PaymentInput` (`DS_XPAYDATA`, `DS_XPAYORIGEN`, `DS_XPAYTYPE`) |
| Google Pay | Google Pay | shipped in 3.4.0 | same `xpay` field with `origin: "Android"`, emitted as `DS_XPAYTYPE: "Google"` |
| PayPal | PayPal | shipped in 3.6.0 | `PaymentInput.payMethods: "p"`, `shippingAddressPyp?: boolean`, and PayPal response fields on `PaymentResponseParameters` |

## SCA / PSD2

| Capability | Redsys label | Status | Planned signature |
| --- | --- | --- | --- |
| Exemptions | Exenciones | shipped in 3.0.0 | `excepSca?: "LWV" \| "TRA" \| "MIT" \| "COR" \| "ATD"` |
| 3DS v2 frictionless / challenge | 3DS v2 frictionless / challenge | shipped in 3.0.0 | `PaymentResult` `authorised` / `challengeRequired` |
| MIT notification and recurring billing | MIT notification and recurring billing | shipped in 3.5.0 | `client.chargeMit(input: MitPaymentInput): Promise<PaymentResult>`; verify signed notifications with `parseRestNotification` |

## Notifications

| Capability | Redsys label | Status | Planned signature |
| --- | --- | --- | --- |
| REST JSON | REST JSON | shipped in 3.0.0 | `parseRestNotification(body, merchantKey): Promise<NotificationResult>` |
| Redirection POST (form) | Redirección POST (form) | shipped in 3.1.0 | `parseRedirectNotification(body, merchantKey): Promise<NotificationResult>` |
| SOAP | SOAP | shipped in 3.1.0 | `parseSoapNotification(xml, merchantKey): Promise<NotificationResult>`; `createSoapNotificationResponse(outcome, merchantKey): Promise<string>` |

SOAP needs a small XML reader written in-house because the package has zero runtime dependencies.

## What remains

The rows still marked `later` are inApp, PayGold and card authentication (PUCE). The live transaction table defines types 44, 46 and 48 (shipped in 3.6.0) and types 45 and 47 (shipped in 3.8.0); REST manual v4.0.1 §10, p.49 omits them all.
