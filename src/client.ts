import {
  InvalidResponseError,
  PaymentError,
  ResponseSignatureError,
  SisError,
  TransportError,
} from "./errors";
import { decodeMerchantParameters, normalizeBase64 } from "./merchant/codec";
import { type DccInfo, toDccInfo } from "./merchant/dcc";
import { type OrderId, parseOrderId } from "./merchant/order";
import type {
  AmountInCents,
  CofType,
  CurrencyCode,
  Emv3ds,
  MerchantParameters,
  PaymentRequestParameters,
  RtpCheckRequestParameters,
  ScaExemption,
  TransactionType,
} from "./merchant/parameters";
import { isAuthorisedResponse } from "./merchant/response";
import { type CardToken, parseCardToken } from "./merchant/token";
import { constantTimeEqual } from "./signature/compare";
import { createSigner, DEFAULT_SIGNATURE_VERSION, isSignatureVersion } from "./signature/signer";
import type { MerchantKey, MerchantParametersB64, SignatureVersion } from "./signature/types";
import type { ThreeDSChallenge } from "./threeds/forms";

export type { DccInfo } from "./merchant/dcc";
export type { ThreeDSChallenge } from "./threeds/forms";

import { createFetchTransport, type HttpResponse, type HttpTransport } from "./transport/http";
import { createPaymentRequest, type PaymentRequest, REDSYS_REST_ENDPOINTS } from "./transport/rest";

/** Configuration for Ds_Merchant_* REST requests. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
export interface RedsysClientOptions {
  readonly merchantKey: MerchantKey;
  readonly merchantCode: string;
  readonly terminal: string;
  readonly environment?: "test" | "production";
  readonly endpoint?: string;
  readonly initiateEndpoint?: string;
  /** RTP endpoint override. Bizum guide §4.2, pp.14–15. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/ */
  readonly rtpEndpoint?: string;
  /** RTP availability check endpoint override. Bizum guide §4.1, pp.11–13. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/ */
  readonly checkRtpEndpoint?: string;
  readonly signatureVersion?: SignatureVersion;
  readonly transport?: HttpTransport;
  readonly timeoutMs?: number;
  readonly currency?: CurrencyCode;
  readonly merchantUrl?: string;
}

/** Card fields mapped to Ds_Merchant_Pan, Ds_Merchant_ExpiryDate and Ds_Merchant_CVV2. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operacion-autenticacion/ */
export interface CardData {
  pan: string;
  expiryDate: string;
  cvv2?: string;
}

/** Payment method codes sent as Ds_Merchant_PayMethods. The PayPal guide and older workbook use lowercase "p"; the current live workbook prints "P". This client emits the guide's lowercase value. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-otros-metodos-de-pago/otros-metodos-de-pago-paypal/ */
export type PayMethod = "z" | "p" | "C";

/** Bizum permits only TRA and LWV exemptions. Bizum guide §7.2, pp.28–29. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/ */
export type BizumScaExemption = "TRA" | "LWV";

/**
 * Wallet data for payment or preauthorisation. `origin` names the wallet: Apple emits DS_XPAYTYPE="Apple";
 * Android emits DS_XPAYTYPE="Google". `type` emits DS_XPAYORIGEN. `data` passes through verbatim:
 * hexadecimal Apple paymentData or Base64 Google paymentMethodData. Merchant-decrypted
 * DS_XPAYDECODEDDATA is outside this flow. Workbook "Parámetros de Entrada" rows 31–33 reverse
 * the TYPE/ORIGEN labels; the Apple Pay and Google Pay guides agree on the mapping used here.
 * Apple Pay guide §3.2.4, p.21; Google Pay guide p.9.
 * https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-otros-metodos-de-pago/otros-metodos-de-pago-google-pay/
 */
export interface XPayData {
  readonly origin: "Apple" | "Android";
  readonly type: "WEB" | "InApp";
  readonly data: string;
}

/** RTP authorisation input. Bizum guide §4.2.1, pp.14–15. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/ */
export interface BizumInput {
  readonly order: OrderId;
  readonly amount: AmountInCents;
  readonly currency?: CurrencyCode;
  readonly mobileNumber: string;
  readonly merchantUrl?: string;
  readonly description?: string;
  readonly merchantData?: string;
  readonly titular?: string;
  readonly consumerLanguage?: string;
  readonly excepSca?: BizumScaExemption;
}

/** Signed checkRtpUsuario input. Amount and currency are optional: the live page example sends them, but Bizum guide §4.1.1, pp.11–12 does not list them. The guide's input table spells EXCEPT_SCA, while its §4.1.2 prose and the live parameter table spell EXCEP_SCA; this client emits its existing Ds_Merchant_Excep_SCA key. Bizum guide §4.1, pp.11–13. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/ */
export interface RtpCheckInput {
  readonly order: OrderId;
  /** Phone number with country prefix, matching ^[+]?\d{5,15}$. Bizum guide §4.1.1, p.11. */
  readonly mobileNumber: string;
  readonly amount?: AmountInCents;
  readonly currency?: CurrencyCode;
  /** Optional TID validity consultation. Bizum guide §4.1.1, pp.11–12. */
  readonly cofTxnid?: string;
  /** Optional exemption consultation; wire key Ds_Merchant_Excep_SCA. Bizum guide §4.1.1, p.12; §4.1.2, p.13. */
  readonly excepSca?: "Y";
}

/** Verified checkRtpUsuario response fields. The guide echoes the supplied TID consultation as OK/KO and names the exemption response DS_EXCEP_SCA. Bizum guide §4.1.2, pp.12–13. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/ */
export interface RtpCheckResponseParameters {
  readonly Ds_RtpStatus: "OK" | "KO";
  readonly Ds_RtpResponse: string;
  readonly Ds_RtpDescription?: string;
  readonly Ds_Order: OrderId;
  readonly Ds_MerchantCode?: string;
  readonly Ds_Terminal?: string;
  readonly Ds_Currency?: string;
  readonly Ds_Amount?: string;
  /** TID validity echo, "OK" or "KO" when a TID was supplied. Bizum guide §4.1.2, p.13. */
  readonly Ds_Merchant_Cof_Txnid?: string;
  /** Exact response wire name for supported exemptions. Bizum guide §4.1.2, p.13. */
  readonly DS_EXCEP_SCA?: unknown;
  readonly [field: string]: unknown;
}

/** Classified, signature-verified RTP availability check. Bizum guide §4.1.2, pp.12–13. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/ */
export type RtpCheckResult =
  /** OK + BIZ00000: the customer can use RTP. Bizum guide §4.1.2, pp.12–13. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/ */
  | {
      readonly outcome: "rtpAvailable";
      readonly version: SignatureVersion;
      readonly parameters: RtpCheckResponseParameters;
    }
  /** KO + BIZ00000: Bizum is available through redirection only. Bizum guide §4.1.2, pp.12–13. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/ */
  | {
      readonly outcome: "bizumWithoutRtp";
      readonly version: SignatureVersion;
      readonly parameters: RtpCheckResponseParameters;
    }
  /** BIZ00009: the customer has no Bizum. Bizum guide §4.1.2, pp.12–13. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/ */
  | {
      readonly outcome: "noBizum";
      readonly version: SignatureVersion;
      readonly responseCode: "BIZ00009";
      readonly parameters: RtpCheckResponseParameters;
    }
  /** Any other BIZ five-digit response code. Bizum guide §4.1.2, pp.12–13. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/ */
  | {
      readonly outcome: "rejected";
      readonly version: SignatureVersion;
      readonly responseCode: string;
      readonly parameters: RtpCheckResponseParameters;
    }
  /** Validation, transport, or response verification failure. Bizum guide §4.1.2, pp.12–13. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/ */
  | { readonly outcome: "error"; readonly error: PaymentError };

/** Credential-on-file fields sent as Ds_Merchant_Cof_*. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/ */
export interface CofData {
  readonly ini?: "S" | "N";
  readonly txnid?: string;
  readonly type?: CofType;
}

/** Echo the DCC card currency and decimal amount exactly as offered; SIS0349 and SIS0350 reject mismatches. Manual "Transacciones con DCC", pp.29–31; Parámetros xlsx, hoja DS_MERCHANT_DCC. DCC requires activation by the acquiring entity. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/operativa-dcc/ */
export interface DccSelection {
  readonly currency: CurrencyCode;
  readonly amount: string;
}

/** Initial cardholder initiated tokenisation payment. CIT requires SCA under PSD2; supply EMV3DS or an applicable exemption. Manual "Petición de Tokenización (Pago por Referencia-Pago 1-Clic)", pp.49–50. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/tokenizacion-cit/ */
export interface TokenizationInput {
  readonly order: OrderId;
  readonly amount: AmountInCents;
  readonly currency?: CurrencyCode;
  readonly card: CardData;
  readonly cofType?: CofType;
  readonly description?: string;
  readonly merchantData?: string;
  readonly merchantUrl?: string;
  readonly consumerLanguage?: string;
  readonly titular?: string;
  readonly excepSca?: ScaExemption;
  readonly emv3ds?: Emv3ds;
}

/** Payment with a Redsys card reference. Grouped merchants require an acquiring-entity grouping. Manual "Petición de pago con Tokenización", p.50. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/tokenizacion-cit/ */
export interface TokenPaymentInput {
  readonly token: CardToken;
  readonly order: OrderId;
  readonly amount: AmountInCents;
  readonly currency?: CurrencyCode;
  readonly cof?: {
    readonly txnid?: string;
    readonly type?: CofType;
    readonly group?: string;
  };
  readonly description?: string;
  readonly merchantData?: string;
  readonly merchantUrl?: string;
  readonly urlOk?: string;
  readonly urlKo?: string;
  readonly titular?: string;
  readonly payMethods?: PayMethod;
  readonly consumerLanguage?: string;
  readonly excepSca?: ScaExemption;
  readonly emv3ds?: Emv3ds;
}

/** Cardholder-absent merchant-initiated payment. Supply a Redsys card reference or the initial CIT TID; SCA exemptions including MIT require acquiring-entity activation. One-click cardholder-present payments still require SCA and are not MIT (REST manual §9.2, p.38). The COF guide RS.TE.CEL.MAN.0022 v1.1 says COF_INI is unnecessary when requesting a reference and SIS manages it on successive operations, but does not reject it. The workbook row calls it mandatory for Visa/MC, so tokenize sends "S" and chargeMit sends "N" explicitly. The later live parameter table also adds type 15 to COF_INI/COF_TYPE beyond workbook v2.1's 0,1,7. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/ */
export interface MitPaymentInput {
  readonly order: OrderId;
  readonly amount: AmountInCents;
  readonly currency?: CurrencyCode;
  readonly token?: CardToken;
  readonly cof?: {
    readonly txnid?: string;
    readonly type?: CofType;
    readonly group?: string;
  };
  readonly description?: string;
  readonly merchantData?: string;
  readonly merchantUrl?: string;
  readonly titular?: string;
  readonly consumerLanguage?: string;
}

/** Outcome of a verified initial CIT tokenisation payment. Card-data return requires acquiring-entity configuration; never log the card reference. Manual "Petición de Tokenización (Pago por Referencia-Pago 1-Clic)", pp.49–50. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/tokenizacion-cit/ */
export type TokenizationResult =
  | {
      readonly outcome: "tokenized";
      readonly version: SignatureVersion;
      readonly token: CardToken;
      readonly transactionId?: string;
      readonly expiryDate?: string;
      readonly cardLast4?: string;
      readonly cardNumber?: string;
      readonly parameters: PaymentResponseParameters;
    }
  | {
      readonly outcome: "denied";
      readonly version: SignatureVersion;
      readonly responseCode: string;
      readonly parameters: PaymentResponseParameters;
    }
  | {
      readonly outcome: "challengeRequired";
      readonly version: SignatureVersion;
      readonly challenge: ThreeDSChallenge;
      readonly parameters: PaymentResponseParameters;
    }
  | { readonly outcome: "error"; readonly error: PaymentError };

/** English input mapped to a Ds_Merchant_* payment or preauthorisation request. Manual §3, pp.11–13; §6.5.3, pp.25–27. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autorizacion/ */
export interface PaymentInput {
  readonly order: OrderId;
  readonly amount: AmountInCents;
  readonly currency?: CurrencyCode;
  readonly description?: string;
  readonly merchantData?: string;
  readonly merchantUrl?: string;
  readonly urlOk?: string;
  readonly urlKo?: string;
  readonly titular?: string;
  readonly consumerLanguage?: string;
  readonly card?: CardData;
  readonly emv3ds?: Emv3ds;
  readonly excepSca?: ScaExemption;
  readonly payMethods?: PayMethod;
  /** Request PayPal shipping fields with "S" when true; false omits the field. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-otros-metodos-de-pago/otros-metodos-de-pago-paypal/ */
  readonly shippingAddressPyp?: boolean;
  readonly cof?: CofData;
  readonly dcc?: DccSelection;
  /** Only honoured by createPaymentRequest for the initial online travel agency authentication (type "7", Ds_Merchant_OTA="S"). Follow-up charges use type "0" with 3RI-OTA and prior authentication from the initial response. REST manual §9.3, p.39 withdraws the chapter pending brand specifications; confirm acquiring-entity enablement. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
  readonly ota?: boolean;
  /** Applies to payments and preauthorisations. `xpay`/`google` in Ds_Merchant_PayMethods only forces the hosted redirection screen and is not part of PayMethod. Apple Pay guide p.6; Google Pay guide p.7. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-otros-metodos-de-pago/otros-metodos-de-pago-google-pay/ */
  readonly xpay?: XPayData;
}

/** English input for confirmation, refund or cancellation Ds_Merchant_* fields. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/devolver-o-anular-un-pago/ */
export interface TransactionInput {
  readonly order: OrderId;
  readonly amount: AmountInCents;
  readonly currency?: CurrencyCode;
  readonly authorisationCode?: string;
  readonly transactionDate?: string;
  readonly merchantData?: string;
  /** Returned as `rts` by a partial confirmation; sent only when refunding that confirmation. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
  readonly rts?: string;
}

/** Partial confirmation of a preauthorisation, type 48. Multiple confirmations may total at most the preauthorised amount. Type 48 is in the live table but absent from REST manual v4.0.1 §10, p.49. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export interface PartialConfirmationInput extends TransactionInput {
  readonly authorisedAmount: AmountInCents;
}

/**
 * Delete a Redsys card reference with a fresh order id. Redsys rejects a repeated order id.
 * The card reference is secret. Never log the reference or the response.
 * The live table includes type 44, which REST manual v4.0.1 §10, p.49 omits.
 * https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/tokenizacion-cit/
 */
export interface ReferenceDeactivationInput {
  readonly order: OrderId;
  readonly token: CardToken;
}

/** Signed amount-free response to reference deletion. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/tokenizacion-cit/ */
export interface ReferenceDeactivationResponseParameters {
  readonly Ds_Order: OrderId;
  readonly Ds_Response: string;
  readonly Ds_MerchantCode: string;
  readonly Ds_Terminal?: string;
  readonly Ds_TransactionType?: string;
  readonly [field: string]: unknown;
}

/** Outcome of a verified type 44 reference deletion. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/tokenizacion-cit/ */
export type ReferenceDeactivationResult =
  | {
      readonly outcome: "deactivated";
      readonly version: SignatureVersion;
      readonly parameters: ReferenceDeactivationResponseParameters;
    }
  | {
      readonly outcome: "denied";
      readonly version: SignatureVersion;
      readonly responseCode: string;
      readonly parameters: ReferenceDeactivationResponseParameters;
    }
  | { readonly outcome: "error"; readonly error: PaymentError };

/** PayPal payment status values documented by Redsys; the response field also accepts unknown strings from the wire. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-otros-metodos-de-pago/otros-metodos-de-pago-paypal/ */
export type PayPalPaymentStatus =
  | "Completed"
  | "Denied"
  | "Expired"
  | "Failed"
  | "In-Progress"
  | "Partially-Refunded"
  | "Pending"
  | "Refunded"
  | "Reversed"
  | "Voided";

/** Card authentication input for iniciaPeticionREST. Manual §6.5.1, pp.23–24. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operacion-autenticacion/ */
export interface CardCheckInput {
  readonly order: OrderId;
  readonly amount: AmountInCents;
  readonly currency?: CurrencyCode;
  readonly card: CardData;
  readonly transactionType?: TransactionType;
  readonly emv3ds?: Emv3ds;
  readonly dcc?: boolean;
}

/** Decoded, signed Ds_* response parameters. Manual §3, pp.15–16. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export interface PaymentResponseParameters {
  readonly Ds_Order: OrderId;
  readonly Ds_Response: string;
  readonly Ds_Amount: string;
  readonly Ds_Currency: string;
  readonly Ds_MerchantCode: string;
  readonly Ds_Terminal?: string;
  readonly Ds_TransactionType?: string;
  readonly Ds_AuthorisationCode?: string;
  readonly Ds_SecurePayment?: string;
  readonly Ds_Card_Brand?: string;
  readonly Ds_Card_Country?: string;
  readonly Ds_Card_Type?: string;
  readonly Ds_CardNumber?: string;
  readonly Ds_MerchantData?: string;
  readonly Ds_EMV3DS?: Emv3ds;
  readonly Ds_Currency_DCC?: string;
  readonly Ds_Amount_DCC?: string;
  readonly Ds_CurrencyName_DCC?: string;
  readonly Ds_Markup_DCC?: string;
  readonly Ds_ExchangeRate_DCC?: string;
  readonly Ds_ExchangeRateBCE_DCC?: string;
  readonly Ds_PercentageOverBCE_DCC?: string;
  /** Bizum RTP fields. Bizum guide §4.1.2, pp.12–13; §4.2.2, pp.15–17; §9, pp.32–39. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/ */
  readonly Ds_RtpStatus?: string;
  readonly Ds_RtpResponse?: string;
  readonly Ds_RtpDescription?: string;
  readonly Ds_Bizum_CuentaTruncada?: string;
  readonly Ds_Bizum_MobileNumber?: string;
  readonly Ds_Bizum_IdOper?: string;
  readonly Ds_ProcessedPayMethod?: string;
  /** Signed partial-confirmation reference for a later type 3 refund. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
  readonly rts?: string;
  /** PayPal fields returned by the hosted payment screen. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-otros-metodos-de-pago/otros-metodos-de-pago-paypal/ */
  readonly PayPal_PayerId?: string;
  readonly PayPal_PayerMail?: string;
  readonly PayPal_Token?: string;
  readonly PayPal_TransactionId?: string;
  readonly PayPal_CountryCode?: string;
  readonly PayPal_PaymentStatus?: PayPalPaymentStatus | (string & {});
  /** Optional PayPal shipping fields. `ShipToSecondaryCit` is truncated as printed in the guide. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-otros-metodos-de-pago/otros-metodos-de-pago-paypal/ */
  readonly AddressStatus?: string;
  readonly ShipToName?: string;
  readonly ShipToSecondaryName?: string;
  readonly ShipToStreet?: string;
  readonly ShipToStreet2?: string;
  readonly ShipToSecondAddr1?: string;
  readonly ShipToSecondAddr2?: string;
  readonly ShipToCity?: string;
  readonly ShipToSecondaryCit?: string;
  readonly ShipToState?: string;
  readonly ShipToSecondaryState?: string;
  readonly ShipToZip?: string;
  readonly ShipToSecondaryZip?: string;
  readonly ShipToCountryCode?: string;
  readonly ShipToSecondaryCountryCode?: string;
  readonly ShipToPhoneNum?: string;
  readonly ShipToSecondaryPhoneNum?: string;
  readonly Ds_RtpBackupHtml?: string;
  readonly Ds_RtpBackupTemplate?: string;
  readonly [field: string]: unknown;
}

/** Result of a signed trataPeticionREST request, classified by Ds_Response. Manual §3, pp.15–16. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autorizacion/ */
export type PaymentResult =
  | {
      readonly outcome: "authorised";
      readonly version: SignatureVersion;
      readonly parameters: PaymentResponseParameters;
    }
  | {
      readonly outcome: "denied";
      readonly version: SignatureVersion;
      readonly responseCode: string;
      readonly parameters: PaymentResponseParameters;
    }
  /** Emitted only by processBizum: RTP initiation was accepted; the payment result arrives by notification. Bizum guide §4.2.2, pp.15–17. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/ */
  | {
      readonly outcome: "pending";
      readonly version: SignatureVersion;
      readonly parameters: PaymentResponseParameters;
    }
  | {
      readonly outcome: "challengeRequired";
      readonly version: SignatureVersion;
      readonly challenge: ThreeDSChallenge;
      readonly parameters: PaymentResponseParameters;
    }
  | { readonly outcome: "error"; readonly error: PaymentError };

/** Result of a signed iniciaPeticionREST card check. Manual §6.5.1, pp.23–24. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operacion-autenticacion/ */
export type CardCheckResult =
  | {
      readonly outcome: "ok";
      readonly version: SignatureVersion;
      readonly order: OrderId;
      readonly protocolVersion: string;
      readonly threeDSServerTransID: string;
      readonly threeDSMethodURL?: string;
      readonly psd2: boolean;
      readonly dcc?: DccInfo;
      readonly parameters: Record<string, unknown>;
    }
  | { readonly outcome: "error"; readonly error: PaymentError };

/** REST operations mapped to Ds_Merchant_TransactionType and iniciaPeticion. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
export interface RedsysClient {
  /** Signs payment fields, optionally for type "7" initial OTA authentication; defaults to type "0". REST manual §9.3, p.39. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
  createPaymentRequest(
    input: PaymentInput,
    options?: { endpoint?: string; transactionType?: TransactionType },
  ): Promise<PaymentRequest>;
  processPayment(input: PaymentInput): Promise<PaymentResult>;
  /**
   * Start Bizum Request to Pay (RTP). The acquiring entity must enable Bizum and the cardholder's bank must support RTP.
   * An accepted request is pending. Redsys delivers the payment outcome by notification.
   * For `outcome: "denied"` with `responseCode: "BIZ00233"`, use the `Ds_RtpBackupHtml` or
   * `Ds_RtpBackupTemplate` fields in `parameters` to continue with the mandatory TPV-managed
   * authentication backup before deciding the final payment outcome.
   * This method always sends transaction type "0". The double flow
   * using type "7" authentication and type "8" authorisation is outside this client method.
   * Bizum guide §2.2.1, p.9; §4, p.11; §4.2, pp.14–17; §9, pp.32–39.
   * https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/
   */
  processBizum(input: BizumInput): Promise<PaymentResult>;
  /** Check whether a Bizum user can use RTP before initiating payment. The signed response distinguishes RTP, Bizum redirect only, and no Bizum. Bizum guide §4.1, pp.11–13. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/ */
  checkRtpUser(input: RtpCheckInput): Promise<RtpCheckResult>;
  /** Request a Redsys-managed CIT reference during a card payment. CIT requires SCA under PSD2; card-data return needs acquiring-entity configuration. Manual "Petición de Tokenización (Pago por Referencia-Pago 1-Clic)", pp.49–50. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/tokenizacion-cit/ */
  tokenize(input: TokenizationInput): Promise<TokenizationResult>;
  /** Charge a validated card reference; grouped merchants require acquiring-entity setup. Manual "Petición de pago con Tokenización", p.50. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/tokenizacion-cit/ */
  chargeToken(input: TokenPaymentInput): Promise<PaymentResult>;
  /** Send a cardholder-absent MIT with direct payment and COF_INI="N"; acquiring-entity activation is required. REST manual §9.2, p.38. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autenticacion-reforzada-sca-y-normativa-psd2/ */
  chargeMit(input: MitPaymentInput): Promise<PaymentResult>;
  /**
   * Authorise an unauthenticated mail order or telephone order payment. Redsys returns
   * Ds_SecurePayment as "0". The merchant transcribes the card data within its PCI DSS scope.
   * The acquiring bank must enable manual operations on the TPV and the merchant settings
   * must allow card data capture.
   * A missing `card`, or a supplied `emv3ds`, returns a `malformed-parameters` error before any request is sent.
   *
   * Uses lowercase "moto" as listed in the parameter table. The guide's preauthorisation sample uses uppercase "MOTO" inconsistently.
   *
   * https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-moto/
   * https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/
   */
  processMotoPayment(input: PaymentInput): Promise<PaymentResult>;
  /** MOTO preauthorisation, type 1, with lowercase "moto". The guide's uppercase "MOTO" sample conflicts with the parameter table. Follow with ordinary `confirm` (type 2) without a MOTO flag: DIRECTPAYMENT does not allow type 2. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-moto/ */
  preauthorizeMoto(input: PaymentInput): Promise<PaymentResult>;
  preauthorize(input: PaymentInput): Promise<PaymentResult>;
  confirm(input: TransactionInput): Promise<PaymentResult>;
  /** Confirm part of a preauthorisation with type 48. Multiple partial confirmations may total at most the authorised amount; the signed `rts` is needed for a later refund. Type 48 is in the live table but absent from REST manual v4.0.1 §10, p.49. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
  confirmPartial(input: PartialConfirmationInput): Promise<PaymentResult>;
  refund(input: TransactionInput): Promise<PaymentResult>;
  cancel(input: TransactionInput): Promise<PaymentResult>;
  /** Cancel a refund within Redsys' 48-hour window, type 46. Type 46 is in the live table but absent from REST manual v4.0.1 §10, p.49. https://pagosonline.redsys.es/funcionalidades-anulaciones.html */
  cancelRefund(input: TransactionInput): Promise<PaymentResult>;
  /** Cancel a payment within Redsys' 48-hour window, type 45, using the original sale's order id. Cards answer 400/0400; a Bizum payment processed as a refund answers 900/0900 (Bizum guide RS.TE.CEL.MAN.0033 v2.6 §6.2, p.21). Type 45 is in the live table but absent from REST manual v4.0.1 §10, p.49. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/devolver-o-anular-un-pago/ */
  cancelPayment(input: TransactionInput): Promise<PaymentResult>;
  /** Cancel an authentication confirmation within Redsys' 48-hour window, type 47, using the same order number and terminal as the confirmation. The operative page examples cover only type 45; the live parameter table lists 47 among REST operations requiring DS_MERCHANT_AMOUNT and DS_MERCHANT_CURRENCY, so send the original confirmation's amount and currency. Type 47 is in the live table but absent from REST manual v4.0.1 §10, p.49. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/devolver-o-anular-un-pago/ */
  cancelAuthenticationConfirmation(input: TransactionInput): Promise<PaymentResult>;
  /** Confirm a type 7 card authentication (card validation), type 8, with the same order. The amount may be the same or lower and the confirmation is valid for up to 90 days (live table, "Confirmación Autenticación"). The type 7 request must carry the original amount for a later confirmation. The live response table groups confirmations under 900/0900; Redsys publishes no type-8 response example. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
  confirmAuthentication(input: TransactionInput): Promise<PaymentResult>;
  /** Deactivate a Redsys card reference, type 44, using a fresh order id; repeated ids are rejected. The request has no amount or currency. Type 44 is in the live table but absent from REST manual v4.0.1 §10, p.49. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/tokenizacion-cit/ */
  deactivateReference(input: ReferenceDeactivationInput): Promise<ReferenceDeactivationResult>;
  checkCard(input: CardCheckInput): Promise<CardCheckResult>;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function field(value: Record<string, unknown>, key: string): string {
  if (typeof value[key] !== "string") throw new InvalidResponseError(`Missing or invalid ${key}`);
  return value[key] as string;
}
function asError(cause: unknown): PaymentError {
  return cause instanceof PaymentError
    ? cause
    : new TransportError("transport", "Redsys request failed", { cause });
}

/** Classify a verified RTP initiation, never a final payment outcome. Bizum guide §4.2.2, pp.15–17. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/ */
function classifyBizum(response: {
  version: SignatureVersion;
  parameters: PaymentResponseParameters;
}): PaymentResult {
  const code = response.parameters.Ds_RtpResponse;
  if (typeof code !== "string" || !/^BIZ\d{5}$/.test(code))
    return {
      outcome: "error",
      error: new InvalidResponseError("Missing or invalid Ds_RtpResponse"),
    };
  if (code === "BIZ00000") return { outcome: "pending", ...response };
  return {
    outcome: "denied",
    version: response.version,
    responseCode: code,
    parameters: response.parameters,
  };
}

/** Create a client for signed Redsys REST operations. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
export function createRedsysClient(options: RedsysClientOptions): RedsysClient {
  const endpoints = REDSYS_REST_ENDPOINTS[options.environment ?? "production"];
  const processEndpoint = options.endpoint ?? endpoints.process;
  const initiateEndpoint = options.initiateEndpoint ?? endpoints.initiate;
  const rtpEndpoint = options.rtpEndpoint ?? endpoints.rtp;
  const checkRtpEndpoint = options.checkRtpEndpoint ?? endpoints.checkRtp;
  const version = options.signatureVersion ?? DEFAULT_SIGNATURE_VERSION;
  const transport = options.transport ?? createFetchTransport({ timeoutMs: options.timeoutMs });
  const base = (
    order: OrderId,
    amount: AmountInCents,
    type: TransactionType,
    currency?: CurrencyCode,
  ): MerchantParameters => ({
    Ds_Merchant_MerchantCode: options.merchantCode,
    Ds_Merchant_Terminal: options.terminal,
    Ds_Merchant_Order: order,
    Ds_Merchant_Amount: amount,
    Ds_Merchant_Currency: currency ?? options.currency ?? "978",
    Ds_Merchant_TransactionType: type,
    ...(options.merchantUrl ? { Ds_Merchant_MerchantURL: options.merchantUrl } : {}),
  });
  const paymentParameters = (input: PaymentInput, type: TransactionType): MerchantParameters => ({
    ...base(input.order, input.amount, type, input.currency),
    ...(input.merchantUrl || options.merchantUrl
      ? { Ds_Merchant_MerchantURL: input.merchantUrl || options.merchantUrl }
      : {}),
    Ds_Merchant_ProductDescription: input.description,
    Ds_Merchant_MerchantData: input.merchantData,
    Ds_Merchant_UrlOK: input.urlOk,
    Ds_Merchant_UrlKO: input.urlKo,
    Ds_Merchant_Titular: input.titular,
    Ds_Merchant_ConsumerLanguage: input.consumerLanguage,
    Ds_Merchant_Pan: input.card?.pan,
    Ds_Merchant_ExpiryDate: input.card?.expiryDate,
    Ds_Merchant_CVV2: input.card?.cvv2,
    Ds_Merchant_EMV3DS: input.emv3ds,
    Ds_Merchant_Excep_SCA: input.excepSca,
    Ds_Merchant_PayMethods: input.payMethods,
    Ds_Merchant_ShippingAddressPyp: input.shippingAddressPyp ? "S" : undefined,
    DS_XPAYDATA: input.xpay?.data,
    DS_XPAYORIGEN: input.xpay?.type,
    DS_XPAYTYPE: input.xpay ? (input.xpay.origin === "Android" ? "Google" : "Apple") : undefined,
    Ds_Merchant_Cof_Ini: input.cof?.ini,
    Ds_Merchant_Cof_Txnid: input.cof?.txnid,
    Ds_Merchant_Cof_Type: input.cof?.type,
    Ds_Merchant_DCC: input.dcc
      ? { monedaDCC: input.dcc.currency, importeDCC: input.dcc.amount }
      : undefined,
  });
  const transactionParameters = (
    input: TransactionInput,
    type: TransactionType,
  ): MerchantParameters => ({
    ...base(input.order, input.amount, type, input.currency),
    Ds_Merchant_AuthorisationCode: input.authorisationCode,
    Ds_Merchant_TransactionDate: input.transactionDate,
    Ds_Merchant_MerchantData: input.merchantData,
    Ds_Merchant_Rts: type === "3" ? input.rts : undefined,
  });
  const send = async (
    parameters: PaymentRequestParameters,
    endpoint: string,
  ): Promise<{ version: SignatureVersion; value: Record<string, unknown> }> => {
    const request = await createPaymentRequest(parameters, {
      merchantKey: options.merchantKey,
      version,
      endpoint,
    });
    let response: HttpResponse;
    try {
      response = await transport.send({
        url: request.url,
        method: request.method,
        headers: { ...request.headers },
        body: JSON.stringify(request.body),
      });
    } catch (cause) {
      throw asError(cause);
    }
    // HTTP errors precede signed envelope processing. Manual §3, pp.15–16.
    if (response.status < 200 || response.status >= 300)
      throw new TransportError("http-status", `Redsys HTTP ${response.status}`, {
        status: response.status,
      });
    let envelope: unknown;
    try {
      envelope = JSON.parse(response.body);
    } catch (cause) {
      throw new InvalidResponseError("REST response is not JSON", cause);
    }
    if (!record(envelope)) throw new InvalidResponseError("REST response is not an object");
    if (typeof envelope.errorCode === "string")
      throw new SisError(envelope.errorCode, response.status);
    const receivedVersion = field(envelope, "Ds_SignatureVersion");
    const encoded = field(envelope, "Ds_MerchantParameters");
    const signature = field(envelope, "Ds_Signature");
    if (!isSignatureVersion(receivedVersion))
      throw new InvalidResponseError("Unsupported response signature version");
    const decoded = decodeMerchantParameters(encoded);
    if (!decoded.ok) throw new InvalidResponseError("Invalid Ds_MerchantParameters", decoded.error);
    const order = field(decoded.value, "Ds_Order");
    let parsedOrder: OrderId;
    try {
      parsedOrder = parseOrderId(order);
    } catch (cause) {
      throw new InvalidResponseError("Invalid Ds_Order", cause);
    }
    const expected = await createSigner(receivedVersion, options.merchantKey).sign(
      encoded as MerchantParametersB64,
      parsedOrder,
    );
    const normalized = normalizeBase64(signature);
    if (normalized === null || !constantTimeEqual(normalized, normalizeBase64(expected) ?? ""))
      throw new ResponseSignatureError();
    return { version: receivedVersion, value: decoded.value };
  };
  const payment = async (
    parameters: MerchantParameters,
    endpoint = processEndpoint,
    bizum = false,
  ): Promise<PaymentResult> => {
    try {
      const response = await send(parameters, endpoint);
      const value = response.value;
      for (const key of ["Ds_Response", "Ds_Amount", "Ds_Currency", "Ds_MerchantCode"])
        field(value, key);
      const decoded = {
        ...value,
        Ds_Order: parseOrderId(field(value, "Ds_Order")),
      } as PaymentResponseParameters;
      if (bizum) return classifyBizum({ version: response.version, parameters: decoded });
      const emv = value.Ds_EMV3DS;
      if (
        record(emv) &&
        emv.threeDSInfo === "ChallengeRequest" &&
        typeof emv.acsURL === "string" &&
        typeof emv.creq === "string"
      ) {
        return {
          outcome: "challengeRequired",
          version: response.version,
          challenge: {
            acsURL: emv.acsURL,
            creq: emv.creq,
            protocolVersion: typeof emv.protocolVersion === "string" ? emv.protocolVersion : "",
            ...(typeof emv.threeDSServerTransID === "string"
              ? { threeDSServerTransID: emv.threeDSServerTransID }
              : {}),
          },
          parameters: decoded,
        };
      }
      const responseCode = decoded.Ds_Response;
      return isAuthorisedResponse(
        responseCode,
        typeof value.Ds_TransactionType === "string"
          ? value.Ds_TransactionType
          : parameters.Ds_Merchant_TransactionType,
      )
        ? { outcome: "authorised", version: response.version, parameters: decoded }
        : { outcome: "denied", version: response.version, responseCode, parameters: decoded };
    } catch (cause) {
      return {
        outcome: "error",
        error:
          cause instanceof PaymentError
            ? cause
            : new InvalidResponseError("Invalid payment response", cause),
      };
    }
  };
  const submitPayment = async (input: PaymentInput, type: "0" | "1"): Promise<PaymentResult> => {
    const threeDsError = validateThreeRi(input.emv3ds);
    if (threeDsError) return { outcome: "error", error: threeDsError };
    if (input.ota)
      return {
        outcome: "error",
        error: new PaymentError(
          "malformed-parameters",
          "OTA applies only to the initial type 7 authentication signed with createPaymentRequest",
        ),
      };
    if (input.xpay && !input.xpay.data.trim()) {
      return {
        outcome: "error",
        error: new PaymentError("malformed-parameters", "Wallet data is required"),
      };
    }
    return payment(paymentParameters(input, type));
  };
  const submitMoto = (input: PaymentInput, type: "0" | "1"): Promise<PaymentResult> => {
    const error = validateMoto(input);
    return error
      ? Promise.resolve({ outcome: "error", error })
      : payment({ ...paymentParameters(input, type), Ds_Merchant_DirectPayment: "moto" });
  };
  return {
    createPaymentRequest: (input, override) =>
      createPaymentRequest(
        {
          ...paymentParameters(input, override?.transactionType ?? "0"),
          Ds_Merchant_OTA: input.ota ? "S" : undefined,
        },
        {
          merchantKey: options.merchantKey,
          version,
          endpoint: override?.endpoint ?? processEndpoint,
        },
      ),
    processPayment: (input) => submitPayment(input, "0"),
    processBizum: (input) => {
      if (!/^\+?\d{5,15}$/.test(input.mobileNumber))
        return Promise.resolve({
          outcome: "error",
          error: new PaymentError(
            "malformed-parameters",
            "Bizum requires a mobile number with country prefix",
          ),
        });
      return payment(
        {
          ...base(input.order, input.amount, "0", input.currency),
          Ds_Merchant_PayMethods: "z",
          Ds_Merchant_Bizum_MobileNumber: input.mobileNumber,
          Ds_Merchant_MerchantURL: input.merchantUrl ?? options.merchantUrl,
          Ds_Merchant_ProductDescription: input.description,
          Ds_Merchant_MerchantData: input.merchantData,
          Ds_Merchant_Titular: input.titular,
          Ds_Merchant_ConsumerLanguage: input.consumerLanguage,
          Ds_Merchant_Excep_SCA: input.excepSca,
        },
        rtpEndpoint,
        true,
      );
    },
    async checkRtpUser(input): Promise<RtpCheckResult> {
      try {
        if (!/^\+?\d{5,15}$/.test(input.mobileNumber)) {
          throw new PaymentError(
            "malformed-parameters",
            "RTP check requires a mobile number with country prefix",
          );
        }
        if (input.cofTxnid !== undefined && !/^[a-zA-Z0-9]{1,15}$/.test(input.cofTxnid)) {
          throw new PaymentError(
            "malformed-parameters",
            "RTP check COF transaction id must be 1-15 alphanumeric characters",
          );
        }
        const parameters: RtpCheckRequestParameters = {
          Ds_Merchant_MerchantCode: options.merchantCode,
          Ds_Merchant_Terminal: options.terminal,
          Ds_Merchant_Order: input.order,
          Ds_Merchant_Bizum_MobileNumber: input.mobileNumber,
          Ds_Merchant_Amount: input.amount,
          Ds_Merchant_Currency: input.currency,
          Ds_Merchant_Cof_Txnid: input.cofTxnid,
          Ds_Merchant_Excep_SCA: input.excepSca,
        };
        const response = await send(parameters, checkRtpEndpoint);
        const value = response.value;
        if (value.Ds_RtpStatus !== "OK" && value.Ds_RtpStatus !== "KO") {
          throw new InvalidResponseError("Missing or invalid Ds_RtpStatus");
        }
        if (typeof value.Ds_RtpResponse !== "string" || !/^BIZ\d{5}$/.test(value.Ds_RtpResponse)) {
          throw new InvalidResponseError("Missing or invalid Ds_RtpResponse");
        }
        const code = value.Ds_RtpResponse;
        const decoded = {
          ...value,
          Ds_Order: parseOrderId(field(value, "Ds_Order")),
        } as RtpCheckResponseParameters;
        if (code === "BIZ00000") {
          return {
            outcome: value.Ds_RtpStatus === "OK" ? "rtpAvailable" : "bizumWithoutRtp",
            version: response.version,
            parameters: decoded,
          };
        }
        if (code === "BIZ00009") {
          return {
            outcome: "noBizum",
            version: response.version,
            responseCode: code,
            parameters: decoded,
          };
        }
        return {
          outcome: "rejected",
          version: response.version,
          responseCode: code,
          parameters: decoded,
        };
      } catch (cause) {
        return {
          outcome: "error",
          error:
            cause instanceof PaymentError
              ? cause
              : new InvalidResponseError("Invalid RTP check response", cause),
        };
      }
    },
    async tokenize(input) {
      if (!input.card)
        return {
          outcome: "error",
          error: new PaymentError("malformed-parameters", "Tokenisation requires card data"),
        };
      const result = await payment({
        ...paymentParameters(input, "0"),
        Ds_Merchant_Identifier: "REQUIRED",
        Ds_Merchant_Cof_Ini: "S",
        Ds_Merchant_Cof_Type: input.cofType,
      });
      if (result.outcome === "pending")
        return {
          outcome: "error",
          error: new InvalidResponseError("Unexpected pending payment response"),
        };
      if (result.outcome !== "authorised") return result;
      try {
        const reference = result.parameters.Ds_Merchant_Identifier;
        if (typeof reference !== "string")
          throw new InvalidResponseError("Missing Ds_Merchant_Identifier");
        const token = parseCardToken(reference);
        const parameters = result.parameters;
        return {
          outcome: "tokenized",
          version: result.version,
          token,
          parameters,
          ...(typeof parameters.Ds_Merchant_Cof_Txnid === "string"
            ? { transactionId: parameters.Ds_Merchant_Cof_Txnid }
            : {}),
          ...(typeof parameters.Ds_ExpiryDate === "string"
            ? { expiryDate: parameters.Ds_ExpiryDate }
            : {}),
          ...(typeof parameters.Ds_Card_Last4 === "string"
            ? { cardLast4: parameters.Ds_Card_Last4 }
            : {}),
          ...(typeof parameters.Ds_Card_Number === "string"
            ? { cardNumber: parameters.Ds_Card_Number }
            : {}),
        };
      } catch {
        return {
          outcome: "error",
          error: new InvalidResponseError("Invalid Ds_Merchant_Identifier"),
        };
      }
    },
    async chargeToken(input) {
      let token: CardToken;
      try {
        token = parseCardToken(input.token);
      } catch {
        return {
          outcome: "error",
          error: new PaymentError("malformed-parameters", "Invalid card reference"),
        };
      }
      const threeDsError = validateThreeRi(input.emv3ds);
      if (threeDsError) return { outcome: "error", error: threeDsError };
      return payment({
        ...paymentParameters(
          {
            order: input.order,
            amount: input.amount,
            currency: input.currency,
            description: input.description,
            merchantData: input.merchantData,
            merchantUrl: input.merchantUrl,
            urlOk: input.urlOk,
            urlKo: input.urlKo,
            titular: input.titular,
            payMethods: input.payMethods,
            consumerLanguage: input.consumerLanguage,
            excepSca: input.excepSca,
            emv3ds: input.emv3ds,
          },
          "0",
        ),
        Ds_Merchant_Identifier: token,
        Ds_Merchant_Cof_Txnid: input.cof?.txnid,
        Ds_Merchant_Cof_Type: input.cof?.type,
        Ds_Merchant_Group: input.cof?.group,
      });
    },
    async chargeMit(input) {
      let token: CardToken | undefined;
      if (input.token !== undefined) {
        try {
          token = parseCardToken(input.token);
        } catch {
          return {
            outcome: "error",
            error: new PaymentError("malformed-parameters", "Invalid card reference"),
          };
        }
      }
      if (!token && !input.cof?.txnid)
        return {
          outcome: "error",
          error: new PaymentError(
            "malformed-parameters",
            "MIT requires a card reference or a COF transaction id",
          ),
        };
      return payment({
        ...paymentParameters(input, "0"),
        Ds_Merchant_Identifier: token,
        Ds_Merchant_Excep_SCA: "MIT",
        Ds_Merchant_DirectPayment: "true",
        Ds_Merchant_Cof_Ini: "N",
        Ds_Merchant_Cof_Txnid: input.cof?.txnid,
        Ds_Merchant_Cof_Type: input.cof?.type,
        Ds_Merchant_Group: input.cof?.group,
      });
    },
    processMotoPayment: (input) => submitMoto(input, "0"),
    preauthorizeMoto: (input) => submitMoto(input, "1"),
    preauthorize: (input) => submitPayment(input, "1"),
    confirm: (input) => payment(transactionParameters(input, "2")),
    confirmPartial: (input) =>
      input.amount > input.authorisedAmount
        ? Promise.resolve({
            outcome: "error",
            error: new PaymentError(
              "malformed-parameters",
              "Partial confirmation cannot exceed the authorised amount",
            ),
          })
        : payment(transactionParameters(input, "48")),
    refund: (input) => payment(transactionParameters(input, "3")),
    cancel: (input) => payment(transactionParameters(input, "9")),
    cancelRefund: (input) => payment(transactionParameters(input, "46")),
    cancelPayment: (input) => payment(transactionParameters(input, "45")),
    cancelAuthenticationConfirmation: (input) => payment(transactionParameters(input, "47")),
    confirmAuthentication: (input) => payment(transactionParameters(input, "8")),
    async deactivateReference(input) {
      let token: CardToken;
      try {
        token = parseCardToken(input.token);
      } catch {
        return {
          outcome: "error",
          error: new PaymentError("malformed-parameters", "Invalid card reference"),
        };
      }
      try {
        const parameters: PaymentRequestParameters = {
          Ds_Merchant_MerchantCode: options.merchantCode,
          Ds_Merchant_Terminal: options.terminal,
          Ds_Merchant_Order: input.order,
          Ds_Merchant_Identifier: token,
          Ds_Merchant_TransactionType: "44",
        };
        const response = await send(parameters, processEndpoint);
        const value = response.value;
        const responseCode = field(value, "Ds_Response");
        field(value, "Ds_MerchantCode");
        const decoded = {
          ...value,
          Ds_Order: parseOrderId(field(value, "Ds_Order")),
        } as ReferenceDeactivationResponseParameters;
        return responseCode === "0000"
          ? { outcome: "deactivated", version: response.version, parameters: decoded }
          : { outcome: "denied", version: response.version, responseCode, parameters: decoded };
      } catch (cause) {
        return {
          outcome: "error",
          error:
            cause instanceof PaymentError
              ? new PaymentError(cause.code, "Reference deactivation failed")
              : new InvalidResponseError("Invalid reference deactivation response"),
        };
      }
    },
    async checkCard(input): Promise<CardCheckResult> {
      try {
        const parameters: MerchantParameters = {
          ...base(input.order, input.amount, input.transactionType ?? "0", input.currency),
          Ds_Merchant_Pan: input.card.pan,
          Ds_Merchant_ExpiryDate: input.card.expiryDate,
          Ds_Merchant_CVV2: input.card.cvv2,
          Ds_Merchant_EMV3DS: input.emv3ds ?? { threeDSInfo: "CardData" },
          Ds_Merchant_DCC: input.dcc ? "Y" : undefined,
        };
        const response = await send(parameters, initiateEndpoint);
        const value = response.value;
        const emv = value.Ds_EMV3DS;
        if (!record(emv)) throw new InvalidResponseError("Missing Ds_EMV3DS");
        const protocolVersion = field(emv, "protocolVersion");
        const threeDSServerTransID = field(emv, "threeDSServerTransID");
        const methodURL = emv.threeDSMethodURL;
        const dcc = toDccInfo(value.Ds_DCC);
        return {
          outcome: "ok",
          version: response.version,
          order: parseOrderId(field(value, "Ds_Order")),
          protocolVersion,
          threeDSServerTransID,
          ...(typeof methodURL === "string" ? { threeDSMethodURL: methodURL } : {}),
          psd2: value.Ds_Card_PSD2 === "Y",
          ...(dcc ? { dcc } : {}),
          parameters: value,
        };
      } catch (cause) {
        return {
          outcome: "error",
          error:
            cause instanceof PaymentError
              ? cause
              : new InvalidResponseError("Invalid card check response", cause),
        };
      }
    },
  };
}

function validateMoto(input: PaymentInput): PaymentError | undefined {
  if (!input.card)
    return new PaymentError("malformed-parameters", "MOTO payments require card data");
  if (input.emv3ds !== undefined)
    return new PaymentError("malformed-parameters", "MOTO payments do not accept EMV3DS");
}

function validateThreeRi(emv3ds?: Emv3ds): PaymentError | undefined {
  if (emv3ds?.threeDSInfo !== "3RI-Recurring" && emv3ds?.threeDSInfo !== "3RI-OTA") return;
  if (emv3ds.protocolVersion !== "2.2.0")
    return new PaymentError("malformed-parameters", "3RI requires EMV 3DS 2.2.0");
  if (
    !emv3ds.threeDSRequestorPriorAuthenticationInfo ||
    Object.keys(emv3ds.threeDSRequestorPriorAuthenticationInfo).length === 0
  )
    return new PaymentError(
      "malformed-parameters",
      "3RI requires prior authentication information",
    );
}
