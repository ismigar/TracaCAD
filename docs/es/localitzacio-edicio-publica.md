# Localización de la candidata pública de Traca CAD

La instantánea pública no contiene `compiled-text-locales.json`, `compiled-format-locales.json` ni `compiled-calendar-tables.json`. Las transformaciones se aplican a una carpeta separada; no cambian la edición de preparación. El proyecto conserva los códigos del grafo original cuando lo abre.

## Números y texto

- Los identificadores de cultura incluidos son datos de intercambio (LCID y etiqueta de lengua), extraídos independientemente de [MS-LCID, estructura][lcid] y del [apéndice A][ids]. Solo se ha puesto un subconjunto. El código invariante es 127; las etiquetas BCP 47 escritas explícitamente también funcionan si el motor del navegador las admite. Un identificador numérico desconocido no se interpreta como otra lengua.
- Los formatos de número, porcentaje y moneda usan [ECMA-402][intl] mediante `Intl.NumberFormat`, con cifras latinas para intercambio de grafos y cultura invariante estable. La capitalización y el orden del texto utilizan el sistema de localización del navegador. Traca no incorpora una copia del conjunto de datos CLDR/ICU: la versión y el espaciado pueden variar en función del motor. El separador entre coordenadas sigue una convención propia (punto y coma si el decimal es coma); no se presenta como equivalente de .NET.
- Los códigos de moneda con país/región son designaciones de [ISO 4217/SIX][six]. Para una lengua neutra o territorio con moneda no revisada, el formato de moneda requiere elegir una cultura regional. No se presupone una moneda. La tabla no reproduce monedas históricas ni los porcentajes o redondeos específicos de una versión de Grasshopper. Para comparaciones exactas, comprueba el resultado en el motor de destino.

## Fechas

Los identificadores de abajo son los valores del campo serializado del selector, no códigos de un enum de .NET. Son correspondencias de interoperabilidad y no incluyen tablas de fechas de terceros. Se diferencian los errores de fecha de los calendarios no verificados; no se calculan utilizando el gregoriano como alternativa. Las fechas gregorianas se validan del año 1 al 9999 y se conserva el resultado con resolución de 100 ns cuando la capa del grafo la produce.

| Código | Calendario | Candidata |
| --- | --- | --- |
| 0 | Gregoriano | Sí. Calendario UTC de ECMAScript y validación de día y mes. |
| 1 | Julián | Sí. Cómputo propio de los años de 365 días más un día bisiesto cada 4, con el día 4 de octubre de 1582 juliano verificado con el [conversor del USNO][julian]. |
| 5 | Budista tailandés | Sí. Cómputo solar con desfase de 543 años ([documentación][thai]). |
| 11 | Japonés | Sí, solo la era Reiwa a partir del 1 de mayo de 2019, con el [límite publicado][reiwa]. |
| 13 | Coreano Dangun | Sí. Mismos meses que el gregoriano, con el año [desfasado en 2333][korean]. |
| 15 | Taiwán (ROC) | Sí. La fecha mínima es [1 de enero de 1912 gregoriano][roc]. |
| 2, 3, 4, 6, 10, 12, 14 y 16 | Hebreo, persa, Um al-Qura, Hijri, lunisolares chino, japonés, coreano y de Taiwán | Sin recálculo. El código queda en el grafo y se muestra un aviso; no existen equivalencias supuestas. |

Las pruebas cubren formato ordinario y personalizado, agrupación india, árabe, capitalización turca, monedas, códigos desconocidos, años bisiestos, extremos gregorianos, resolución y cambio de era. Que las pruebas pasen no implica paridad con las convenciones de Windows/NLS o con la configuración de Rhino del usuario.

[lcid]: https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-lcid/63d3d639-7fd2-4afb-abbe-0d5b5551eef8
[ids]: https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-lcid/a9eac961-e77d-41a6-90a5-ce1a8b0cdb9c
[intl]: https://402.ecma-international.org/12.0/
[six]: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
[julian]: https://aa.usno.navy.mil/data/JulianDate
[thai]: https://learn.microsoft.com/en-us/dotnet/api/system.globalization.thaibuddhistcalendar
[reiwa]: https://learn.microsoft.com/en-us/dotnet/standard/datetime/working-with-calendars
[korean]: https://learn.microsoft.com/en-us/dotnet/api/system.globalization.koreancalendar
[roc]: https://learn.microsoft.com/en-us/dotnet/api/system.globalization.taiwancalendar.minsupporteddatetime
