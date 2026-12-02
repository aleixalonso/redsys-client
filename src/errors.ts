export type PaymentErrorCode =
  | "invalid-key"
  | "invalid-order"
  | "invalid-amount"
  | "malformed-parameters"
  | "unsupported-signature-version";

export class PaymentError extends Error {
  readonly code: PaymentErrorCode;

  constructor(code: PaymentErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "PaymentError";
    this.code = code;
  }
}
