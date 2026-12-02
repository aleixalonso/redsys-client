import type { PaymentError } from "../errors";
import type { OrderId } from "../merchant/order";
import type { SignatureVersion } from "../signature/types";

/** Verification result for a signed Ds_Signature, Ds_MerchantParameters, and Ds_SignatureVersion notification. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
export type NotificationResult =
  | {
      readonly ok: true;
      readonly version: SignatureVersion;
      readonly outcome: "authorised" | "denied";
      readonly parameters: NotificationParameters;
    }
  | { readonly ok: false; readonly reason: "invalid-signature" }
  | { readonly ok: false; readonly reason: "unsupported-version"; readonly version: string }
  | { readonly ok: false; readonly reason: "malformed"; readonly error: PaymentError };

/** Decoded Ds_* fields from a verified notification. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
export interface NotificationParameters {
  readonly Ds_Amount: string;
  readonly Ds_Order: OrderId;
  readonly Ds_Response: string;
  readonly Ds_AuthorisationCode?: string;
  readonly Ds_MerchantCode: string;
  readonly Ds_Currency: string;
  readonly Ds_TransactionType: string;
  readonly [custom: `Ds_${string}`]: string | undefined;
}
