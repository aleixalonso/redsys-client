import { PaymentError } from "../errors";
import type { OrderId } from "./order";

declare const centsBrand: unique symbol;
export type AmountInCents = number & { readonly [centsBrand]: true };
export type TransactionType = string;
export type CurrencyCode = string;
/** SIS-defined SCA exemption code. */
export type ScaExemption = string;
/** SIS-defined credential-on-file type code. */
export type CofType = string;

export interface CardData {
  readonly Ds_Merchant_Pan: string;
  readonly Ds_Merchant_ExpiryDate: string;
  readonly Ds_Merchant_CVV2: string;
}

export interface Emv3dsData {
  readonly threeDSInfo: "ChallengeRequest" | "ChallengeResponse" | "AuthenticationData";
  readonly protocolVersion?: string;
  readonly browserAcceptHeader?: string;
  readonly browserUserAgent?: string;
  readonly browserJavaEnabled?: boolean;
  readonly browserJavascriptEnabled?: boolean;
  readonly browserLanguage?: string;
  readonly browserColorDepth?: string;
  readonly browserScreenHeight?: string;
  readonly browserScreenWidth?: string;
  readonly browserTZ?: string;
  readonly notificationURL?: string;
  readonly threeDSServerTransID?: string;
  readonly threeDSMethodURL?: string;
}

export interface MerchantParameters extends Partial<CardData> {
  readonly Ds_Merchant_MerchantCode: string;
  readonly Ds_Merchant_Terminal: string;
  readonly Ds_Merchant_TransactionType: TransactionType;
  readonly Ds_Merchant_Amount: AmountInCents;
  readonly Ds_Merchant_Currency: CurrencyCode;
  readonly Ds_Merchant_Order: OrderId;
  readonly Ds_Merchant_MerchantURL: string;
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
  readonly Ds_Merchant_Group?: string;
  readonly Ds_Merchant_DirectPayment?: "true" | "false";
  readonly Ds_Merchant_PayMethods?: "z";
  readonly Ds_Merchant_Excep_SCA?: ScaExemption;
  readonly Ds_Merchant_Cof_Ini?: "S" | "N";
  readonly Ds_Merchant_Cof_Txnid?: string;
  readonly Ds_Merchant_Cof_Type?: CofType;
  readonly Ds_Merchant_EMV3DS?: Emv3dsData;
}

// Preserves the 1.x request fields without brands for the deprecated façade. Remove it with the façade.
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

export function toAmountInCents(value: number): AmountInCents {
  if (!Number.isInteger(value) || value < 0 || value > 999_999_999_999) {
    throw new PaymentError(
      "invalid-amount",
      "Amount must be an integer from 0 to 999999999999 cents",
    );
  }
  return value as AmountInCents;
}

export function toWireParameters(
  params: MerchantParameters | LegacyMerchantParameters,
): Record<string, unknown> {
  const wire: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    wire[key] =
      key === "Ds_Merchant_Amount" || key === "Ds_Merchant_SumTotal" ? String(value) : value;
  }
  return wire;
}
