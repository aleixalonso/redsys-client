import { PaymentError } from "../errors";
import { base64ToBytes, toBase64Url } from "../merchant/codec";

/** ACS acsURL and creq returned in Ds_EMV3DS for challenge POST. Manual §6.5.4, p.27. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autenticacion-reforzada-sca-y-normativa-psd2/ */
export interface ThreeDSChallenge {
  readonly acsURL: string;
  readonly creq: string;
  readonly protocolVersion: string;
  readonly threeDSServerTransID?: string;
}

/** POST form carrying the threeDSMethodData or creq field to the issuer. Manual §6.5.2, p.24; §6.5.4, p.27. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autenticacion-reforzada-sca-y-normativa-psd2/ */
export interface ThreeDSForm {
  readonly action: string;
  readonly method: "POST";
  readonly fields: Readonly<Record<string, string>>;
  readonly enctype: "application/x-www-form-urlencoded";
}

/** Encode threeDSServerTransID and threeDSMethodNotificationURL as the threeDSMethodData form field. Manual §6.5.2, p.24. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autenticacion-reforzada-sca-y-normativa-psd2/ */
export function createThreeDSMethodForm(input: {
  threeDSMethodURL: string;
  threeDSServerTransID: string;
  threeDSMethodNotificationURL: string;
}): ThreeDSForm {
  return {
    action: input.threeDSMethodURL,
    method: "POST",
    enctype: "application/x-www-form-urlencoded",
    fields: {
      threeDSMethodData: toBase64Url(
        JSON.stringify({
          threeDSServerTransID: input.threeDSServerTransID,
          threeDSMethodNotificationURL: input.threeDSMethodNotificationURL,
        }),
      ),
    },
  };
}

/** Post the creq field to the challenge acsURL. Manual §6.5.4, p.27. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autenticacion-reforzada-sca-y-normativa-psd2/ */
export function createChallengeForm(challenge: ThreeDSChallenge): ThreeDSForm {
  return {
    action: challenge.acsURL,
    method: "POST",
    enctype: "application/x-www-form-urlencoded",
    fields: { creq: challenge.creq },
  };
}

/** Decoded threeDSMethodData fields and the threeDSCompInd value for authorisation. Manual §6.5.2, p.24. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autenticacion-reforzada-sca-y-normativa-psd2/ */
export interface ThreeDSMethodNotification {
  readonly threeDSServerTransID?: string;
  readonly threeDSMethodCompletion: "Y" | "N" | "U" | "unknown";
}

/** Decoded cres fields retained alongside the verbatim cres for the second trataPeticion. Manual §6.5.4–6.5.5, pp.27–29. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autenticacion-reforzada-sca-y-normativa-psd2/ */
export interface ChallengeNotification {
  readonly threeDSServerTransID?: string;
  readonly acsTransID?: string;
  readonly transStatus: string;
  readonly cres: string;
  readonly messageVersion?: string;
}

type ParseResult<T> = { ok: true; value: T } | { ok: false; error: PaymentError };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function optionalString(value: Record<string, unknown>, key: string): string | undefined {
  const field = value[key];
  if (field === undefined) return undefined;
  if (typeof field !== "string") throw new Error(`Invalid ${key}`);
  return field;
}
function encodedField(body: string | Record<string, unknown>, key: string): string {
  let value: unknown = body;
  if (typeof body === "string") {
    const trimmed = body.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      value = JSON.parse(trimmed);
    } else if (
      trimmed.startsWith(`${key}=`) ||
      trimmed.includes("&") ||
      /^[A-Za-z_][A-Za-z0-9_]*=[^=]/.test(trimmed)
    ) {
      value = Object.fromEntries(new URLSearchParams(trimmed));
    }
  }
  const encoded = record(value) ? value[key] : value;
  if (typeof encoded !== "string" || encoded.length === 0) throw new Error(`Missing ${key}`);
  return encoded;
}
function decodePayload(encoded: string): Record<string, unknown> {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(base64ToBytes(encoded));
  const value: unknown = JSON.parse(text);
  if (!record(value)) throw new Error("3DS payload must be a JSON object");
  return value;
}
function malformed<T>(cause: unknown): ParseResult<T> {
  return {
    ok: false,
    error: new PaymentError("malformed-parameters", "Invalid 3DS notification", { cause }),
  };
}

/** Parse the returned threeDSMethodData field into threeDSMethodCompletion for threeDSCompInd. Manual §6.5.2, p.24. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autenticacion-reforzada-sca-y-normativa-psd2/ */
export function parseThreeDSMethodNotification(
  body: string | Record<string, unknown>,
): ParseResult<ThreeDSMethodNotification> {
  try {
    const payload = decodePayload(encodedField(body, "threeDSMethodData"));
    const threeDSServerTransID = optionalString(payload, "threeDSServerTransID");
    const completion = optionalString(payload, "threeDSMethodCompletion");
    if (completion !== undefined && completion !== "Y" && completion !== "N" && completion !== "U")
      throw new Error("Invalid threeDSMethodCompletion");
    return {
      ok: true,
      value: {
        ...(threeDSServerTransID === undefined ? {} : { threeDSServerTransID }),
        threeDSMethodCompletion: completion ?? "unknown",
      },
    };
  } catch (cause) {
    return malformed(cause);
  }
}

/** Decode the returned cres field while preserving it for ChallengeResponse in the second trataPeticion. Manual §6.5.4–6.5.5, pp.27–29. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/autenticacion-reforzada-sca-y-normativa-psd2/ */
export function parseChallengeNotification(
  body: string | Record<string, unknown>,
): ParseResult<ChallengeNotification> {
  try {
    const cres = encodedField(body, "cres");
    const payload = decodePayload(cres);
    const transStatus = optionalString(payload, "transStatus");
    if (!transStatus) throw new Error("Missing transStatus");
    const threeDSServerTransID = optionalString(payload, "threeDSServerTransID");
    const acsTransID = optionalString(payload, "acsTransID");
    const messageVersion = optionalString(payload, "messageVersion");
    return {
      ok: true,
      value: {
        ...(threeDSServerTransID === undefined ? {} : { threeDSServerTransID }),
        ...(acsTransID === undefined ? {} : { acsTransID }),
        transStatus,
        cres,
        ...(messageVersion === undefined ? {} : { messageVersion }),
      },
    };
  } catch (cause) {
    return malformed(cause);
  }
}
