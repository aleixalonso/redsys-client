import { expect, test } from "vitest";
import { PaymentError } from "../errors";
import { newOrderId, parseOrderId } from "./order";

test("order parser accepts the SIS format", () => {
  expect(parseOrderId("1234")).toBe("1234");
  expect(parseOrderId("1234AbCd90xy")).toBe("1234AbCd90xy");
});

test.each(["", "123", "1234567890123", "12ab5678", "1234ñ"])(
  "order parser rejects malformed IDs",
  (value) => {
    expect(() => parseOrderId(value)).toThrow(PaymentError);
  },
);

test("injected clock and random source produce a deterministic 12-character ID", () => {
  const clock = { now: () => Date.UTC(2026, 10, 4, 23, 59, 59) };
  const random = { nextUint32: () => 42 };
  expect(newOrderId(clock, random)).toBe("110400000016");
  expect(newOrderId(clock, random)).toMatch(/^\d{4}[0-9A-Z]{8}$/);
});
