import type { PaymentError } from "../errors";
import type { OrderId } from "../merchant/order";
import type { SignatureVersion } from "../signature/types";

/** NotificationResult for Redsys Ds_* wire fields. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
export type NotificationResult =
  | {
      readonly ok: true;
      readonly version: SignatureVersion;
      readonly parameters: NotificationParameters;
    }
  | { readonly ok: false; readonly reason: "invalid-signature" }
  | { readonly ok: false; readonly reason: "unsupported-version"; readonly version: string }
  | { readonly ok: false; readonly reason: "malformed"; readonly error: PaymentError };

/** NotificationParameters for Redsys Ds_* wire fields. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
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
