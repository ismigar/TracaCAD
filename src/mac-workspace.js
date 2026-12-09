import {executeObject18} from './cad-object18.js'
import {owned} from './model.js'

export function standardDrawingLayers(model) {
  model.editLayer(model.activeLayer, {color:'#000000'})
  for (const [i,color] of ['#ff0000','#8000c0','#0000ff','#008000','#ffffff'].entries())
    model.addLayer('Capa ' + String(i+1).padStart(2,'0'),color)
}

export function layerControls({model, edit, select, render, form, dialog, safely}) {
  const search = document.querySelector('#layer-search'), actions = document.querySelector('#layer-tools')
  let lastIndex, previousIndex, currentDoc
  let highlightedDoc, highlighted=new Set()
  function highlightObjects(ids) {
    highlighted=new Set(ids.map(id=>model.withObject(id,(_,attr)=>attr.layerIndex)))
    highlightedDoc=model.doc
    render()
    document.querySelector('#layerlist .layer.highlighted')?.scrollIntoView({block:'nearest'})
  }
  function matches(layer) {
    return layer.name.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase())
  }
  function material(layer) {
    const picker = document.createElement('select')
    picker.setAttribute('aria-label','Material de '+layer.name)
    picker.add(new Option('Predeterminat',-1))
    const table = model.doc.materials()
    try {
      for (let i=0;i<table.count;i++) owned(t=>{
        const m=t(table.get(i))
        if (m) picker.add(new Option(m.name || 'Material '+i,i))
      })
    } finally { model.doc.delete.call(table) }
    picker.value = String(layer.material ?? -1)
    const apply=document.createElement('button')
    apply.textContent='Aplica';apply.className='primary'
    const row=document.createElement('form');row.className='formrow';row.append(picker,apply)
    const d=dialog('Material de '+layer.name,row)
    row.onsubmit=e=>{e.preventDefault();edit(()=>model.editLayer(layer.index,{renderMaterialIndex:Number(picker.value)}));d.close()}
  }
  search.oninput = render
  actions.addEventListener('click', e => {
    const button=e.target.closest('[data-layer-action]')
    if (!button) return
    safely(()=>{
      const layers=model.layerList(), active=layers.find(l=>l.index===model.activeLayer)
      switch(button.dataset.layerAction) {
        case 'columns': {
          const table=document.querySelector('#layer-table')
          table.classList.toggle('hide-material')
          button.setAttribute('aria-pressed',String(!table.classList.contains('hide-material')))
          return
        }
        case 'back':
          if (layers.some(l=>l.index===previousIndex && l.visible && !l.locked)) {
            model.activeLayer=previousIndex;render()
          }
          return
        case 'purge': {
          const used=new Set([model.activeLayer,...model.entries().map(o=>o.layer)])
          edit(()=>{
            let left=layers.filter(l=>!used.has(l.index) && !l.locked)
            let parents=new Set(model.layerList().map(l=>l.parent))
            while (left.length) {
              const empty=left.filter(l=>!parents.has(l.id))
              if (!empty.length) break
              for (const layer of empty)
                if (!model.layers.delete(layer.id)) throw Error('El document no ha pogut netejar la capa.')
              left=left.filter(l=>parents.has(l.id))
              parents=new Set(model.layerList().map(l=>l.parent))
            }
          })
          return
        }
        case 'options': {
          const box=document.createElement('div')
          const d=dialog('Accions de la capa',box)
          for (const [label,fn] of [
            ['Edita la capa',()=>form(active)],
            ['Duplica la capa',()=>edit(()=>{
              let suffix=1,name
              do {name=active.name+' ('+(suffix++)+')'} while(layers.some(l=>l.name===name))
              executeObject18(model,'DupLayer',[],[String(active.index),name])
              model.activeLayer=model.layerList().find(l=>l.name===name).index
            })],
            ['Selecciona els objectes',()=>select(model.entries().filter(o=>o.layer===active.index && o.visible && !o.locked).map(o=>o.id))],
          ]) {
            const item=document.createElement('button')
            item.textContent=label;item.className='property-action'
            item.onclick=()=>{d.close();safely(fn)};box.append(item)
          }
          return
        }
        case 'filter': search.focus();search.select();return
        case 'edit': return form(active)
        case 'child': return form(null,active)
        case 'select': select(model.entries().filter(e=>e.layer===active.index && e.visible && !e.locked).map(e=>e.id));return
        case 'previous':
        case 'next': {
          const list=layers.filter(l=>matches(l) && l.visible && !l.locked)
          if (!list.length) return
          const index=list.findIndex(l=>l.index===active.index), delta=button.dataset.layerAction==='next'?1:-1
          model.activeLayer=list[(index+delta+list.length)%list.length].index
          render();return
        }
        case 'delete': {
          if (!active || layers.length === 1 || model.entries().some(o=>o.layer===active.index) || layers.some(o=>o.parent===active.id))
            throw Error('Només es pot suprimir una capa buida, sense subcapes, si el document té una altra capa.')
          const next=layers.find(l=>l.index!==active.index && l.visible && !l.locked)
          if (!next) throw Error('Cal una altra capa visible i desbloquejada.')
          edit(()=>{
            if (!model.layers.delete(active.id)) throw Error('El document no ha pogut suprimir la capa.')
            model.activeLayer=next.index
          });return
        }
      }
    })
  })
  function refresh(layers) {
    if (currentDoc!==model.doc) {previousIndex=undefined;lastIndex=undefined;currentDoc=model.doc}
    if (lastIndex!==model.activeLayer) {previousIndex=lastIndex;lastIndex=model.activeLayer}
    const objects=new Set(model.entries().map(o=>o.layer))
    const parents=new Set(layers.map(l=>l.parent))
    const active=layers.find(l=>l.index===model.activeLayer)
    actions.querySelector('[data-layer-action=back]').disabled=!layers.some(l=>l.index===previousIndex && l.visible && !l.locked)
    actions.querySelector('[data-layer-action=delete]').disabled=layers.length<=1 || !active || objects.has(active.index) || parents.has(active.id)
    actions.querySelector('[data-layer-action=purge]').disabled=!layers.some(l=>l!==active && !l.locked && !objects.has(l.index) && !parents.has(l.id))
  }
  return {matches, material, refresh, highlightObjects,
    isHighlighted:index=>highlightedDoc===model.doc && highlighted.has(index),
    clearHighlight:()=>highlighted.clear()}
}
