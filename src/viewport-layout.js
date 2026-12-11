import { applyModelCamera } from './cad-viewlayout20.js'

const standardLayout = () => ({
  axis:'y', children:[
    {axis:'x',children:['Top','Perspective']},
    {axis:'x',children:['Front','Right']},
  ],
})

function replacePane(tree, name, replacement) {
  if (typeof tree === 'string' || tree == null) return tree === name ? replacement : tree
  if (tree.areas) return {areas:tree.areas.map(a=>({...a,child:replacePane(a.child,name,replacement)})).filter(a=>a.child)}
  const children = tree.children.map(t => replacePane(t, name, replacement)).filter(Boolean)
  if (children.length < 2) return children[0] ?? null
  return {axis:tree.axis, children}
}

export function paneBoxes(tree) {
  const boxes = new Map()
  function visit(t, x, y, w, h) {
    if (!t) return
    if (typeof t === 'string') { boxes.set(t, [x,y,w,h]); return }
    if (t.areas) {
      for (const {rect:[left,top,width,height],child} of t.areas) visit(child,x+left*w,y+top*h,width*w,height*h)
      return
    }
    const horizontal = t.axis === 'x'
    const cw = horizontal ? w / t.children.length : w, ch = horizontal ? h : h / t.children.length
    t.children.forEach((child, i) => visit(child,x+(horizontal?i*cw:0),y+(horizontal?0:i*ch),cw,ch))
  }
  visit(tree,0,0,1,1)
  return boxes
}

function copySettings(source, view) {
  view.camera = source.camera.clone()
  view.center.copy(source.center)
  for (const k of ['az','elev','span','fixedLook','twoPoint','parallelDistance','orientation','displayMode',
    'gridSpacing','snapSpacing','gridLineCount','majorGridInterval','shade','cameraAxes','axes','manualAxes','frustumShift']) {
    if (source[k] !== undefined) view[k] = structuredClone(source[k])
  }
  view.title.textContent = source.title.textContent
  if (source.hiddenObjects) view.hiddenObjects = new Set(source.hiddenObjects)
}

function restoreDockStyle(v) {
  for (const k of ['position','inset','width','height','left','top']) v.el.style.removeProperty(k)
}

export class ViewportLayout {
  constructor(views) {
    this.host = views
    this.tree = standardLayout()
    this.custom = false
    this.next = 1
    this.floating = new Map()
  }

  apply() {
    let tree = this.tree
    for (const name of this.floating.keys()) tree = replacePane(tree, name, null)
    const host = this.host, boxes = paneBoxes(tree)
    host.root.style.position = this.custom ? 'relative' : ''
    host.root.classList.toggle('single', Boolean(host.single))
    for (const v of host.views) {
      if (this.floating.has(v.name)) continue
      const box = boxes.get(v.name)
      v.el.hidden = !box || (Boolean(host.single) && host.single !== v.name)
      restoreDockStyle(v)
      if (this.custom && box && !host.single) {
        const [x,y,w,h] = box
        Object.assign(v.el.style, {
          position:'absolute',
          left:'calc('+100*x+'% + '+(x ? 1 : 0)+'px)',
          top:'calc('+100*y+'% + '+(y ? 1 : 0)+'px)',
          width:'calc('+100*w+'% - '+((x?1:0)+(x+w<1?1:0))+'px)',
          height:'calc('+100*h+'% - '+((y?1:0)+(y+h<1?1:0))+'px)',
        })
      }
    }
    host.draw()
  }

  split(axis) {
    const h = this.host, source = h.views.find(v => v.name === h.active)
    if (!source || this.floating.has(source.name)) throw Error('Tria una vista acoblada per dividir-la.')
    if (h.single) h.single = null
    this.adoptVisible()
    const view = h.createView('Model-'+this.next++, source.orientation)
    copySettings(source, view)
    h.views.push(view)
    this.tree = replacePane(this.tree, source.name, { axis, children:[source.name,view.name] })
    this.custom = true
    this.apply()
    h.setActive(view.name)
    return view
  }

  adoptVisible() {
    if (this.host.root.dataset.threeViews) {
      this.tree = replacePane(this.tree, 'Right', null)
      delete this.host.root.dataset.threeViews
    }
  }

  remove(view) {
    const h = this.host
    if (h.views.length === 1) throw Error('El document necessita almenys una vista.')
    if (this.floating.has(view.name)) this.dock(view)
    if (!this.dockedNames().some(name => name !== view.name))
      throw Error('Acobla una altra vista abans de tancar aquesta.')
    this.adoptVisible()
    this.tree = replacePane(this.tree, view.name, null)
    this.custom = true
    h.single = null
    h.disposeView(view)
    this.apply()
    h.setActive(this.dockedNames()[0])
  }

  dockedNames() {
    return [...paneBoxes(this.tree).keys()].filter(name => !this.floating.has(name))
  }

  reset() {
    const h=this.host
    for (const v of [...h.views]) {
      if (this.floating.has(v.name)) this.dock(v)
      if (v.name.startsWith('Model-')) h.disposeView(v)
    }
    this.tree = standardLayout()
    for (const name of paneBoxes(this.tree).keys())
      if (!h.views.some(v => v.name === name)) h.views.push(h.createView(name))
    for (const name of paneBoxes(this.tree).keys()) h.root.append(h.views.find(v => v.name === name).el)
    if (!h.views.some(v => v.name === h.active)) h.active = 'Perspective'
    h.single = null
    this.custom = false
    this.apply()
  }

  import(panes) {
    const h=this.host
    this.reset()
    const used=new Set(), areas=[]
    let maximized
    for (const p of panes) {
      let v=h.views.find(it=>!used.has(it.name) && it.name.toLowerCase()===p.name.toLowerCase())
      if (!v) v=h.views.find(it=>!used.has(it.name))
      if (!v) {v=h.createView('Model-'+this.next++,p.perspective?'Perspective':'Top');h.views.push(v)}
      used.add(v.name)
      applyModelCamera(v,p)
      areas.push({child:v.name,rect:p.rect})
      if (p.maximized) maximized=v.name
    }
    for (const v of [...h.views]) if (!used.has(v.name)) h.disposeView(v)
    this.tree={areas};this.custom=true;h.single=maximized||null
    this.apply()
    h.setActive(maximized || areas[0].child)
  }

  detach(view) {
    const h=this.host
    if (this.floating.has(view.name)) return this.dock(view)
    if (this.dockedNames().length < 2) throw Error('El document necessita almenys una vista acoblada.')
    const popup = window.open('about:blank', '_blank', 'popup,width=720,height=540')
    if (!popup) throw Error('El sistema no ha pogut obrir la finestra de la vista.')
    const doc = popup.document
    this.adoptVisible()
    this.custom = true
    doc.title = view.title.textContent + ' — Traca CAD'
    for (const style of document.querySelectorAll('link[rel=stylesheet], style')) {
      const clone = style.cloneNode(true)
      if (style.href) clone.href = style.href
      doc.head.append(clone)
    }
    const fill = doc.createElement('style')
    fill.textContent = 'html,body{display:block!important;margin:0!important;width:100%;height:100%;overflow:hidden}.viewport{width:100%;height:100%}'
    doc.head.append(fill)
    const theme = () => {doc.documentElement.dataset.theme = document.documentElement.dataset.theme || ''}
    theme()
    const watcher = new MutationObserver(theme)
    watcher.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']})
    this.floating.set(view.name, {popup,watcher})
    h.single = null
    restoreDockStyle(view)
    doc.body.replaceChildren(view.el)
    view.el.hidden = false
    popup.addEventListener('resize', () => h.draw())
    popup.addEventListener('focus', () => h.setActive(view.name))
    popup.addEventListener('pagehide', () => this.dock(view,false), {once:true})
    this.apply()
    h.setActive(view.name)
    return view
  }

  dock(view, close=true) {
    const state = this.floating.get(view.name)
    if (!state) return view
    this.floating.delete(view.name)
    state.watcher.disconnect()
    this.host.root.append(view.el)
    if (close && !state.popup.closed) state.popup.close()
    this.apply()
    this.host.setActive(view.name)
    return view
  }
}

