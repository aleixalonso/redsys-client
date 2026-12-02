import { PaymentError } from "../errors";
import { decodeMerchantParameters, normalizeBase64 } from "../merchant/codec";
import { parseOrderId } from "../merchant/order";
import { constantTimeEqual } from "../signature/compare";
import { createSigner } from "../signature/signer";
import type { MerchantKey, MerchantParametersB64, SignatureVersion } from "../signature/types";
import type { NotificationParameters, NotificationResult } from "./result";

export interface NotificationEnvelope {
  readonly signatureVersion: string;
  readonly merchantParameters: string;
  readonly signature: string;
}

function isNotificationParameters(
  value: Record<string, unknown>,
): value is Record<string, string> & NotificationParameters {
  const required = [
    "Ds_Amount",
    "Ds_Order",
    "Ds_Response",
    "Ds_MerchantCode",
    "Ds_Currency",
    "Ds_TransactionType",
  ];
  return (
    required.every((key) => typeof value[key] === "string") &&
    Object.entries(value).every(
      ([key, entry]) => !key.startsWith("Ds_") || typeof entry === "string",
    )
  );
}

export function verifyNotification(
  envelope: NotificationEnvelope,
  merchantKey: MerchantKey,
): NotificationResult {
  if (
    envelope.signatureVersion !== "HMAC_SHA256_V1" &&
    envelope.signatureVersion !== "HMAC_SHA512_V2"
  ) {
    return { ok: false, reason: "unsupported-version", version: envelope.signatureVersion };
  }
  const version: SignatureVersion = envelope.signatureVersion;
  try {
    const decoded = decodeMerchantParameters(envelope.merchantParameters);
    if (!decoded.ok) return { ok: false, reason: "malformed", error: decoded.error };
    if (!isNotificationParameters(decoded.value)) {
      return {
        ok: false,
        reason: "malformed",
        error: new PaymentError(
          "malformed-parameters",
          "Notification fields are missing or invalid",
        ),
      };
    }
    const order = parseOrderId(decoded.value.Ds_Order);
    const received = normalizeBase64(envelope.signature);
    if (received === null) return { ok: false, reason: "invalid-signature" };
    // The posted parameter text is authenticated verbatim, including its original base64 alphabet and padding.
    const expected = createSigner(version, merchantKey).sign(
      envelope.merchantParameters as MerchantParametersB64,
      order,
    );
    const normalizedExpected = normalizeBase64(expected);
    if (normalizedExpected === null || !constantTimeEqual(received, normalizedExpected)) {
      return { ok: false, reason: "invalid-signature" };
    }
    return { ok: true, version, parameters: { ...decoded.value, Ds_Order: order } };
  } catch (cause) {
    return {
      ok: false,
      reason: "malformed",
      error: new PaymentError("malformed-parameters", "Notification could not be verified", {
        cause,
      }),
    };
  }
}
