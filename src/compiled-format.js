import { numericCulture } from './release-intl.js'

function groupDigits(digits, separator, sizes) {
  if (!separator || !sizes[0]) return digits
  const groups = []
  let index=digits.length, sizeIndex=0, size=sizes[0]
  while (size && index>size) {
    groups.unshift(digits.slice(index-size,index))
    index-=size
    sizeIndex=Math.min(sizes.length-1,sizeIndex+1)
    size=sizes[sizeIndex]
  }
  groups.unshift(digits.slice(0,index))
  return groups.join(separator)
}

function decimalParts(value, count) {
  if (count > 100) throw Error('El format sol·licita massa decimals.')
  const [whole,fraction='']=value.toFixed(count).split('.')
  if (!/[eE]/.test(whole)) return [whole,fraction]
  const [mantissa,exponent]=value.toExponential().split('e')
  const digits=mantissa.replace('.','')
  return [digits.padEnd(Number(exponent)+1,'0'),'0'.repeat(count)]
}

function decimal(value, count, cultureFields, group) {
  const [,separator,thousands,,,maybeSizes]=cultureFields
  const sizes=cultureFields.length===5?cultureFields[4]:maybeSizes
  const [whole,fraction]=decimalParts(value,count)
  return (group?groupDigits(whole,thousands,sizes):whole)+(fraction?separator+fraction:'')
}

function exponentSuffix(exponent, count, letter, positive, signs) {
  return letter+(exponent<0?signs[0]:positive?signs[1]:'')+
    String(Math.abs(exponent)).padStart(count,'0')
}

function general(value, precision, culture, upper) {
  const negative=value<0 || Object.is(value,-0)
  const absolute=Math.abs(value)
  let result
  const exponent=absolute===0?0:Math.floor(Math.log10(absolute))
  if (precision>0 && (exponent>=precision || exponent<-4)) {
    const [mantissa,power]=absolute.toExponential(precision-1).split('e')
    result=mantissa.replace(/(\.\d*?[1-9])0+$|\.0+$/,'$1').replace('.',culture.number[1])+
      exponentSuffix(Number(power),2,upper?'E':'e',true,culture.signs)
  } else {
    let source=precision>0?String(Number(absolute.toPrecision(precision))):String(absolute)
    if (source.includes('e')) {
      const [m,e]=source.split('e')
      source=m+exponentSuffix(Number(e),2,upper?'E':'e',true,culture.signs)
    }
    result=source.replace('.',culture.number[1])
  }
  return (negative?culture.signs[0]:'')+result
}

function customTokens(format) {
  const sections=[[]]
  let quote
  for (let i=0;i<format.length;i++) {
    const ch=format[i]
    if (quote) {
      if (ch===quote) quote=undefined
      else sections.at(-1).push({text:ch})
    } else if (ch==='"'||ch==="'") quote=ch
    else if (ch==='\\' && i+1<format.length) sections.at(-1).push({text:format[++i]})
    else if (ch===';' && sections.length<3) sections.push([])
    else sections.at(-1).push({symbol:ch})
  }
  return sections
}

function customNumber(value, format, culture) {
  const sections=customTokens(format)
  const negative=value<0, absolute=Math.abs(value)
  const dedicated=absolute===0 && sections[2]?.length ? sections[2] : negative && sections[1]?.length ? sections[1] : null
  const tokens=dedicated ?? sections[0]
  const render=t=>t.text ?? (t.symbol==='%'?culture.percent[6]:t.symbol==='‰'?culture.perMille:t.symbol)
  const sign=negative && !dedicated ? culture.signs[0] : ''
  const first=tokens.findIndex(t=>t.symbol==='0'||t.symbol==='#'||t.symbol==='.')
  if (first<0) return sign+tokens.map(render).join('')
  let end=first
  while (end<tokens.length && '0#.,'.includes(tokens[end].symbol ?? '\x00'))end++
  const raw=tokens.slice(first,end).map(t=>t.symbol).join('')
  const exponentRaw=/^([Ee])([+-]?)(0+)/.exec(tokens.slice(end).map(t=>t.symbol ?? '\x00').join(''))
  if(exponentRaw)end+=exponentRaw[0].length
  const [whole, fraction='']=raw.split('.')
  const scale=whole.match(/,+$/)?.[0].length??0
  const places=whole.replaceAll(',','')
  const group=whole.slice(0,whole.length-scale).includes(',')
  const minWhole=places.lastIndexOf('0')<0?0:places.length-places.indexOf('0')
  const maxFraction=fraction.length
  const minFraction=fraction.lastIndexOf('0')+1
  const percentages=tokens.filter(t=>t.symbol==='%').length
  const perMille=tokens.filter(t=>t.symbol==='‰').length
  let scaled=absolute*100**percentages*1000**(perMille-scale), exponent=0
  if(exponentRaw && scaled) {
    exponent=Math.floor(Math.log10(scaled))-Math.max(1,places.length)+1
    scaled/=10**exponent
  }
  let [digits,decimals]=decimalParts(scaled,maxFraction)
  if(exponentRaw && digits.length>Math.max(1,places.length)) {
    exponent++
    ;[digits,decimals]=decimalParts(scaled/10,maxFraction)
  }
  if (digits==='0' && minWhole===0) digits=''
  digits=digits.padStart(minWhole,'0')
  while(decimals.length>minFraction && decimals.endsWith('0'))decimals=decimals.slice(0,-1)
  if(group)digits=groupDigits(digits,culture.number[2],culture.number[4])
  const text=digits+(decimals?culture.number[1]+decimals:'')+(exponentRaw?
    exponentSuffix(exponent,exponentRaw[3].length,exponentRaw[1],exponentRaw[2]==='+',culture.signs):'')
  return sign+tokens.slice(0,first).map(render).join('')+text+tokens.slice(end).map(render).join('')
}

function numeric(value, format, culture, integer, spatial=false) {
  if (!Number.isFinite(value)) return culture.special[Number.isNaN(value)?0:value>0?1:2]
  if (!format) return general(value,0,culture,true)
  const standard=/^([A-Za-z])(\d*)$/.exec(format)
  if (!standard) return customNumber(value,format,culture)
  const [,letter,digits]=standard
  const count=digits?Number(digits):undefined
  if(count>100)throw Error('El format sol·licita massa decimals.')
  const negative=value<0||Object.is(value,-0), magnitude=Math.abs(value), sign=negative?culture.signs[0]:''
  switch(letter.toUpperCase()) {
    case 'G': case 'R': return general(value,count??0,culture,letter===letter.toUpperCase())
    case 'D': {
      if (!integer) break
      return sign+String(magnitude).padStart(count??1,'0')
    }
    case 'X': case 'B': {
      if (!integer) break
      const base=letter.toUpperCase()==='X'?16:2
      const text=(value>>>0).toString(base).padStart(count??1,'0')
      return letter===letter.toUpperCase()?text.toUpperCase():text
    }
    case 'E': {
      const [mantissa,exponent]=magnitude.toExponential(count??6).split('e')
      return sign+mantissa.replace('.',culture.number[1])+exponentSuffix(Number(exponent),3,letter,true,culture.signs)
    }
    case 'F': return culture.standard(value, 'decimal', false, count)
    case 'N': return culture.standard(value, 'decimal', true, count)
    case 'C': return spatial ? sign+decimal(magnitude, count??culture.currency[0], culture.number, true)
      : culture.standard(value, 'currency', true, count)
    case 'P': return spatial ? sign+decimal(magnitude*100, count??culture.percent[0], culture.number, true)
      : culture.standard(value, 'percent', true, count)
  }
  throw Error('Format specifier was invalid.')
}

function formatValue(value,format,culture,integer) {
  if (value==null)return ''
  if (typeof value==='number') return numeric(value,format,culture,integer)
  if (typeof value==='boolean') return value?'True':'False'
  if (typeof value==='string') return value
  if (value.kind==='point'||value.kind==='vector')
    return (value.p||value.v).map(v=>numeric(v,format,culture,false,true)).join(culture.list)
  if (value.kind==='complex')
    return numeric(value.real,format,culture,false)+' + '+numeric(value.imag,format,culture,false)+'i'
  return String(value)
}

export function formatText(args, prefix, context, work, retainNulls = false) {
  const template=args[0]
  const old=prefix===1
  const items=args.slice(prefix).map((value,index)=>({value,port:prefix+index}))
    .filter(item=>retainNulls || !old || item.value!=null)
  let output=''
  try {
    const culture=numericCulture(prefix===2?args[1]:127)
    work.consume(template.length)
    const placeholder=/\{(\d+) *(?:, *(-?\d+) *)?(?::([^{}]*))?\}/y
    for (let i=0;i<template.length;) {
      const ch=template[i]
      if (ch!=='{' && ch!=='}') { output+=ch; i++; continue }
      if (ch===template[i+1]) { output+=ch; i+=2; continue }
      placeholder.lastIndex=i
      const match=placeholder.exec(template)
      if (!match) {
        const offset=template.indexOf('}',i)<0?template.length:i+1
        throw Error('Input string was not in a correct format. Failure to parse near offset '+offset+'. '+
          (ch==='}'?'Unexpected closing brace without a corresponding opening brace.':'Format item ends prematurely.'))
      }
      const [,slot,alignment,specifier]=match
      const index=Number(slot)
      if (index>=items.length) throw Error(old?'Index (zero based) must be greater than or equal to zero and less than the size of the argument list.':
        "The format template specifies an '{x}' placeholder which doesn't exist.")
      const {value,port}=items[index]
      const integer=context.scalarType?.(port,value)??Number.isInteger(value)
      const text=formatValue(value,specifier,culture,integer)
      const width=Number(alignment??0)
      work.consume(Math.max(Math.abs(width),text.length))
      output+=width<0?text.padEnd(-width):text.padStart(width)
      i=placeholder.lastIndex
    }
    return [output]
  } catch(e) {
    context.reportItemError?.(e.message)
    return [null]
  }
}
