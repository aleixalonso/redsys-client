/** Error codes for Ds_* signing, transport, and SIS responses. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
export type PaymentErrorCode =
  | "invalid-key"
  | "invalid-order"
  | "invalid-amount"
  | "malformed-parameters"
  | "unsupported-signature-version"
  | "transport"
  | "timeout"
  | "http-status"
  | "invalid-response"
  | "invalid-signature"
  | "sis-error";

/** Base typed error for Redsys requests and responses. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
export class PaymentError extends Error {
  readonly code: PaymentErrorCode;
  constructor(code: PaymentErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "PaymentError";
    this.code = code;
  }
}

/** Network, timeout, or non-2xx HTTP failure while sending a signed request. Manual §14, pp.49–50. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
export class TransportError extends PaymentError {
  readonly status?: number;
  constructor(
    code: "transport" | "timeout" | "http-status",
    message: string,
    options?: { status?: number; cause?: unknown },
  ) {
    super(code, message, options);
    this.name = "TransportError";
    this.status = options?.status;
  }
}

/** Received Ds_Signature failed verification. Manual §3, pp.15–16. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export class ResponseSignatureError extends PaymentError {
  constructor() {
    super("invalid-signature", "Response signature is invalid");
    this.name = "ResponseSignatureError";
  }
}

/** SIS errorCode response, such as SIS0042. Manual §3, pp.15–16; §15, p.50. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
export class SisError extends PaymentError {
  readonly sisCode: string;
  readonly httpStatus?: number;
  constructor(sisCode: string, httpStatus?: number) {
    super("sis-error", `SIS rejected request: ${sisCode}`);
    this.name = "SisError";
    this.sisCode = sisCode;
    this.httpStatus = httpStatus;
  }
}

/** Invalid Ds_MerchantParameters or REST envelope in a response. Manual §3, pp.15–16. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/ */
export class InvalidResponseError extends PaymentError {
  constructor(message: string, cause?: unknown) {
    super("invalid-response", message, { cause });
    this.name = "InvalidResponseError";
  }
}
