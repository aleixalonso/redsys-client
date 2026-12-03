# Flow coverage

This is library coverage, not a promise that a Redsys terminal has each feature enabled. See the [roadmap](roadmap.md) for signatures and planned work.

| Group | Covered today | Merchant or acquiring-entity setup |
| --- | --- | --- |
| Core payments | Redirection, REST payment, preauthorisation, confirmation, partial confirmation, refund, refund cancellation, type-9 cancellation, card check, and signed REST, redirect, and SOAP notifications | A configured Redsys terminal and matching signature key |
| Authentication | EMV3DS frictionless and challenge, 3RI request fields and validation | 3RI/OTA availability must be confirmed with the acquiring entity; the REST manual §9.3, p.39 temporarily withdraws its chapter |
| Stored credentials | CIT tokenisation, reference charges, reference deactivation, and cardholder-absent MIT charges | MIT and SCA exemptions require acquiring-entity activation; card-data return and merchant grouping require configuration |
| Other methods | Bizum RTP, Apple Pay and Google Pay wallet fields, PayPal hosted payment fields, MOTO payments and preauthorisation, DCC | Bizum, PayPal, manual MOTO operations, and DCC need acquiring-entity enablement; wallet and terminal configuration follows the relevant Redsys guide |
| OTA | Initial type-7 request signing with `ota: true`, then type-0 `3RI-OTA` charges | Confirm OTA enablement with the acquiring entity |

| Deliberately outside this library today | Current route |
| --- | --- |
| inApp, PayGold, card authentication (PUCE), payment cancellation (type 45), authentication-confirmation cancellation (type 47) | Roadmap items marked `later` |
| Merchant-hosted PAN storage | Keep card handling within your own PCI DSS scope; this library offers Redsys card references |

`cancel` still sends type 9. The current live table calls type 9 preauthorisation cancellation, while REST manual v4.0.1 §10, p.49 calls it generic cancellation. The live table also defines types 44, 46 and 48, which that manual page omits.

[Redsys input parameters](https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/) · [Redsys REST integration](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/) · [Redsys tokenisation](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/)
