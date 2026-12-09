// Reviewed internationalization identifiers from MS-LCID, Appendix A and §2.2.
// Only factual IDs/tags are retained. The JS runtime supplies locale formatting.
export const locales = Object.freeze({
  0x007f: '',
  0x0001: 'ar', 0x0002: 'bg', 0x0003: 'ca', 0x0004: 'zh-Hans',
  0x0005: 'cs', 0x0006: 'da', 0x0007: 'de', 0x0008: 'el', 0x0009: 'en',
  0x000a: 'es', 0x000b: 'fi', 0x000c: 'fr', 0x000d: 'he', 0x000e: 'hu',
  0x0010: 'it', 0x0011: 'ja', 0x0012: 'ko', 0x0013: 'nl', 0x0015: 'pl',
  0x0016: 'pt', 0x0018: 'ro', 0x0019: 'ru', 0x001a: 'hr', 0x001b: 'sk',
  0x001d: 'sv', 0x001e: 'th', 0x001f: 'tr', 0x0021: 'id', 0x0022: 'uk',
  0x0024: 'sl', 0x0025: 'et', 0x0026: 'lv', 0x0027: 'lt', 0x0029: 'fa',
  0x002a: 'vi', 0x002b: 'hy', 0x002c: 'az', 0x002d: 'eu', 0x0036: 'af',
  0x0037: 'ka', 0x0039: 'hi', 0x003e: 'ms', 0x0045: 'bn', 0x0049: 'ta',
  0x0401: 'ar-SA', 0x0402: 'bg-BG', 0x0403: 'ca-ES', 0x0404: 'zh-TW',
  0x0405: 'cs-CZ', 0x0406: 'da-DK', 0x0407: 'de-DE', 0x0408: 'el-GR',
  0x0409: 'en-US', 0x040a: 'es-ES-u-co-trad', 0x040b: 'fi-FI', 0x040c: 'fr-FR',
  0x040d: 'he-IL', 0x040e: 'hu-HU', 0x040f: 'is-IS', 0x0410: 'it-IT',
  0x0411: 'ja-JP', 0x0412: 'ko-KR', 0x0413: 'nl-NL', 0x0414: 'nb-NO',
  0x0415: 'pl-PL', 0x0416: 'pt-BR', 0x0418: 'ro-RO', 0x0419: 'ru-RU',
  0x041a: 'hr-HR', 0x041b: 'sk-SK', 0x041d: 'sv-SE', 0x041e: 'th-TH',
  0x041f: 'tr-TR', 0x0421: 'id-ID', 0x0422: 'uk-UA', 0x0424: 'sl-SI',
  0x0425: 'et-EE', 0x0426: 'lv-LV', 0x0427: 'lt-LT', 0x0429: 'fa-IR',
  0x042a: 'vi-VN', 0x042b: 'hy-AM', 0x042c: 'az-Latn-AZ', 0x042d: 'eu-ES',
  0x0436: 'af-ZA', 0x0437: 'ka-GE', 0x0439: 'hi-IN', 0x043e: 'ms-MY',
  0x0445: 'bn-IN', 0x0449: 'ta-IN', 0x0456: 'gl-ES', 0x046e: 'lb-LU',
  0x0801: 'ar-IQ', 0x0803: 'ca-ES-valencia', 0x0804: 'zh-CN',
  0x0807: 'de-CH', 0x0809: 'en-GB', 0x080a: 'es-MX', 0x080c: 'fr-BE',
  0x0810: 'it-CH', 0x0813: 'nl-BE', 0x0814: 'nn-NO', 0x0816: 'pt-PT',
  0x081d: 'sv-FI', 0x0845: 'bn-BD', 0x0c01: 'ar-EG', 0x0c04: 'zh-HK',
  0x0c07: 'de-AT', 0x0c09: 'en-AU', 0x0c0a: 'es-ES', 0x0c0c: 'fr-CA',
  0x1004: 'zh-SG', 0x1009: 'en-CA', 0x100c: 'fr-CH', 0x1409: 'en-NZ',
  0x1809: 'en-IE', 0x1c09: 'en-ZA', 0x2009: 'en-JM', 0x2809: 'en-BZ',
  0x2c09: 'en-TT', 0x3409: 'en-PH', 0x4009: 'en-IN', 0x4409: 'en-MY',
  0x4809: 'en-SG', 0x7c04: 'zh-Hant',
})

// Territory/currency pairs are ISO 4217 facts, not inherited formatting patterns.
// No guessed currency for a neutral language, unlisted territory or historical ID.
const money = Object.freeze({
  AT:'EUR', AU:'AUD', BD:'BDT', BE:'EUR', BG:'EUR', BR:'BRL', BZ:'BZD', CA:'CAD',
  CH:'CHF', CN:'CNY', CZ:'CZK', DE:'EUR', DK:'DKK', EE:'EUR', EG:'EGP', ES:'EUR',
  FI:'EUR', FR:'EUR', GB:'GBP', GE:'GEL', GR:'EUR', HK:'HKD', HR:'EUR', HU:'HUF',
  ID:'IDR', IE:'EUR', IL:'ILS', IN:'INR', IQ:'IQD', IR:'IRR', IS:'ISK', IT:'EUR',
  JM:'JMD', JP:'JPY', KR:'KRW', LT:'EUR', LU:'EUR', LV:'EUR', MX:'MXN', MY:'MYR',
  NL:'EUR', NO:'NOK', NZ:'NZD', PH:'PHP', PL:'PLN', PT:'EUR', RO:'RON', RU:'RUB',
  SA:'SAR', SE:'SEK', SG:'SGD', SI:'EUR', SK:'EUR', TH:'THB', TR:'TRY', TT:'TTD',
  TW:'TWD', UA:'UAH', US:'USD', VN:'VND', ZA:'ZAR', AM:'AMD', AZ:'AZN',
})
function unavailable(value) {
  return Error('Cultura no disponible en aquesta edició · ' + String(value) + '. Es conserva el codi original.')
}
export function resolveLocale(value) {
  if (typeof value !== 'number' && typeof value !== 'string') throw unavailable(value)
  if (typeof value === 'string' && value === '') return ''
  const id = typeof value === 'number' || /^[0-9]+$/.test(value)
  const tag = id ? locales[value] : value
  if (tag === '') return ''
  if (typeof tag !== 'string' || tag.length > 128) throw unavailable(value)
  try {
    const [normal] = Intl.getCanonicalLocales(tag)
    if (!normal || !Intl.NumberFormat.supportedLocalesOf([normal], { localeMatcher:'lookup' }).length)
      throw unavailable(value)
    return normal
  } catch {
    throw unavailable(value)
  }
}
function invariant() {
  const localize = (value, { useGrouping, minimumFractionDigits, maximumFractionDigits }) =>
    new Intl.NumberFormat('en-US', { numberingSystem:'latn', useGrouping, minimumFractionDigits,
      maximumFractionDigits }).format(value)
  return {
    number:[2, '.', ',', null, [3]], percent:[2, '.', ',', null, null, [3], '%'],
    currency:[2, '.', ',', null, null, [3], '¤'],
    signs:['-', '+'], perMille:'‰', special:['NaN', 'Infinity', '-Infinity'], list:',',
    standard(value, style, useGrouping, count) {
      if (style === 'currency' || style === 'percent') {
        const negative = value < 0 || Object.is(value, -0)
        const unsigned = localize(Math.abs(style === 'percent' ? value * 100 : value), {
          useGrouping, minimumFractionDigits:count ?? 2, maximumFractionDigits:count ?? 2,
        })
        return style === 'currency' ? (negative ? '(¤' + unsigned + ')' : '¤' + unsigned) :
          (negative ? '-' : '') + unsigned + ' %'
      }
      return localize(value, { useGrouping, minimumFractionDigits:count ?? 2, maximumFractionDigits:count ?? 2 })
    },
  }
}
const cache = new Map()
const LIMIT = 80
const lookupPart = (parts, type, fallback) => parts.find((p) => p.type === type)?.value ?? fallback
const signed = (parts, type, fallback) => {
  const symbol = lookupPart(parts, type, fallback)
  const mark = parts.slice(0, parts.findIndex((p) => p.type === type)).filter(({type}) => type === 'literal').map(({value})=>value).join('')
  return mark + symbol
}
export function numericCulture(value) {
  const name = resolveLocale(value)
  if (cache.has(name)) return cache.get(name)
  if (cache.size >= LIMIT) cache.delete(cache.keys().next().value)
  if (!name) {
    const v = invariant()
    cache.set(name, v)
    return v
  }
  const opts = { numberingSystem:'latn', localeMatcher:'lookup' }
  const region = new Intl.Locale(name).region
  const currencyCode = money[region]
  const number = new Intl.NumberFormat(name, opts)
  const percent = new Intl.NumberFormat(name, { ...opts, style:'percent' })
  const currency = currencyCode ? new Intl.NumberFormat(name, { ...opts, style:'currency', currency:currencyCode }) : null
  const probe = number.formatToParts(123456789012345.5)
  const decimal = lookupPart(probe, 'decimal', '.')
  const separator = lookupPart(probe, 'group', '')
  const groupedSizes = probe.filter((p)=>p.type==='integer').slice(1).reverse().map(({value})=>value.length)
  const group = groupedSizes.length ? groupedSizes.slice(0, 2) : [0]
  const dig = currency?.resolvedOptions().maximumFractionDigits ?? 2
  const styles = new Map()
  const v = {
    number:[2, decimal, separator, null, group],
    currency:[dig, decimal, separator, null, null, group, lookupPart(currency?.formatToParts(1) ?? [], 'currency', '¤')],
    percent:[2, decimal, separator, null, null, group, lookupPart(percent.formatToParts(1), 'percentSign', '%')],
    list:decimal === ',' ? ';' : ',',
    signs:[signed(number.formatToParts(-1), 'minusSign', '-'),
      signed(new Intl.NumberFormat(name, { ...opts, signDisplay:'always' }).formatToParts(1), 'plusSign', '+')],
    perMille:'‰',
    special:[number.format(NaN), number.format(Infinity), number.format(-Infinity)],
    standard(value, style, useGrouping, count) {
      if (style==='currency' && !currencyCode)
        throw Error('Moneda no verificada per a ' + name + '. Tria una cultura amb país o regió admesos.')
      const fraction = count ?? (style==='currency' ? dig : 2)
      const key = [style, useGrouping, fraction].join(':')
      let f = styles.get(key)
      if (!f) {
        if (styles.size >= 24) styles.delete(styles.keys().next().value)
        f = new Intl.NumberFormat(name, { ...opts, style, useGrouping,
          minimumFractionDigits:fraction, maximumFractionDigits:fraction,
          ...(style==='currency' ? {currency:currencyCode} : {}),
        })
        styles.set(key, f)
      }
      return f.format(value)
    },
  }
  cache.set(name, v)
  return v
}
