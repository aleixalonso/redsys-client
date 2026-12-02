import { PaymentError } from "../errors";
import type { MerchantParametersB64 } from "../signature/types";

export function toBase64Url(text: string): string {
  return Buffer.from(text, "utf8").toString("base64url");
}

export function fromBase64(base64: string): string {
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function normalizeBase64(input: string): string | null {
  if (!/^(?:[A-Za-z0-9+/_-]*)(?:={0,2})$/.test(input)) return null;
  const unpadded = input.replace(/=+$/, "");
  if (unpadded.length % 4 === 1) return null;
  if (input.length !== unpadded.length) {
    const requiredPadding = (4 - (unpadded.length % 4)) % 4;
    if (input.length % 4 !== 0 || input.length - unpadded.length !== requiredPadding) return null;
  }
  const normalized = unpadded.replace(/-/g, "+").replace(/_/g, "/");
  const decoded = Buffer.from(normalized, "base64");
  if (decoded.toString("base64").replace(/=+$/, "") !== normalized) return null;
  return decoded.toString("base64url");
}

export function encodeMerchantParameters(value: Record<string, unknown>): MerchantParametersB64 {
  return toBase64Url(JSON.stringify(value)) as MerchantParametersB64;
}

export type DecodeResult =
  | { readonly ok: true; readonly value: Record<string, unknown> }
  | { readonly ok: false; readonly error: PaymentError };

export function decodeMerchantParameters(encoded: string): DecodeResult {
  try {
    const normalized = normalizeBase64(encoded);
    if (normalized === null) throw new Error("Invalid base64 alphabet or padding");
    const value: unknown = JSON.parse(Buffer.from(normalized, "base64url").toString("utf8"));
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error("Merchant parameters must be a JSON object");
    }
    return { ok: true, value: value as Record<string, unknown> };
  } catch (cause) {
    return {
      ok: false,
      error: new PaymentError(
        "malformed-parameters",
        "Merchant parameters must be base64-encoded JSON object",
        { cause },
      ),
    };
  }
}
