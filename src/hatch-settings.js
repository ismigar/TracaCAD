// Format 8 has no native pattern unit or model-distance fields. Preserve them
// on the individual pattern when the editor uses its version 8 representation.
const settingsKey = 'tracacad.hatch.v9-units'
export function hatchSettings(pattern, archiveVersion) {
  if (archiveVersion<=80) {
    try {
      const value=JSON.parse(pattern.getUserString(settingsKey) || 'null')
      if (value?.version===1 && Number.isInteger(value.units) && typeof value.model==='boolean')
        return {units:value.units,model:value.model}
    } catch {}
  }
  return {units:pattern.patternUnitSystem.value, model:pattern.alwaysModelDistances}
}
export function keepHatchSettings(pattern, settings) {
  if (settings.units || settings.model)
    pattern.setUserString(settingsKey,JSON.stringify({version:1,units:settings.units,model:settings.model}))
}
export function transferHatchSettings(kernel,doc,from,to) {
  const table=doc.hatchPatterns
  try {
    for (let i=0;i<table.count;i++){
      const pattern=table.get(i)
      try {
        const settings=hatchSettings(pattern,from*10)
        if(to===8)keepHatchSettings(pattern,settings)
        else if(to===9){
          const unit=kernel.UnitSystem.values[settings.units]
          if(!unit)throw Error('Unitat de patró de trama desconeguda.')
          pattern.patternUnitSystem=unit
          pattern.alwaysModelDistances=settings.model
        }
      } finally {pattern.delete()}
    }
  } finally {doc.delete.call(table)}
}
