import { PaymentError } from "../errors";
import type { OrderId } from "./order";

declare const centsBrand: unique symbol;
/** Branded cents serialised as Ds_Merchant_Amount. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export type AmountInCents = number & { readonly [centsBrand]: true };
/** Allowed Ds_Merchant_TransactionType codes. Types 44, 45, 46, 47 and 48 appear in the live parameter table, but not REST manual v4.0.1 §10, p.49. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export type TransactionType =
  | "0"
  | "1"
  | "2"
  | "3"
  | "7"
  | "8"
  | "9"
  | "15"
  | "17"
  | "34"
  | "37"
  | "44"
  | "45"
  | "46"
  | "47"
  | "48";
/** Three-digit ISO-4217 code sent as Ds_Merchant_Currency (manual §4; Parámetros xlsx, hoja Monedas). https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export type CurrencyCode = string;
/** Ds_Merchant_Excep_SCA codes LWV, TRA, MIT, COR, and ATD (manual §9, pp.35–36). https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autenticacion-reforzada-sca-y-normativa-psd2/ */
export type ScaExemption = "LWV" | "TRA" | "MIT" | "COR" | "ATD";
/** Closed COF type set I/R/H/E/D/M/N/C (installments, recurring, reauthorization, resubmission, delayed, incremental, no show, other); this tightens the former string type. Workbook Parámetros de Entrada row 6 and COF guide RS.TE.CEL.MAN.0022 v1.1. The guide says COF_INI can be omitted for Identifier="REQUIRED" and SIS manages it on successive operations without rejecting a supplied value; the workbook calls it mandatory for Visa/MC, so this client explicitly sends "S" for tokenize and "N" for chargeMit. The live table is a later edition and adds type 15 for COF_INI/COF_TYPE beyond workbook v2.1's 0,1,7. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export type CofType = "I" | "R" | "H" | "E" | "D" | "M" | "N" | "C";

/** PAN, expiry date, and CVV2 sent as Ds_Merchant_Pan, Ds_Merchant_ExpiryDate, and Ds_Merchant_CVV2. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export interface CardData {
  readonly Ds_Merchant_Pan: string;
  readonly Ds_Merchant_ExpiryDate: string;
  readonly Ds_Merchant_CVV2: string;
}

/** EMV 3DS v2.1.0 accepts 01–06 (`^(0[1-6]|[89][0-9])$`), and v2.2.0 widens the pattern to `^(0[1-7]|[89][0-9])$` without assigning a meaning to 07 in its value table. The codes are 01 payment, 02 recurring, 03 instalment, 04 add card, 05 maintain card, and 06 cardholder verification as part of EMV token ID&V (EMV 3DS v2.1.0/v2.2.0, AReq threeDSRequestorAuthenticationInd). https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export type ThreeDSRequestorAuthenticationInd = "01" | "02" | "03" | "04" | "05" | "06" | "07";

/** Prior authentication data for 3RI; methods 01 ACS frictionless, 02 ACS challenge, 03 AVS, 04 other issuer method. EMV 3DS v2.1.0/v2.2.0, AReq threeDSRequestorPriorAuthenticationInfo. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export interface ThreeDSRequestorPriorAuthenticationInfo {
  /** Maximum 2048 characters. */
  readonly threeDSReqPriorAuthData?: string;
  readonly threeDSReqPriorAuthMethod?: "01" | "02" | "03" | "04";
  /** UTC YYYYMMDDHHMM. */
  readonly threeDSReqPriorAuthTimestamp?: string;
  /** ACS transaction id, maximum 36 characters. */
  readonly threeDSReqPriorRef?: string;
}

/** Requestor authentication data from workbook sheet threeDSRequestorAuthenticationInfo; methods 01–06, with 07–79 and 80–99 reserved. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export interface ThreeDSRequestorAuthenticationInfo {
  /** Maximum 2048 characters. */
  readonly threeDSReqAuthData?: string;
  readonly threeDSReqAuthMethod?: "01" | "02" | "03" | "04" | "05" | "06";
  /** UTC YYYYMMDDHHMM. */
  readonly threeDSReqAuthTimestamp?: string;
}

/** EMV3DS request object sent in Ds_Merchant_EMV3DS. REST manual §9.3, p.39 temporarily withdraws its 3RI/OTA chapter pending brand specifications; the parameter table and SIS0655–SIS0661 still define these fields, which are typed and checked here without claiming broader gateway support. Manual §6.5.1–6.5.5, pp.23–29. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autenticacion-reforzada-sca-y-normativa-psd2/ */
export interface Emv3ds {
  readonly threeDSInfo:
    | "CardData"
    | "AuthenticationData"
    | "ChallengeResponse"
    | "CardConfiguration"
    | "3RI-Recurring"
    | "3RI-OTA";
  readonly protocolVersion?: string;
  readonly threeDSServerTransID?: string;
  readonly threeDSCompInd?: "Y" | "N" | "U";
  readonly threeDSMethodURL?: string;
  readonly notificationURL?: string;
  readonly acsURL?: string;
  readonly creq?: string;
  readonly cres?: string;
  readonly challengeWindowSize?: "01" | "02" | "03" | "04" | "05";
  readonly browserAcceptHeader?: string;
  readonly browserUserAgent?: string;
  readonly browserJavaEnabled?: boolean;
  readonly browserJavascriptEnabled?: boolean;
  readonly browserLanguage?: string;
  readonly browserColorDepth?: string;
  readonly browserScreenHeight?: string;
  readonly browserScreenWidth?: string;
  readonly browserTZ?: string;
  readonly browserIP?: string;
  readonly acctID?: string;
  readonly acctInfo?: Record<string, unknown>;
  readonly merchantRiskIndicator?: Record<string, unknown>;
  readonly threeDSRequestorAuthenticationInd?: ThreeDSRequestorAuthenticationInd;
  readonly threeDSRequestorPriorAuthenticationInfo?: ThreeDSRequestorPriorAuthenticationInfo;
  readonly threeDSRequestorAuthenticationInfo?: ThreeDSRequestorAuthenticationInfo;
  readonly [key: string]: unknown;
}

/** @deprecated Use Emv3ds for Ds_Merchant_EMV3DS. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autenticacion-reforzada-sca-y-normativa-psd2/ */
export type Emv3dsData = Emv3ds;

/** Fields encoded inside Ds_MerchantParameters for a payment request. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export interface MerchantParameters extends Partial<CardData> {
  readonly Ds_Merchant_MerchantCode: string;
  readonly Ds_Merchant_Terminal: string;
  readonly Ds_Merchant_TransactionType: TransactionType;
  readonly Ds_Merchant_Amount: AmountInCents;
  readonly Ds_Merchant_Currency: CurrencyCode;
  readonly Ds_Merchant_Order: OrderId;
  /** Operation id from Redsys-hosted inSite iframes. Manual Integración inSite §8.1, p.21. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-insite/ */
  readonly Ds_Merchant_IdOper?: string;
  readonly Ds_Merchant_MerchantURL?: string;
  readonly Ds_Merchant_UrlOK?: string;
  readonly Ds_Merchant_UrlKO?: string;
  readonly Ds_Merchant_ProductDescription?: string;
  readonly Ds_Merchant_Titular?: string;
  readonly Ds_Merchant_MerchantName?: string;
  readonly Ds_Merchant_ConsumerLanguage?: string;
  readonly Ds_Merchant_MerchantData?: string;
  readonly Ds_Merchant_SumTotal?: AmountInCents;
  readonly Ds_Merchant_DateFrecuency?: number;
  readonly Ds_Merchant_ChargeExpiryDate?: string;
  readonly Ds_Merchant_AuthorisationCode?: string;
  readonly Ds_Merchant_TransactionDate?: string;
  readonly Ds_Merchant_Identifier?: string;
  /** Required when refunding a partial confirmation (type 3). https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
  readonly Ds_Merchant_Rts?: string;
  readonly Ds_Merchant_Group?: string;
  /** "Y" requests a DCC offer during iniciaPeticion; the object echoes the selected offer during payment. The workbook types DS_MERCHANT_DCC as JSON for type 0, including the Y/N request form. Manual "Transacciones con DCC", pp.29–31; Parámetros xlsx, hoja DS_MERCHANT_DCC. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/operativa-dcc/ */
  readonly Ds_Merchant_DCC?:
    | "Y"
    | "N"
    | { readonly monedaDCC: CurrencyCode; readonly importeDCC: string };
  /** Use "true" to request an unauthenticated operation, "false" to disable direct payment, or "moto" to identify a MOTO payment. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-moto/ */
  readonly Ds_Merchant_DirectPayment?: "true" | "false" | "moto";
  readonly Ds_Merchant_PayMethods?: "z" | "p" | "C";
  /** "S" requests a PayPal shipping address. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-otros-metodos-de-pago/otros-metodos-de-pago-paypal/ */
  readonly Ds_Merchant_ShippingAddressPyp?: "S" | "N";
  /** Bizum RTP payer number. The library uses Ds_Merchant_* casing for JSON parameters. Bizum guide §4.2.1, pp.14–15. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/operativa-bizum/ */
  readonly Ds_Merchant_Bizum_MobileNumber?: string;
  /** Bizum operation id from the BIZ00233 response (Ds_Bizum_IdOper), used by the RTP backup redirect. Bizum guide §9.1, pp.34–35. */
  readonly Ds_Merchant_Bizum_IdOper?: string;
  /** Uppercase DS_XPAY* spelling follows both wallet guides. Apple Pay guide §3.2.4, p.21; Google Pay guide p.9. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-otros-metodos-de-pago/otros-metodos-de-pago-google-pay/ */
  readonly DS_XPAYDATA?: string;
  readonly DS_XPAYORIGEN?: "WEB" | "InApp";
  readonly DS_XPAYTYPE?: "Apple" | "Google";
  readonly Ds_Merchant_Excep_SCA?: ScaExemption;
  readonly Ds_Merchant_Cof_Ini?: "S" | "N";
  readonly Ds_Merchant_Cof_Txnid?: string;
  readonly Ds_Merchant_Cof_Type?: CofType;
  readonly Ds_Merchant_EMV3DS?: Emv3dsData;
  /** Initial Autenticación de Viajes Online request, type "7", value "S"; absent on follow-up type "0" 3RI-OTA charges. Live parameter table, "Petición inicial de OTA (Marzo 2020)"; absent from workbook. REST manual §9.3, p.39 temporarily withdraws the chapter pending brand specifications. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
  readonly Ds_Merchant_OTA?: "S";
}

/** Amount-optional fields for the signed Bizum RTP availability consultation. Exemption consultation sends "Y" on the same wire key used by payment exemptions. Bizum guide §4.1.1, pp.11–12; §4.1.2, p.13. */
export interface RtpCheckRequestParameters {
  readonly Ds_Merchant_MerchantCode: string;
  readonly Ds_Merchant_Terminal: string;
  readonly Ds_Merchant_Order: OrderId;
  readonly Ds_Merchant_Bizum_MobileNumber: string;
  readonly Ds_Merchant_Amount?: AmountInCents;
  readonly Ds_Merchant_Currency?: CurrencyCode;
  readonly Ds_Merchant_Cof_Txnid?: string;
  readonly Ds_Merchant_Excep_SCA?: "Y";
}

/** Amount-free operation fields for deleting a Redsys card reference (type 44). The live table defines type 44; REST manual v4.0.1 §10, p.49 does not list it. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/tokenizacion-cit/ */
export type MerchantOperationParameters = Omit<
  MerchantParameters,
  "Ds_Merchant_Amount" | "Ds_Merchant_Currency"
>;

/** Parameters accepted by createPaymentRequest for a complete payment, an amount-free type 44 reference deletion, or an RTP availability consultation. Bizum guide §4.1.1, pp.11–12. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export type PaymentRequestParameters =
  | MerchantParameters
  | (MerchantOperationParameters & { readonly Ds_Merchant_TransactionType: "44" })
  | RtpCheckRequestParameters;

// Preserves the 1.x request fields without brands for the deprecated façade. Remove it with the façade.
/** Legacy unbranded Ds_Merchant_* input fields for the Redsys façade. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export interface LegacyMerchantParameters {
  Ds_Merchant_MerchantCode: string;
  Ds_Merchant_Terminal: string;
  Ds_Merchant_TransactionType: string;
  Ds_Merchant_Amount: number;
  Ds_Merchant_Currency: string;
  Ds_Merchant_Order: string;
  Ds_Merchant_MerchantURL: string;
  Ds_Merchant_ProductDescription?: string;
  Ds_Merchant_Titular?: string;
  Ds_Merchant_UrlOK?: string;
  Ds_Merchant_UrlKO?: string;
  Ds_Merchant_MerchantName?: string;
  Ds_Merchant_ConsumerLanguage?: string;
  Ds_Merchant_SumTotal?: number;
  Ds_Merchant_MerchantData?: string;
  Ds_Merchant_DateFrecuency?: number;
  Ds_Merchant_ChargeExpiryDate?: string;
  Ds_Merchant_AuthorisationCode?: string;
  Ds_Merchant_TransactionDate?: string;
  Ds_Merchant_Identifier?: string;
  Ds_Merchant_Group?: string;
  Ds_Merchant_DirectPayment?: string;
  Ds_Merchant_Pan?: string;
  Ds_Merchant_ExpiryDate?: string;
  Ds_Merchant_CVV2?: string;
}

/** Validate an amount before serialising it as Ds_Merchant_Amount. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export function toAmountInCents(value: number): AmountInCents {
  if (!Number.isInteger(value) || value < 0 || value > 999_999_999_999) {
    throw new PaymentError(
      "invalid-amount",
      "Amount must be an integer from 0 to 999999999999 cents",
    );
  }
  return value as AmountInCents;
}

/** Convert Ds_Merchant_Amount and Ds_Merchant_SumTotal to wire strings and omit empty Ds_Merchant_MerchantURL. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export function toWireParameters(
  params:
    | MerchantParameters
    | MerchantOperationParameters
    | RtpCheckRequestParameters
    | LegacyMerchantParameters,
): Record<string, unknown> {
  const wire: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || (key === "Ds_Merchant_MerchantURL" && value === "")) continue;
    wire[key] =
      key === "Ds_Merchant_Amount" || key === "Ds_Merchant_SumTotal" ? String(value) : value;
  }
  return wire;
}
