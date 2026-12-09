import { Box3, Matrix4, Object3D, Vector3 } from 'three'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { principal } from './gh2-covariance17.js'
import { contactFrame } from './sculpt-kernels.js'
import { SculptStroke } from './sculpt-stroke.js'

export function maskedTransform(model, id) {
  model.editable([id])
  const stroke=new SculptStroke(model,id)
  if (stroke.data.controlIds) throw Error('El manipulador de la màscara necessita una malla.')
  const selected=[]
  stroke.data.mask.forEach((w,i)=>{if(w>0) selected.push([i,stroke.data.points[i]])})
  if (!selected.length) throw Error('Pinta una màscara abans d’activar el manipulador.')
  const points=selected.map(([,p])=>p)
  const center=new Box3().setFromPoints(points.map(p=>new Vector3(...p))).getCenter(new Vector3())
  const fit=principal(points)
  const basis=contactFrame(fit.eigen[1]>1e-12 ? fit.dirs[2] : [0,0,1])
  const value=new Vector3()
  return {stroke,center,basis,
    apply(matrix) {
      if (!stroke.live || !matrix.elements.every(Number.isFinite)) throw Error('Transformació de màscara invàlida.')
      let changed=false
      for (const [i,base] of selected) {
        const point=value.fromArray(base).applyMatrix4(matrix).toArray()
        if (point.some((x,j)=>Math.abs(x-base[j])>1e-12)) changed=true
        stroke.data.points[i]=point
        stroke.previewDirty.add(i)
      }
      stroke.positionsChanged=changed
    },
    commit:()=>stroke.commit(),
  }
}

export function showMaskGumball(edit, views, view, mode, preview, onEnd) {
  const overlay=document.createElement('div')
  overlay.className='traca-sculpt-transform'
  Object.assign(overlay.style,{position:'absolute',inset:'0',zIndex:'5',touchAction:'none'})
  view.el.append(overlay)
  views.camera(view)
  const handle=new Object3D(), {x,y,n}=edit.basis
  handle.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(...x),new Vector3(...y),new Vector3(...n)))
  handle.position.copy(edit.center)
  views.scene.add(handle)
  handle.updateMatrixWorld()
  const inverse=handle.matrixWorld.clone().invert(), delta=new Matrix4()
  const control=new TransformControls(view.camera,overlay), helper=control.getHelper()
  control.setMode(mode)
  control.setSpace('local')
  control.setSize(.8)
  views.scene.add(helper)
  control.attach(handle)
  let closed=false
  function release() {
    if (closed) return
    closed=true
    control.detach()
    views.scene.remove(helper,handle)
    control.dispose()
    overlay.remove()
    preview.close()
    views.draw()
  }
  control.addEventListener('change',()=>{if(!closed)views.draw()})
  control.addEventListener('objectChange',()=>{
    try {
      handle.updateMatrixWorld()
      edit.apply(delta.multiplyMatrices(handle.matrixWorld,inverse))
      preview.update()
    } catch(error) {release();onEnd(false,error)}
  })
  control.addEventListener('mouseUp',()=>{
    // The controls finish their own pointer-release dispatch before disposal.
    queueMicrotask(()=>{
      if (closed) return
      release()
      try { onEnd(edit.commit()) } catch(error) {onEnd(false,error)}
    })
  })
  overlay.addEventListener('pointercancel',()=>{release();onEnd(false)})
  for (const name of ['pointerdown','pointermove','pointerup','mousedown','mousemove','mouseup','wheel'])
    overlay.addEventListener(name,event=>event.stopPropagation())
  views.draw()
  return {close:release}
}
