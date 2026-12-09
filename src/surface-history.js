import { regenerateNativeSimple, validNativeSimpleArgs } from './cad-native-copy-extrusion.js'
import {validOrientEdgeHistory,regenerateOrientedCurve} from './cad-orient-curve-edge.js'
import {validCreaseHistoryArgs,regenerateCreaseDimension} from './cad-annotations.js'
import {validBounceArgs,regenerateBounce} from './cad-bounce.js'
import {validSymmetryArgs,regenerateNurbsSymmetry} from './cad-nurbs-symmetry.js'
import { regenerateRemapCopy, validRemapFrame } from './cad-transform-extra.js'
import { replaceExtractedIso, isoPosition, validIsoHistoryArgs } from './cad-surface-edit.js'
import { regenerateClippingSlice, regenerateClippingSlices, validSliceHistoryArgs } from './cad-clipping.js'
import { regenerateLoftHistory } from './cad-surface17.js'
import { sliceHistoryId, validNativeLoftArgs } from './cad-nurbs-history3dm.js'
const key = 'tracacad.surface-history.v1'
const paired = new Set(['Loft','DimCreaseAngle','OrientCrvToEdge','ExtractClippingSlices'])
const kinds = new Set([...paired,'ExtrudeCrv','Mirror','Revolve','Symmetry','RemapCPlane','ExtractIsoCurve','Bounce'])
const vector = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)
const uuid = (id) => typeof id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
export const historyOutputs = r => r.sliceOutputs ?? [r.output]
function records(model) {
  const raw = model.documentText(key)
  if (!raw) return []
  let list
  try {
    list = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(list)) return []
  return list.filter(
    (r) =>
      r &&
      kinds.has(r.cmd) &&
      uuid(r.output) &&
      Array.isArray(r.inputs) &&
      (r.sliceOutputs ? r.cmd==='ExtractClippingSlices' && r.inputs.length>1 &&
        Array.isArray(r.sliceOutputs) && r.sliceOutputs[0]===r.output && r.sliceOutputs.every(uuid) &&
        uuid(r.nativeId) : r.cmd==='Bounce' ? r.inputs.length>0 : r.nativeLoft&&r.cmd==='Loft' ? validNativeLoftArgs(r.args,r.inputs.length) : r.inputs.length===(paired.has(r.cmd) ? 2 : 1)) &&
      r.inputs.every(uuid) &&
      !historyOutputs(r).some(id=>r.inputs.includes(id)) &&
      r.axes &&
      [r.axes.x, r.axes.y, r.axes.n].every(vector) &&
      Array.isArray(r.args) &&
      (r.nativeSimple ? uuid(r.nativeId) && ['Mirror','ExtrudeCrv'].includes(r.cmd) && validNativeSimpleArgs(r)
        : r.cmd === 'Mirror' ? false : r.cmd === 'ExtractClippingSlices' ? validSliceHistoryArgs(r.args)
        : r.cmd === 'OrientCrvToEdge' ? validOrientEdgeHistory(r.args) : r.cmd === 'DimCreaseAngle' ? validCreaseHistoryArgs(r.args) : r.cmd === 'Bounce' ? validBounceArgs(r.args) : r.cmd === 'ExtractIsoCurve'
        ? validIsoHistoryArgs(r.args)
        : r.cmd === 'RemapCPlane'
        ? r.args.length === 1 && validRemapFrame(r.axes) && validRemapFrame(r.args[0])
        : r.cmd==='Symmetry'?validSymmetryArgs(r.args):r.cmd === 'Loft'
        ? r.nativeLoft ? validNativeLoftArgs(r.args,r.inputs.length) : r.args.length === 0
        : r.cmd === 'ExtrudeCrv'
          ? r.args.length === 1 && Number.isFinite(r.args[0])
          : r.args.length === 3 && vector(r.args[0]) && vector(r.args[1]) && Number.isFinite(r.args[2])),
  )
}
function geometryToken(model, id) {
  const item = model.objects.findId(id)
  if (!item) return null
  try {
    const geom = item.geometry()
    try {
      return geom.encode().data
    } finally {
      geom.delete()
    }
  } finally {
    item.delete()
  }
}
function remember(model, snapshot, id) {
  if (!snapshot.has(id)) snapshot.set(id, geometryToken(model, id))
}
export function snapshotSurfaceHistory(model) {
  const entries = records(model),
    snapshot = new Map()
  for (const r of entries) for (const id of [...historyOutputs(r), ...r.inputs]) remember(model, snapshot, id)
  return { entries, snapshot }
}
export function recordClippingSlices(model,inputs,settings,axes,outputs) {
  const state = model.historyState || snapshotSurfaceHistory(model)
  state.entries.push({cmd:'ExtractClippingSlices',output:outputs[0],inputs,args:[settings,0,1],axes,
    nativeSlice:true,nativeId:crypto.randomUUID(),sliceOutputs:outputs})
  for (const id of [...outputs,...inputs]) remember(model,state.snapshot,id)
  model.documentText(key,JSON.stringify(state.entries))
}
export function detachHistoryResults(records,ids) {
  const removed = new Set(ids)
  return records.flatMap(r=>{
    const outputs=historyOutputs(r).filter(id=>!removed.has(id))
    if (!outputs.length) return []
    return [outputs.length===historyOutputs(r).length ? r : {...r,output:outputs[0],sliceOutputs:outputs}]
  })
}
export function recordSurfaces(model, cmd, ids, args, axes, outputs) {
  const state = model.historyState || snapshotSurfaceHistory(model)
  outputs.forEach((output, i) => {
    const inputs = paired.has(cmd) || cmd==='Bounce' ? ids : [ids[i]]
    state.entries.push({
      cmd,
      output,
      inputs: [...inputs],
      args: structuredClone(args),
      ...(cmd === 'RemapCPlane' ? { nativeRemap: true } : {}),
      ...(cmd === 'Loft' && validNativeLoftArgs(args,ids.length) ? {nativeLoft:true} : {}),
      ...(cmd === 'ExtractClippingSlices' && args[2] === 1 ? { nativeSlice: true } : {}),
      axes: {
        x: [...axes.x], y: [...axes.y], n: [...axes.n],
        ...(cmd === 'RemapCPlane' && axes.origin ? { origin: [...axes.origin] } : {}),
      },
    })
    for (const id of [output, ...inputs]) remember(model, state.snapshot, id)
  })
  model.documentText(key, JSON.stringify(state.entries))
}
export function noteSymmetryTransform(model,ids){
  const state=model.historyState
  if(!state)return
  for(const r of state.entries){
    if(r.cmd==='Symmetry'&&ids.includes(r.inputs[0])&&ids.includes(r.output)){
      state.transformedPairs??=new Map()
      state.transformedPairs.set(r.output,geometryToken(model,r.output))
    }
  }
}
export function relocateExtractedIso(model, id, point) {
  const state = model.historyState || snapshotSurfaceHistory(model)
  const record = state.entries.find(r => r.output === id && r.cmd === 'ExtractIsoCurve')
  if (!record) throw Error('Selecciona una isocorba extreta amb l’historial activat.')
  const [direction] = record.args
  record.args = [direction,isoPosition(model,record.inputs[0],direction,point)]
  replaceExtractedIso(model,record)
  state.snapshot.set(id,geometryToken(model,id))
  model.documentText(key,JSON.stringify(state.entries))
  return id
}

function regenerate(model,r){
  if (r.nativeSimple) return regenerateNativeSimple(model,r)
  if (r.nativeSlice) return regenerateClippingSlices(model,r)
  if (r.nativeLoft) return regenerateLoftHistory(model,r)
  if (r.cmd === 'ExtractClippingSlices') return regenerateClippingSlice(model,r)
  if (r.cmd === 'Bounce') return regenerateBounce(model,r)
  if (r.cmd === 'DimCreaseAngle') return regenerateCreaseDimension(model,r)
  if (r.cmd === 'OrientCrvToEdge') return regenerateOrientedCurve(model,r)
  if (r.cmd === 'RemapCPlane') return regenerateRemapCopy(model, r)
  if (r.cmd === 'OrientCrvToEdge' ? validOrientEdgeHistory(r.args) : r.cmd === 'DimCreaseAngle' ? validCreaseHistoryArgs(r.args) : r.cmd === 'Bounce' ? validBounceArgs(r.args) : r.cmd === 'ExtractIsoCurve') return replaceExtractedIso(model,r)
  if(r.cmd==='Symmetry')return regenerateNurbsSymmetry(model,r)
  return model.surface(r.cmd,r.inputs,r.args,r.axes,r.output)
}
function updatedSlices(r,outputs) {
  if (!outputs || outputs.join(',')===historyOutputs(r).join(',')) return r
  return {...r,output:outputs[0],sliceOutputs:outputs,nativeId:r.nativeId ?? sliceHistoryId(r.output)}
}
export function replaySurfaces(model, { entries, snapshot, symmetryMoved, transformedPairs }) {
  if (!entries.length) return
  const surviving = [],
    after = new Map()
  let changed = false
  const reordered = new Set()
  for (let r of entries) {
    const ids = historyOutputs(r)
    for (const id of [...ids, ...r.inputs]) remember(model, after, id)
    if (r.inputs.some(id=>!after.get(id))) continue
    // A directly edited result becomes independent. A profile edit rebuilds the result.
    const remaining = ids.filter(id=>after.get(id) &&
      (after.get(id)===snapshot.get(id) || transformedPairs?.get(id)===after.get(id)))
    if (!remaining.length) continue
    if (remaining.length!==ids.length) {
      r = {...r,output:remaining[0],sliceOutputs:remaining}
      changed = true
    }
    const moved = r.inputs.filter(id=>after.get(id)!==snapshot.get(id))
    if (moved.length) {
      if (r.nativeSlice) {
        // Rhino enumerates source objects in reverse modification order.
        // Preserve that order in the object table of the next 3DM save too.
        for (const id of moved) if (r.inputs.length>2 && id!==r.inputs[0] && !reordered.has(id)) {
          model.withObject(id,(g,attrs,keep)=>{
            const copy=keep(g.duplicate())
            model.objects.delete(id)
            if (model.checkId(model.objects.add(copy,attrs))!==id)
              throw Error('No s’ha pogut conservar la identitat de l’objecte original.')
          })
          reordered.add(id)
        }
        const next=updatedSlices(r,regenerate(model,r))
        if (next!==r) {
          r = next
          changed = true
        }
      } else regenerate(model,r)
      for (const id of new Set([...ids,...historyOutputs(r)])) after.set(id,geometryToken(model,id))
    }
    surviving.push(r)
  }
  if (changed || symmetryMoved || surviving.length!==entries.length) model.documentText(key,JSON.stringify(surviving))
}

export function regenerateSurfaceHistory(model, selected) {
  const entries=records(model), outputs=new Set(selected??entries.flatMap(historyOutputs)), done=new Set(),active=new Set()
  const byOutput=new Map(entries.flatMap(r=>historyOutputs(r).map(id=>[id,r])))
  let changed = false
  function update(id){
    const r=byOutput.get(id)
    if(done.has(id)||!r)return
    if(active.has(r))throw Error('Hi ha un cicle a l’historial de superfícies.')
    active.add(r)
    const previous=historyOutputs(r)
    r.inputs.forEach(update)
    const result=regenerate(model,r)
    const next=r.nativeSlice ? updatedSlices(r,result) : r
    if (next!==r) {
      Object.assign(r,next)
      changed=true
    }
    active.delete(r)
    for (const output of [...previous,...historyOutputs(r)]) done.add(output)
  }
  for(const id of outputs)update(id)
  if(changed)model.documentText(key,JSON.stringify(entries))
  if(model.historyState)Object.assign(model.historyState,snapshotSurfaceHistory(model))
  return [...done]
}
