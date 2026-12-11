# Localització de la candidata pública de Traca CAD

La instantània pública no conté `compiled-text-locales.json`,
`compiled-format-locales.json` ni `compiled-calendar-tables.json`. Les
transformacions s'apliquen a una carpeta separada; no canvien l'edició de
preparació. El projecte conserva els codis del graf original quan l'obre.

## Nombres i text

- Els identificadors de cultura inclosos són fets d'intercanvi (LCID i etiqueta
  de llengua), extrets independentment de [MS-LCID, estructura][lcid] i de
  l'[apèndix A][ids]. Només s'hi ha posat un subconjunt. El codi invariant
  és 127; les etiquetes BCP 47 escrites explícitament també funcionen si el
  motor del navegador les admet. Un identificador numèric desconegut no
  s'interpreta com una altra llengua.
- Els formats de nombre, percentatge i moneda usen [ECMA-402][intl] mitjançant
  `Intl.NumberFormat`, amb xifres llatines per a intercanvi de grafs i cultura
  invariant estable. La capitalització i l'ordre del text usen el sistema
  de localització del navegador. La còpia de Traça no incorpora una còpia del
  conjunt de dades CLDR/ICU: la versió i l'espaiat poden variar en funció del
  motor. El separador entre coordenades segueix una convenció pròpia
  (punt i coma si el decimal és coma); no es presenta com a equivalent de .NET.
- Els codis de moneda amb país/regió són designacions d'[ISO 4217 / SIX][six].
  Per a una llengua neutra o territori amb moneda no revisada, el format de
  moneda demana triar una cultura regional. No es pressuposa una moneda.
  La taula no reprodueix monedes històriques ni els percentatges o arrodoniments
  específics d'una versió de Grasshopper. Per a comparacions exactes, comprova
  el resultat al motor de destinació.

## Dates

Els identificadors de sota són els valors del camp serialitzat del selector,
no codis d'una enum de .NET. Són correspondències d'interoperabilitat i no
inclouen taules de dates de tercers. Es diferencien els errors de data dels
calendaris no verificats; no es recalculen fent servir el gregorià com a
alternativa. Les dates gregorianes es validen de l'any 1 al 9999 i es conserva
el resultat amb resolució de 100 ns quan la capa del graf la produeix.

| Codi | Calendari | Candidata |
| --- | --- | --- |
| 0 | Gregorià | Sí. Calendari UTC d'ECMAScript i validació de dia i mes. |
| 1 | Julià | Sí. Còmput propi dels anys de 365 dies més un de traspàs cada 4, amb el dia 4 d'octubre de 1582 julià verificat amb el [convertidor de l'USNO][julian]. |
| 5 | Budista tailandès | Sí. Còmput solar amb desfasament de 543 anys ([documentació][thai]). |
| 11 | Japonès | Sí, només era Reiwa a partir de l'1 de maig de 2019, amb el [límit publicat][reiwa]. |
| 13 | Coreà Dangun | Sí. Mateixos mesos que el gregorià, amb l'any [desfasat en 2333][korean]. |
| 15 | Taiwan (ROC) | Sí. La data mínima és [1 de gener de 1912 gregorià][roc]. |
| 2, 3, 4, 6, 10, 12, 14 i 16 | Hebreu, persa, Um al-Qura, Hijri, lunisolars xinès, japonès, coreà i de Taiwan | Sense recàlcul. El codi queda al graf i es mostra un avís; no hi ha equivalències suposades. |

Les proves cobreixen format ordinari i personalitzat, agrupació índia, àrab,
capitalització turca, monedes, codis desconeguts, anys de traspàs, extrems
gregorians, resolució i canvi d'era. Que les proves passin no implica paritat
amb les convencions de Windows/NLS o amb la configuració de Rhino
de l'usuari.

[lcid]: https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-lcid/63d3d639-7fd2-4afb-abbe-0d5b5551eef8
[ids]: https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-lcid/a9eac961-e77d-41a6-90a5-ce1a8b0cdb9c
[intl]: https://402.ecma-international.org/12.0/
[six]: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
[julian]: https://aa.usno.navy.mil/data/JulianDate
[thai]: https://learn.microsoft.com/en-us/dotnet/api/system.globalization.thaibuddhistcalendar
[reiwa]: https://learn.microsoft.com/en-us/dotnet/standard/datetime/working-with-calendars
[korean]: https://learn.microsoft.com/en-us/dotnet/api/system.globalization.koreancalendar
[roc]: https://learn.microsoft.com/en-us/dotnet/api/system.globalization.taiwancalendar.minsupporteddatetime
