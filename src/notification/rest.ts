import { PaymentError } from "../errors";
import type { MerchantKey } from "../signature/types";
import type { NotificationResult } from "./result";
import { verifyNotification } from "./verify";

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Parse a JSON or form POST carrying Ds_SignatureVersion, Ds_MerchantParameters, and Ds_Signature, then verify it. Manual §3, pp.15–16. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
export async function parseRestNotification(
  body: string | Record<string, unknown>,
  merchantKey: MerchantKey,
): Promise<NotificationResult> {
  try {
    let value: unknown = body;
    if (typeof body === "string") {
      const trimmed = body.trim();
      if (
        trimmed.startsWith("{") ||
        trimmed.startsWith("[") ||
        trimmed.startsWith('"') ||
        trimmed === "null" ||
        trimmed === "true" ||
        trimmed === "false" ||
        /^-?\d/.test(trimmed)
      ) {
        value = JSON.parse(trimmed);
      } else if (trimmed.includes("=")) {
        value = Object.fromEntries(new URLSearchParams(trimmed));
      } else {
        throw new Error("Notification body must be JSON or form encoded");
      }
    }
    if (!record(value)) throw new Error("Notification body must be an object");
    if (
      typeof value.Ds_SignatureVersion !== "string" ||
      typeof value.Ds_MerchantParameters !== "string" ||
      typeof value.Ds_Signature !== "string"
    ) {
      return {
        ok: false,
        reason: "malformed",
        error: new PaymentError("malformed-parameters", "REST notification envelope is malformed"),
      };
    }
    return await verifyNotification(
      {
        signatureVersion: value.Ds_SignatureVersion,
        merchantParameters: value.Ds_MerchantParameters,
        signature: value.Ds_Signature,
      },
      merchantKey,
    );
  } catch (cause) {
    return {
      ok: false,
      reason: "malformed",
      error: new PaymentError("malformed-parameters", "REST notification is malformed", { cause }),
    };
  }
}
