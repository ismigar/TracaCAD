# Localization of the Traca CAD public candidate

The public snapshot does not contain `compiled-text-locales.json`, `compiled-format-locales.json`, or `compiled-calendar-tables.json`. The transformations are applied to a separate folder; they do not change the staging edition. The project retains the original graph codes when opened.

## Numbers and text

- The included culture identifiers are interchange data (LCID and language tag), extracted independently from [MS-LCID, structure][lcid] and [appendix A][ids]. Only a subset has been included. The invariant code is 127; explicitly written BCP 47 tags also work if the browser engine supports them. An unknown numeric identifier is not interpreted as another language.
- Number, percentage and currency formats use [ECMA-402][intl] via `Intl.NumberFormat`, with Latin numerals for graph exchange and stable invariant culture. Capitalization and text order use the browser's localization system. Traca does not incorporate a copy of the CLDR/ICU dataset: version and spacing may vary depending on the engine. The separator between coordinates follows a custom convention (semicolon if the decimal is a comma); it is not presented as a .NET equivalent.
- Currency codes with country/region are [ISO 4217 / SIX][six] designations. For a neutral language or territory with unrevised currency, the currency format prompts you to choose a regional culture. A currency is not assumed. The table does not reflect historical currencies or the percentages or roundings specific to a Grasshopper version. For exact comparisons, check the result in the target engine.

## Dates

The identifiers below are the values of the selector's serialized field, not .NET enum codes. They are interoperability mappings and do not include third-party date tables. Date errors from unverified calendars are distinguished; they are not recalculated using Gregorian as an alternative. Gregorian dates are validated from year 1 to 9999 and the result is preserved with 100 ns resolution when produced by the graph layer.

| Code | Calendar | Candidate |
| --- | --- | --- |
| 0 | Gregorian | Yes. ECMAScript UTC calendar and day and month validation. |
| 1 | Julian | Yes. Own calculation of years of 365 days plus one leap day every 4, with the Julian date of October 4, 1582 verified with the [USNO converter][julian]. |
| 5 | Thai Buddhist | Yes. Solar calculation with a lag of 543 years ([documentation][thai]). |
| 11 | Japanese | Yes, it was only Reiwa from May 1, 2019, with the [published limit][reiwa]. |
| 13 | Korean Dangun | Yes. Same months as Gregorian, with the year [offset by 2,333 years][korean]. |
| 15 | Taiwan (ROC) | Yes. The minimum date is [January 1, 1912 Gregorian][roc]. |
| 2, 3, 4, 6, 10, 12, 14 and 16 | Hebrew, Persian, Um al-Qura, Hijri, Chinese, Japanese, Korean and Taiwanese lunisolars | No recalculation. The code remains in the graph and a warning is displayed; there are no assumed equivalences. |

Tests cover ordinary and custom formatting, Indian grouping, Arabic, Turkish capitalization, currencies, unknown codes, leap years, Gregorian extremes, resolution, and era change. Passing the tests does not imply parity with Windows/NLS conventions or the user's Rhino configuration.

[lcid]: https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-lcid/63d3d639-7fd2-4afb-abbe-0d5b5551eef8
[ids]: https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-lcid/a9eac961-e77d-41a6-90a5-ce1a8b0cdb9c
[intl]: https://402.ecma-international.org/12.0/
[six]: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
[julian]: https://aa.usno.navy.mil/data/JulianDate
[thai]: https://learn.microsoft.com/en-us/dotnet/api/system.globalization.thaibuddhistcalendar
[reiwa]: https://learn.microsoft.com/en-us/dotnet/standard/datetime/working-with-calendars
[korean]: https://learn.microsoft.com/en-us/dotnet/api/system.globalization.koreancalendar
[roc]: https://learn.microsoft.com/en-us/dotnet/api/system.globalization.taiwancalendar.minsupporteddatetime
