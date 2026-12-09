// OpenCascade runs in an independent WASM heap. Geometry crosses the boundary
// as NURBS control points, weights, knots and individual trimming curves.
let active, pending
const needsSolid = new Set(['goldMeshBrep','goldSolidDifference','goldFilletEdge','goldSplitBrep','goldBrepCurve','goldTrimBrep','goldPatch'])
function needsKernel(graph) {
  return graph?.nodes?.some(n=>needsSolid.has(n.type) || needsKernel(n.params?.definition))
}
async function start() {
  if(typeof document==='undefined') {
    const name='replicad-opencascadejs', fsModule='node:fs/promises', moduleName='node:module'
    const [{default:factory},{readFile},{createRequire}]=await Promise.all([import(name),import(fsModule),import(moduleName)])
    const wasmBinary=await readFile(createRequire(import.meta.url).resolve(name+'/wasm'))
    return factory({wasmBinary})
  }
  const load=(src)=>new Promise((resolve,reject)=>{
    const s=document.createElement('script');s.src=src
    s.onload=()=>{s.remove();resolve()}
    s.onerror=()=>{s.remove();reject(Error('No s’ha pogut carregar '+src+'.'))}
    document.head.append(s)
  })
  // Separate, replaceable app assets. Loading as local scripts also works in a
  // file:// WKWebView with Traça's offline policy. The old combined bundle is
  // accepted if it already provided the payload alongside the loader.
  if(typeof globalThis.goldOccFactory!=='function')await load('kernel-occ.js')
  if(typeof globalThis.goldOccWasm!=='string')await load('kernel-occ-wasm.js')
  if(typeof globalThis.goldOccFactory!=='function' || typeof globalThis.goldOccWasm!=='string')
    throw Error('Carregador o binari incompatible d’OpenCascade.')
  const binary=Uint8Array.from(atob(globalThis.goldOccWasm),c=>c.charCodeAt(0))
  // Chromium rejects synchronous instantiation of large modules on the UI
  // thread. Emscripten waits for its callback, so preserve the no-fetch loading
  // path while compiling/instantiating asynchronously.
  const module=await new Promise((resolve,reject)=>{
    Promise.resolve(globalThis.goldOccFactory({
      instantiateWasm(imports,ready) {
        WebAssembly.instantiate(binary,imports)
          .then(({instance,module})=>ready(instance,module))
          .catch(reject)
        return {}
      },
    })).then(resolve,reject)
  })
  globalThis.goldOccWasm=null
  return module
}
export function getGoldSolidKernel() { return active }
export function loadGoldSolidKernel() {
  if(!pending)pending=start().then(m=>(active=m),e=>{pending=undefined;throw e})
  return pending
}
export function prepareGoldSolidKernel(graph) {
  if(needsKernel(graph))return loadGoldSolidKernel()
}
