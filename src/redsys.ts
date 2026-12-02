import { PaymentError } from "./errors";
import {
  decodeMerchantParameters,
  encodeMerchantParameters,
  normalizeBase64,
} from "./merchant/codec";
import { type OrderId, parseOrderId } from "./merchant/order";
import {
  type LegacyMerchantParameters,
  toAmountInCents,
  toWireParameters,
} from "./merchant/parameters";
import { constantTimeEqual } from "./signature/compare";
import { parseMerchantKey } from "./signature/key";
import { createSigner } from "./signature/signer";
import type { MerchantParametersB64 } from "./signature/types";

const DEFAULT_MERCHANT_PARAMETERS: LegacyMerchantParameters = {
  Ds_Merchant_MerchantCode: "",
  Ds_Merchant_Terminal: "",
  Ds_Merchant_TransactionType: "",
  Ds_Merchant_Amount: 0,
  Ds_Merchant_Currency: "",
  Ds_Merchant_Order: "",
  Ds_Merchant_MerchantURL: "",
};

/** @deprecated Use createRedirectRequest and verifyNotification. */
export class Redsys {
  private _merchantParameters: LegacyMerchantParameters;

  /** @deprecated Pass MerchantParameters to createRedirectRequest. */
  constructor(merchantParameters?: LegacyMerchantParameters) {
    this._merchantParameters = { ...DEFAULT_MERCHANT_PARAMETERS, ...merchantParameters };
  }

  /** @deprecated Pass MerchantParameters to createRedirectRequest. */
  public set merchantParameters(merchantParameters: LegacyMerchantParameters) {
    this._merchantParameters = merchantParameters;
  }

  /** @deprecated Pass MerchantParameters to createRedirectRequest. */
  public get merchantParameters(): LegacyMerchantParameters {
    return this._merchantParameters;
  }

  /** @deprecated Pass MerchantParameters to createRedirectRequest. */
  public setMerchantParameters(merchantParameters: LegacyMerchantParameters): this {
    this._merchantParameters = merchantParameters;
    return this;
  }

  /** @deprecated Use createRedirectRequest(...).fields.Ds_MerchantParameters. */
  public createMerchantParameters(): string {
    return encodeMerchantParameters(toWireParameters(this.merchantParameters));
  }

  /** @deprecated Use createRedirectRequest with version HMAC_SHA256_V1. */
  public async createMerchantSignature(secret: string): Promise<string> {
    const order = this.assertSignable();
    const encoded = encodeMerchantParameters(toWireParameters(this.merchantParameters));
    return await createSigner("HMAC_SHA256_V1", parseMerchantKey(secret)).sign(encoded, order);
  }

  /** @deprecated Use verifyNotification for received notifications. */
  public async createMerchantSignatureNotif(secret: string, params: string): Promise<string> {
    const decoded = decodeMerchantParameters(params);
    if (!decoded.ok) throw decoded.error;
    const { Ds_Order } = decoded.value;
    if (typeof Ds_Order !== "string") {
      throw new PaymentError("malformed-parameters", "Notification Ds_Order must be a string");
    }
    const order = parseOrderId(Ds_Order);
    return await createSigner("HMAC_SHA256_V1", parseMerchantKey(secret)).sign(
      params as MerchantParametersB64,
      order,
    );
  }

  /** @deprecated Use verifyNotification for received notifications. */
  public async isMerchantSignatureValid(
    received: string,
    secret: string,
    params: string,
  ): Promise<boolean> {
    try {
      const expected = await this.createMerchantSignatureNotif(secret, params);
      const normalizedReceived = normalizeBase64(received);
      const normalizedExpected = normalizeBase64(expected);
      return (
        normalizedReceived !== null &&
        normalizedExpected !== null &&
        constantTimeEqual(normalizedReceived, normalizedExpected)
      );
    } catch {
      return false;
    }
  }

  private assertSignable(): OrderId {
    toAmountInCents(this.merchantParameters.Ds_Merchant_Amount);
    return parseOrderId(this.merchantParameters.Ds_Merchant_Order);
  }
}
