import { resolveLocale as textCulture } from './release-intl.js'
import { matchLike, matchRegex } from './compiled-text-patterns.js'

// .NET text components count UTF-16 code units, including indices in fragments.
const whitespace = /\p{White_Space}/u
function split(text, separators, work) {
  const delimiters = new Set(separators.split('')), result = []
  let start = 0
  for (let index = 0; index < text.length; index++) {
    if (delimiters.size ? !delimiters.has(text[index]) : !whitespace.test(text[index])) continue
    work.consume(1)
    result.push(text.slice(start, index))
    start = index + 1
  }
  result.push(text.slice(start))
  return result
}
const greekUpper = new Map()
for (const [first,last] of [[0x1f88,0x1f8f],[0x1f98,0x1f9f],[0x1fa8,0x1faf],[0x1fbc,0x1fbc],[0x1fcc,0x1fcc],[0x1ffc,0x1ffc]]) {
  for (let point=first;point<=last;point++) {
    const letter=String.fromCodePoint(point)
    greekUpper.set(letter.toLowerCase(),letter)
  }
}

function simpleCase(text, upper, locale = '') {
  const turkic = /^(?:tr|az)(?:-|$)/.test(locale)
  return Array.from(text, ch => {
    if (ch === 'ı' || ch === 'İ' || turkic && (ch === 'i' || ch === 'I')) {
      if (!locale) return ch
      if (turkic) return upper ? (ch === 'i' || ch === 'İ' ? 'İ' : 'I') : (ch === 'I' || ch === 'ı' ? 'ı' : 'i')
      return upper ? (ch === 'ı' ? 'I' : 'İ') : (ch === 'İ' ? 'i' : 'ı')
    }
    const value = upper ? greekUpper.get(ch) ?? ch.toUpperCase() : ch.toLowerCase()
    return value.length === ch.length ? value : ch
  }).join('')
}

const collators = new Map()
function sortText(keys, values, culture, context, work) {
  const locale = textCulture(culture)
  if (!collators.has(locale)) collators.set(locale,new Intl.Collator(locale || 'en', {sensitivity:'variant'}))
  const collator = collators.get(locale)
  work.consume(keys.length * Math.max(1,Math.ceil(Math.log2(keys.length))))
  const sorted = keys.map((key,index)=>({key,index})).sort((a,b)=>
    a.key==null ? (b.key==null?0:-1) : b.key==null ? 1 : collator.compare(a.key,b.key))
  if (keys.length && values.length && keys.length !== values.length)
    context.reportItemError?.('You must supply equal amounts of keys and values')
  return [sorted.map(entry=>entry.key), keys.length===values.length ? sorted.map(entry=>values[entry.index]) : []]
}

function textDistance(a, b, strict, work) {
  if (!strict) {
    a=simpleCase(a,true)
    b=simpleCase(b,true)
  }
  if (a === b) return 0
  if (a.length < b.length) [a,b]=[b,a]
  work.consume(a.length * (b.length+1))
  const row=Array.from({length:b.length+1},(_,i)=>i)
  for (let i=0;i<a.length;i++) {
    let diagonal=row[0]
    row[0]=i+1
    for (let j=0;j<b.length;j++) {
      const above=row[j+1]
      row[j+1]=Math.min(above+1,row[j]+1,diagonal+(a[i]===b[j]?0:1))
      diagonal=above
    }
  }
  return row[b.length]
}

export const textFunctions = {
  Component_TextLength: ([text]) => [text.length],
  Component_TextSplit: ([text, separators], _, work) => [split(text, separators, work)],
  Component_Concatenate_OBSOLETE: ([start, end]) => [start + end],
  Component_TextJoin: ([items, separator]) => [items.join(separator)],
  Component_TextToChars: ([text], _, work) => {
    work.consume(text.length * 2)
    const chars = text.split('')
    return [chars, chars.map(ch => ch.charCodeAt(0))]
  },
  Component_TextTrim: ([text, start, end]) => {
    if (start) text = text.replace(/^\p{White_Space}+/u,'')
    if (end) text = text.replace(/\p{White_Space}+$/u,'')
    return [text]
  },
  Component_Fragment: ([text, start, count], p) => {
    if (start < 0) {
      p.reportItemError?.('Start index must be equal to or larger than zero')
      return [null]
    }
    if (start >= text.length) p.reportItemWarning?.('Start index beyond end of text')
    return [text.slice(start, count < 0 ? undefined : start + count)]
  },
  Component_ReplaceText: ([text, find, replacement]) => [find ? text.replaceAll(find, () => replacement) : text],
  Component_Casing: ([text, culture]) => {
    const locale = textCulture(culture)
    return [simpleCase(text,true,locale),simpleCase(text,false,locale)]
  },
  Component_SortString: ([keys, values, culture], p, work) => sortText(keys,values,culture,p,work),
  Component_SortString_OBSOLETE: ([keys, values], p, work) => sortText(keys,values,127,p,work),
  Component_TextDistance: ([a,b,strict], _, work) => [textDistance(a,b,strict,work)],
  Component_TextMatch: ([text,pattern,regex,strict], _, work) => {
    if (!strict) {
      text=simpleCase(text,true)
      pattern=simpleCase(pattern,true)
      regex=simpleCase(regex,true)
    }
    return [(!pattern || matchLike(text,pattern,work)) && (!regex || matchRegex(text,regex,work))]
  },
  Component_Casing_OBSOLETE: ([text]) => [simpleCase(text,true), simpleCase(text,false)],
}
