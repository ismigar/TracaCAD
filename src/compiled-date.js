import { calendars, publicCalendarDay, solarGregorian as gregorianDay } from './release-calendars.js'
import { dateFromTicks, epochMilliseconds, maximumTicks, ticksPerDay, ticksPerMillisecond } from './gh-date.js'

export const exoticDateGuid = 'e5ff52c5-40df-4f43-ac3b-d2418d05ae32'
export const ghCalendars = calendars.map(({ id, name, supported }) => ({
  id, name:supported ? name : name + ' · no verificat',
}))
export const isCompiledDateGuid = guid => guid === exoticDateGuid
const ticksPerSecond = 10000000n
const maxDay = Number(maximumTicks/ticksPerDay)
const ticksOf = date => BigInt(date.ticks)

function formDate(args,p) {
  const [y,m,d,h,minute,s]=args
  const day=gregorianDay(y,m,d)
  const ranges = [[y,1,9999,'Year'],[m,1,12,'Month'],[d,1,31,'Day'],
    [h,0,23,'Hour'],[minute,0,59,'Minute'],[s,0,59,'Second']]
  const bad = ranges.find(([v,a,b])=>v<a || v>b)
  if (bad || day==null) {
    p.reportItemError?.(bad ? bad[3]+' fora de l’interval '+bad[1]+'–'+bad[2]+'.' : 'La data no existeix.')
    return [null]
  }
  return [dateFromTicks(BigInt(day)*ticksPerDay+BigInt(h*3600+minute*60+s)*ticksPerSecond)]
}

export function dateValue(v) {
  if (v?.kind==='gh2Date' && /^\d{1,19}$/.test(v.ticks)) return dateFromTicks(BigInt(v.ticks))
  throw Error('El port necessita una data de Grasshopper.')
}

export function dateDefaults(spec) {
  const wantsDate=spec.op==='Component_CreateDate'
  const wantsTime=spec.op==='Component_CreateTime'
  if (!wantsDate && !wantsTime && spec.op!=='Component_DeconstructDate')
    return spec.defaults.map(v=>v??undefined)
  const now=new Date(), hour=now.getHours(), minute=now.getMinutes()
  if (wantsTime) return [hour,minute,0]
  const localDate=[now.getFullYear(),now.getMonth()+1,now.getDate()]
  if (wantsDate) return [...localDate,12,0,0]
  const day=gregorianDay(...localDate), seconds=hour*3600+minute*60+now.getSeconds()
  return [dateFromTicks(BigInt(day)*ticksPerDay+BigInt(seconds)*ticksPerSecond)]
}

function time(seconds,p,gap,smooth=false) {
  if (seconds<0) {
    p.reportItemError?.('El temps no pot ser negatiu.')
    return [smooth ? null : dateFromTicks(2n)]
  }
  const ticks=BigInt(Math.trunc(seconds))*ticksPerSecond+2n
  if (ticks>maximumTicks) {
    p.reportItemError?.('El temps supera l’interval vàlid.')
    return [gap]
  }
  return [dateFromTicks(ticks)]
}

export const dateFunctions = {
  Component_CreateDate: formDate,
  Component_CreateDateExotic: ([y,m,d],p) => {
    let day
    try {
      day=publicCalendarDay(y,m,d,p.ghCalendar ?? 0)
    } catch (error) {
      p.reportItemError?.(error.message)
      return [null]
    }
    if (day==null || day<0 || day>maxDay) {
      p.reportItemError?.('La data no existeix en aquest calendari.')
      return [null]
    }
    return [dateFromTicks(BigInt(day)*ticksPerDay+1n)]
  },
  Component_CreateTime: ([h,m,s],p,_,{gap}) => time(h*3600+m*60+s,p,gap),
  Component_CreateSmoothTime: ([d,h,m,s],p,_,{gap}) => time(d*86400+h*3600+m*60+s,p,gap,true),
  Component_DeconstructDate: ([d]) => {
    const t=new Date(Number(ticksOf(d)/ticksPerMillisecond)-epochMilliseconds)
    return [t.getUTCFullYear(),t.getUTCMonth()+1,t.getUTCDate(),t.getUTCHours(),t.getUTCMinutes(),t.getUTCSeconds()]
  },
  Component_CombineDateTime: ([a,b]) =>
    [dateFromTicks(ticksOf(a)/ticksPerDay*ticksPerDay+(ticksOf(b)%ticksPerDay)/ticksPerMillisecond*ticksPerMillisecond)],
  Component_InterpolateDate: ([a,b,t],p,_,{gap,roundEven}) => {
    const start=ticksOf(a), delta=ticksOf(b)-start
    const x=roundEven(Number(start)+Number(delta)*t)
    if (!Number.isFinite(x) || x<0 || BigInt(x)>maximumTicks) {
      p.reportItemError?.('La data interpolada supera l’interval vàlid.')
      return [gap]
    }
    return [dateFromTicks(BigInt(x))]
  },
  Component_DateRange: ([a,b,count],p,work,{roundEven}) => {
    if (count<2) {
      p.reportItemError?.('Cal un recompte de com a mínim dues dates.')
      return [[a,b]]
    }
    if (count>150000) throw Error('El resultat supera els 150.000 elements.')
    work.consume(count)
    const start=ticksOf(a), delta=Number(ticksOf(b)-start)
    return [Array.from({length:count},(_,i)=>
      i===0 ? a : i===count-1 ? b : dateFromTicks(start+BigInt(roundEven(delta*(i/(count-1))))))]
  },
}
