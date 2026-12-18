# Flow coverage

This is library coverage, not a promise that a Redsys terminal has each feature enabled. See the [roadmap](roadmap.md) for signatures and planned work.

| Group | Covered today | Merchant or acquiring-entity setup |
| --- | --- | --- |
| Core payments | Redirection, REST payment, preauthorisation, confirmation, partial confirmation, authentication confirmation (type 8), refund, refund cancellation, type-9 cancellation, payment cancellation (type 45), authentication-confirmation cancellation (type 47), card check, and signed REST, redirect, and SOAP notifications. Redirection and inSite select test or production endpoints with `environment: "test" \| "production"` (default `"production"`); an explicit `endpoint` wins (Redirection manual §3, p.9). | A configured Redsys terminal and matching signature key |
| Authentication | EMV3DS frictionless and challenge, 3RI request fields and validation | 3RI/OTA availability must be confirmed with the acquiring entity; the REST manual §9.3, p.39 temporarily withdraws its chapter |
| Stored credentials | CIT tokenisation, reference charges, reference deactivation, and cardholder-absent MIT charges | MIT and SCA exemptions require acquiring-entity activation; card-data return and merchant grouping require configuration |
| Other methods | Bizum RTP initiation, availability check (`checkRtpUser`), and backup redirect (`createRtpBackupRequest`); Apple Pay and Google Pay wallet fields, PayPal hosted payment fields, MOTO payments and preauthorisation, DCC | Bizum, PayPal, manual MOTO operations, and DCC need acquiring-entity enablement; wallet and terminal configuration follows the relevant Redsys guide |
| OTA | Initial type-7 request signing with `ota: true`, then type-0 `3RI-OTA` charges | Confirm OTA enablement with the acquiring entity |

| Deliberately outside this library today | Current route |
| --- | --- |
| inApp and card authentication (PUCE) | Roadmap items marked `later` |
| PayGold (types 15/`F` and 51), including expiry changes | Roadmap item marked `later`; no PayGold link or expiry-change flow |
| Bizum COF/MIT and Bizum double flow (type 7 redirect followed by type 8 REST) | No dedicated flow in the client today |
| TID cancellation | No dedicated client operation today |
| Preauthorisation replacement (type 11) | No dedicated client operation today |
| Merchant-hosted PAN storage | Keep card handling within your own PCI DSS scope; this library offers Redsys card references |

`cancel` still sends type 9. The current live table calls type 9 preauthorisation cancellation, while REST manual v4.0.1 §10, p.49 calls it generic cancellation. Types 45 and 47 require the same order id as the original operation and cancel within 48 hours. A Bizum-processed type 45 is handled as a refund and answers 900/0900 (Bizum guide RS.TE.CEL.MAN.0033 v2.6 §6.2, p.21). Type 8 confirms a type 7 authentication with the same order and is valid for up to 90 days. The live table also defines types 44, 45, 46, 47 and 48, which that manual page omits. For Bizum availability, OK+BIZ00000 means RTP is available, KO+BIZ00000 means Bizum without RTP (redirect only), and BIZ00009 means no Bizum. Backup is mandatory for REST Bizum and is valid only after BIZ00233 (Bizum guide §4.1.2, pp.12–13; §9.1, pp.32–35).

[Redsys input parameters](https://pagosonline.redsys.es/desarrolladores-inicio/integrate-con-nosotros/parametros-de-entrada-y-salida/) · [Redsys REST integration](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-tipos-de-integracion/desarrolladores-rest/) · [Redsys tokenisation](https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-funcionalidades-avanzadas/tokenizacion/)
