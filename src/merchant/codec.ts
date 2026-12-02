import { PaymentError } from "../errors";
import type { MerchantParametersB64 } from "../signature/types";

/** Encode UTF-8 as unpadded base64url for Ds_MerchantParameters. Manual §3, pp.11–13; the developer site clarifies the manual's ambiguous "Base 64" wording. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export function toBase64Url(value: string): string {
  return bytesToBase64(new TextEncoder().encode(value))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** Encode raw bytes as standard base64, including padding. Manual §3, pp.11–13. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Decode standard or URL-safe base64, with or without padding. Manual §3, pp.11–13. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export function base64ToBytes(input: string): Uint8Array {
  const normalized = normalizeBase64(input);
  if (normalized === null) throw new Error("Invalid base64 alphabet or padding");
  const binary = atob(normalized.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

/** Convert standard base64 characters to the URL-safe alphabet without padding. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export function fromBase64(base64: string): string {
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Validate and normalise a received Ds_MerchantParameters or Ds_Signature base64 value. Manual §3, pp.12–13. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export function normalizeBase64(input: string): string | null {
  if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(input)) return null;
  const unpadded = input.replace(/=+$/, "");
  if (unpadded.length % 4 === 1) return null;
  if (input.length !== unpadded.length) {
    const padding = (4 - (unpadded.length % 4)) % 4;
    if (input.length % 4 !== 0 || input.length - unpadded.length !== padding) return null;
  }
  try {
    const binary = atob(unpadded.replace(/-/g, "+").replace(/_/g, "/"));
    if (btoa(binary).replace(/=+$/, "") !== unpadded.replace(/-/g, "+").replace(/_/g, "/"))
      return null;
    return fromBase64(btoa(binary));
  } catch {
    return null;
  }
}

/** Encode the JSON object sent as Ds_MerchantParameters. Manual §3, pp.11–13. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export function encodeMerchantParameters(value: Record<string, unknown>): MerchantParametersB64 {
  return toBase64Url(JSON.stringify(value)) as MerchantParametersB64;
}

/** Parsed Ds_MerchantParameters or a typed decoding failure. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export type DecodeResult =
  | { readonly ok: true; readonly value: Record<string, unknown> }
  | { readonly ok: false; readonly error: PaymentError };

/** Decode received Ds_MerchantParameters from either base64 alphabet. Manual §3, pp.12–13. https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/ */
export function decodeMerchantParameters(encoded: string): DecodeResult {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(base64ToBytes(encoded));
    const value: unknown = JSON.parse(text.startsWith("%") ? decodeURIComponent(text) : text);
    if (typeof value !== "object" || value === null || Array.isArray(value))
      throw new Error("Merchant parameters must be a JSON object");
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
