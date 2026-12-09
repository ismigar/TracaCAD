import {lightRecord} from './lighting.js'

// Gregorian dates are represented by UTC calendar arithmetic; hours are local solar settings.
function dayNumber(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw Error('Cal una data en format AAAA-MM-DD.')
  const date=new Date(text+'T00:00:00Z')
  if (!Number.isFinite(+date) || date.toISOString().slice(0,10)!==text) throw Error('La data no existeix.')
  return +date/86400000
}
function clock(text) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(text)) throw Error('Cal una hora local en format HH:MM.')
  const [h,m]=text.split(':').map(Number)
  return h*60+m
}
export function solarFrames(r,settings) {
  const {type,startDate,endDate,startTime,endTime,interval,site}=settings
  const single=type==='oneDay', day=dayNumber(startDate), minute=clock(startTime)
  if (!single && type!=='seasonal') throw Error('Tipus d’estudi solar desconegut.')
  const span=single?clock(endTime)-minute:dayNumber(endDate)-day
  if (!Number.isInteger(interval)||interval<1||span<0) throw Error('L’interval ha de ser positiu i les dates han de ser consecutives.')
  const count=Math.floor(span/interval)+1
  const sun=new r.Sun()
  try {
    if(count>3660)throw Error('L’estudi supera els 3.660 fotogrames.')
    for(const key of ['north','latitude','longitude','timeZone','daylightSavingOn','daylightSavingMinutes','intensity'])sun[key]=site[key]
    sun.manualControlOn=false;sun.enableOn=true
    return Array.from({length:count},(_,i)=>{
      const offset=i*interval,date=new Date((day+(single?0:offset))*86400000)
      sun.day=1;sun.year=date.getUTCFullYear();sun.month=date.getUTCMonth()+1;sun.day=date.getUTCDate()
      sun.hours=(minute+(single?offset:0))/60
      if(!sun.isValid||sun.year!==date.getUTCFullYear())throw Error('Data solar fora del rang del nucli.')
      const light=sun.light
      try {return {date:date.toISOString().slice(0,10),hours:sun.hours,azimuth:sun.azimuth,altitude:sun.altitude,
        light:lightRecord(r,light,'Sol')}}
      finally {light.delete()}
    })
  }finally{sun.delete()}
}
