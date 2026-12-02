import { PaymentError } from "../errors";
import type { MerchantKey } from "../signature/types";
import type { NotificationResult } from "./result";
import { verifyNotification } from "./verify";

const requiredFields = ["Ds_SignatureVersion", "Ds_MerchantParameters", "Ds_Signature"] as const;

/**
 * Verify the application/x-www-form-urlencoded HTTP POST that Redsys sends to
 * Ds_Merchant_MerchantURL. Redsys posts exactly Ds_SignatureVersion, Ds_MerchantParameters,
 * and Ds_Signature. See redirection manual RS.TE.CEL.MAN.0039 v4.2, §7, pp.15–16
 * (https://pagosonline.redsys.es/download/1735).
 *
 * Pass a raw form body string, an already parsed URLSearchParams, or a field map of decoded values.
 * Raw strings are percent-decoded using browser form rules. A bare "+" in a signature becomes
 * a space and is rejected. When building a body by hand, percent-encode the fields with
 * URLSearchParams#toString().
 *
 * The three fields are case-sensitive and must each be a non-empty string. Extra fields are
 * ignored. The library rejects repeated required fields to prevent parameter pollution.
 * Redsys posts each required field once.
 *
 * verifyNotification handles signature verification, base64 normalisation, constant-time
 * comparison, and authorised or denied classification, just as in parseRestNotification.
 * The parser always resolves to a typed NotificationResult, including on failure.
 * It never throws or rejects.
 */
export async function parseRedirectNotification(
  body: string | URLSearchParams | Record<string, string>,
  merchantKey: MerchantKey,
): Promise<NotificationResult> {
  try {
    const fields = typeof body === "string" ? new URLSearchParams(body) : body;
    const values: Record<(typeof requiredFields)[number], string> = {
      Ds_SignatureVersion: "",
      Ds_MerchantParameters: "",
      Ds_Signature: "",
    };
    for (const field of requiredFields) {
      let value: unknown;
      if (fields instanceof URLSearchParams) {
        // A repeated field is rejected rather than taking the first: parameter pollution on a
        // payment endpoint. Library decision; Redsys posts each field once.
        const entries = fields.getAll(field);
        if (entries.length !== 1) {
          return {
            ok: false,
            reason: "malformed",
            error: new PaymentError("malformed-parameters", `Invalid ${field} field`),
          };
        }
        value = entries[0];
      } else {
        value = fields[field];
      }
      if (typeof value !== "string" || value.length === 0) {
        return {
          ok: false,
          reason: "malformed",
          error: new PaymentError("malformed-parameters", `Invalid ${field} field`),
        };
      }
      values[field] = value;
    }
    return await verifyNotification(
      {
        signatureVersion: values.Ds_SignatureVersion,
        merchantParameters: values.Ds_MerchantParameters,
        signature: values.Ds_Signature,
      },
      merchantKey,
    );
  } catch (cause) {
    return {
      ok: false,
      reason: "malformed",
      error: new PaymentError("malformed-parameters", "Redirection notification is malformed", {
        cause,
      }),
    };
  }
}
