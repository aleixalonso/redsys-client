import { expect, test } from "vitest";
import { toDccInfo } from "./dcc";

test("maps a DCC offer as sent, including numeric markUp", () => {
  expect(
    toDccInfo({
      InfoMonedaTarjeta: {
        monedaDCC: "840",
        importeDCC: "23.37",
        litMonedaDCC: "US Dollar",
        litMonedaRDCC: "USD",
        cambioDCC: "1.123",
        fechaCambioDCC: "20261202",
        markUp: 0.03,
        cambioBCE: "1,136092",
        porcentajeSobreBCE: "3.0%25",
      },
      InfoMonedaComercio: { monedaCome: "978", importeCome: "20.00", litMonedaCome: "Euro" },
    }),
  ).toEqual({
    card: {
      currency: "840",
      amount: "23.37",
      currencyName: "US Dollar",
      currencyAlpha: "USD",
      exchangeRate: "1.123",
      exchangeRateDate: "20261202",
      markUp: "0.03",
      ecbExchangeRate: "1,136092",
      ecbPercentage: "3.0%25",
    },
    merchant: { currency: "978", amount: "20.00", currencyName: "Euro" },
  });
});

test("does not offer DCC when unavailable or incomplete", () => {
  expect(toDccInfo(undefined)).toBeUndefined();
  expect(toDccInfo({ dataDCC: "No se aplica DCC" })).toBeUndefined();
  expect(toDccInfo({ InfoMonedaTarjeta: { monedaDCC: "840" } })).toBeUndefined();
});
