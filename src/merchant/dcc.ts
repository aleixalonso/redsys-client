import type { CurrencyCode } from "./parameters";

/** Cardholder DCC offer returned by a verified card check; preserve the offered strings for payment selection. Manual "Transacciones con DCC", pp.29–31; Parámetros xlsx, hoja DS_DCC. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/operativa-dcc/ */
export interface DccInfo {
  readonly card: {
    readonly currency: CurrencyCode;
    readonly amount: string;
    readonly currencyName?: string;
    readonly currencyAlpha?: string;
    readonly exchangeRate?: string;
    readonly exchangeRateDate?: string;
    readonly markUp?: string;
    readonly ecbExchangeRate?: string;
    readonly ecbPercentage?: string;
  };
  readonly merchant?: {
    readonly currency: CurrencyCode;
    readonly amount: string;
    readonly currencyName?: string;
  };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optional(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function present<K extends string>(key: K, value: string | undefined): Partial<Record<K, string>> {
  return value === undefined ? {} : ({ [key]: value } as Record<K, string>);
}

/** Map verified Ds_DCC card and merchant amounts; missing Ds_DCC or dataDCC means no offer. Keep exchange-rate strings and decimal amounts unchanged. Manual "Transacciones con DCC", pp.29–31; Parámetros xlsx, hoja DS_DCC. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/operativa-dcc/ */
export function toDccInfo(value: unknown): DccInfo | undefined {
  if (!record(value) || !record(value.InfoMonedaTarjeta)) return undefined;
  const card = value.InfoMonedaTarjeta;
  const currency = optional(card.monedaDCC);
  const amount = optional(card.importeDCC);
  if (!currency || !amount) return undefined;
  const merchant = record(value.InfoMonedaComercio) ? value.InfoMonedaComercio : undefined;
  const merchantCurrency = optional(merchant?.monedaCome);
  const merchantAmount = optional(merchant?.importeCome);
  const markUp = card.markUp;
  return {
    card: {
      currency,
      amount,
      ...present("currencyName", optional(card.litMonedaDCC)),
      ...present("currencyAlpha", optional(card.litMonedaRDCC)),
      ...present("exchangeRate", optional(card.cambioDCC)),
      ...present("exchangeRateDate", optional(card.fechaCambioDCC)),
      ...present("markUp", typeof markUp === "number" ? String(markUp) : optional(markUp)),
      ...present("ecbExchangeRate", optional(card.cambioBCE)),
      ...present("ecbPercentage", optional(card.porcentajeSobreBCE)),
    },
    ...(merchantCurrency !== undefined && merchantAmount !== undefined
      ? {
          merchant: {
            currency: merchantCurrency,
            amount: merchantAmount,
            ...present("currencyName", optional(merchant?.litMonedaCome)),
          },
        }
      : {}),
  };
}
