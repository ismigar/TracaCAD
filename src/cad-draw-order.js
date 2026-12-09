const commands = [
  'BringForward', 'BringToFront', 'SendBackward', 'SendToBack', 'ClearDrawOrder',
]
export const isDrawOrderCommand = name => commands.includes(name)
const orderedKinds = new Set(['Curve','Point','PointSet','Annotation','TextDot','Hatch'])
export const drawingObject = kind => orderedKinds.has(kind)
const max = 2147483647, min = -2147483648

function compactOrder(rows, selected, front) {
  // Retain a run of naturally ordered objects at zero when tied ranks have to be split.
  let start=0, end=0, run=0
  for (let i=0;i<rows.length;i++) {
    const row=rows[i]
    if (row.drawOrder!==0 || selected.has(row.id)) {run=i+1;continue}
    if (i>run && row.sequence<rows[i-1].sequence) run=i
    if (i+1-run>end-start || (i+1-run===end-start && !front)) [start,end]=[run,i+1]
  }
  if (start===end) {
    const cut = rows.findIndex(row=>selected.has(row.id) ? front : row.drawOrder>=0)
    start=end=cut<0 ? rows.length : cut
  }
  return rows.map((row,i)=>i<start ? i-start : i>=end ? i-end+1 : 0)
}

function moveOne(rows, selected, front) {
  const offset = front ? 1 : -1
  for (let i=front ? rows.length-2 : 1;front ? i>=0 : i<rows.length;i-=offset) {
    if (selected.has(rows[i].id) && !selected.has(rows[i+offset].id))
      [rows[i],rows[i+offset]]=[rows[i+offset],rows[i]]
  }
}

export function changeDrawOrder(model, cmd, ids) {
  if (!ids.length) throw Error('Selecciona almenys un objecte.')
  const spaces = ids.map(id=>model.withObject(id,(_,a)=>
    a.activeSpace?.value===model.r.ActiveSpace.PageSpace.value ? a.viewportId : null))
  const space=spaces[0]
  if (spaces.some(page=>page!==space)) throw Error('Selecciona objectes d’un mateix espai de dibuix.')
  const entries = model.entries(space)
  model.editable(ids,{pageId:space})
  if (ids.some(id=>!drawingObject(entries.find(entry=>entry.id===id)?.kind)))
    throw Error('L’ordre de dibuix s’aplica a corbes, punts, farciments i anotacions.')
  const selected=new Set(ids)
  function assign(rows,ranks) {
    rows.forEach((row,i)=>{
      if (row.drawOrder!==ranks[i]) model.withObject(row.id,(_,a)=>{a.displayOrder=ranks[i]})
    })
  }
  const rows=entries.filter(info=>drawingObject(info.kind))
    .map((info,sequence)=>({...info,sequence})).sort((a,b)=>a.drawOrder-b.drawOrder)
  if (cmd==='ClearDrawOrder') {
    assign(rows.filter(row=>selected.has(row.id)),ids.map(()=>0))
    return ids
  }
  const front=cmd.startsWith('Bring')
  if (cmd==='BringToFront' || cmd==='SendToBack') {
    const moving=rows.filter(row=>selected.has(row.id))
    const fixed=rows.filter(row=>!selected.has(row.id))
    const edge=front ? Math.max(fixed.at(-1)?.drawOrder??0,0) : Math.min(fixed[0]?.drawOrder??0,0)
    const start=front ? edge+1 : edge-moving.length
    if (start>=min && start+moving.length-1<=max)
      assign(moving,moving.map((_,i)=>start+i))
    else {
      const arranged=front ? [...fixed,...moving] : [...moving,...fixed]
      const ranks=compactOrder(arranged,selected,front)
      assign(arranged,ranks)
    }
    return ids
  }
  const ranks=rows.map(row=>row.drawOrder)
  moveOne(rows,selected,front)
  const tied = rows.some((row,i)=>i && ranks[i]===ranks[i-1] && row.sequence<rows[i-1].sequence)
  assign(rows,tied ? compactOrder(rows,selected,front) : ranks)
  return ids
}
