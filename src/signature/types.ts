import type { OrderId } from "../merchant/order";

export type SignatureVersion = "HMAC_SHA256_V1" | "HMAC_SHA512_V2";
declare const merchantKeyBrand: unique symbol;
export type MerchantKey = string & { readonly [merchantKeyBrand]: true };
declare const parametersBrand: unique symbol;
export type MerchantParametersB64 = string & { readonly [parametersBrand]: true };
declare const signatureBrand: unique symbol;
export type SignatureB64 = string & { readonly [signatureBrand]: true };

export interface Signer {
  readonly version: SignatureVersion;
  sign(parameters: MerchantParametersB64, order: OrderId): Promise<SignatureB64>;
}
