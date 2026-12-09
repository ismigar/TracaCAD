export const ticksPerDay = 864000000000n
export const ticksPerMillisecond = 10000n
export const epochMilliseconds = 62135596800000
export const maximumTicks = 3155378975999999999n

export function dateFromTicks(ticks) {
  if (typeof ticks !== 'bigint' || ticks < 0n || ticks > maximumTicks)
    throw Error('La data supera l’interval vàlid.')
  const base = new Date(Number(ticks/ticksPerMillisecond)-epochMilliseconds).toISOString()
  const fraction = ticks%ticksPerMillisecond
  const iso = fraction ? base.slice(0,-1)+String(fraction).padStart(4,'0')+'Z' : base
  return { kind:'gh2Date', ticks:String(ticks), iso }
}
