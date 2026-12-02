import { expect, test } from "vitest";
import { PaymentError } from "../errors";
import { parseOrderId } from "./order";
import { toAmountInCents, toWireParameters } from "./parameters";

test("amount parser accepts the inclusive range", () => {
  expect(toAmountInCents(0)).toBe(0);
  expect(toAmountInCents(999)).toBe(999);
  expect(toAmountInCents(999_999_999_999)).toBe(999_999_999_999);
});

test.each([-1, 1.5, 1e12, NaN])("amount parser rejects values outside the range", (value) => {
  expect(() => toAmountInCents(value)).toThrow(PaymentError);
});

test("wire mapping stringifies only amounts and removes undefined fields", () => {
  const wire = toWireParameters({
    Ds_Merchant_MerchantCode: "999008881",
    Ds_Merchant_Terminal: "1",
    Ds_Merchant_TransactionType: "0",
    Ds_Merchant_Amount: toAmountInCents(999),
    Ds_Merchant_Currency: "978",
    Ds_Merchant_Order: parseOrderId("1234567890"),
    Ds_Merchant_MerchantURL: "https://example.test/notify",
    Ds_Merchant_SumTotal: toAmountInCents(1000),
    Ds_Merchant_DateFrecuency: 5,
    Ds_Merchant_UrlOK: undefined,
  });
  expect(wire.Ds_Merchant_Amount).toBe("999");
  expect(wire.Ds_Merchant_SumTotal).toBe("1000");
  expect(wire.Ds_Merchant_DateFrecuency).toBe(5);
  expect(wire).not.toHaveProperty("Ds_Merchant_UrlOK");
});
