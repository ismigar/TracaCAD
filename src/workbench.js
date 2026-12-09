import { prepareGoldSolidKernel } from './gold-solid-kernel.js'
import {macroDigest} from './cad-walkabout.js'
import shippedToolbars from './default-toolbars.json' with { type: 'json' }
import workshop from '../Exemples/Taller.tracaext.json' with { type: 'json' }
import { retainGraphOriginal, recoverGraphOriginal, graphImportCoverage } from './graph-original.js'
import { encodeImportedGH } from './gh-port-save.js'
import { encodeGraphGHX } from './ghx-write.js'
import { GraphEditor } from './graph-editor.js'
import { parseGraphJSON, stringifyGraph } from './graph-json.js'
import { components, blankGraph, exampleGraph, validateGraph } from './graph.js'
import { showGraphPlayer } from './graph-player-ui.js'
import { addGraphGeometry } from './graph-geometry.js'
import { parseGrasshopper, parseGrasshopperUserObject } from './gh-files.js'
import { ExtensionRegistry, parseRhinoAliases, parseRhinoToolbar, rhinoSteps } from './extensions.js'
import { parseGrasshopper2, encodeGrasshopper2, prepareGrasshopper2Geometry } from './gh2-files.js'
import { getKernel } from './interop-3dm9.js'
import { recognizeSculptPackage, sculptAdapterManifests } from './sculpt-package.js'
import {
  goldLibraryId, goldLibraryManifest, goldToolbarResolver, parseGoldArchive,
  readGoldGraph, readLocalGoldAssets, removeGoldGraphs, storeGoldGraphs,
} from './jewelry-packages.js'
import { parseCompiledPlugin, matchesPreviousMathComponents, restoredMathComponents20 } from './release-compiled-gh.js'
import { parseYak, parseRhi } from './yak-files.js'
import { importMeshFile, exportMeshFile } from './mesh-files.js'
import { exportFabricationDXF, exportFabricationSTEP } from './cad-fabrication-export.js'
import { geometryFor } from './display.js'
import { graphPreviewItems } from './graph-preview-items.js'
import { Model } from './model.js'
import { isKnownCommand } from './commands.js'

const bundledBars = shippedToolbars.manifest
// Identify the normalized packages distributed with earlier releases before updating them.
// A user may have edited a manifest while keeping its original package ID.
const recentToolbarDigests = new Map([
  [2146,'f7751791206fe67201c4050d2b6bd84d26f54dcf1e9bea659d05bbd93da32073'],
  [2150,'3f1b6d4dae850c1ce4b443787b4f8cb3f38aedfd4eb6bb148fec24edb0762b1e'],
  [2151,'a0db0aa124d666c344c5e67ec64576c22b028c9c9cf144b49a0e2e30e67e285f'],
  [2152,'8e93a323d5862af95cfcaf0d183e008cad51115235223e68cbad6aaa2ecb9eb7'],
  [2154,'6c1bf1dd2a543b3b5b39318f389a9ff006ce55e47f39da7dc52c1d273a327c89'],
  [2155,'02343c95079b0f04396c75c397bd1ae61c64d3e6d86318048d8eb608f0144234'],
  [2160,'69d05ec094ca1a93659e35d40999ebdfe35f7e8f92b096c33b2658b00fec483a'],
  [2162,'370f9c025562faf5692ba96565e4d4fc584ce9b8d1fa3389ad190a607a611341'],
  [2165,'bab328ced1105a42e0632d43e4d082b42d8256470c1f2d8898ecf017143629b7'],
  [2167,'23dcdad21d9ab273c7ae66f950845f65c3ec89dced74996b1a92e46112497da6'],
  [2169,'53cae2f3b8d126f7097537ab97c3bccc14f434e7002c0dc58f790a1f1b0e9d2e'],
  [2170,'317643e2428f8286de97b47854acafb51bfb6c3e8d9dbcd8b43f192a4d005eef'],
  [2171,'09eef5cb942632bb54f5c37b9d282db3f9227fa7a9c9e57aec5355e729894da3'],
  [2173,'c976e8272c53677eae56453521406610417a331695b2cafbb218bd1b582adfe1'],
  [2174,'acf4a744918a54c79932afce031b5dc750dc69df0b4c8244b2151421bcc806ad'],
  [2175,'b17dcee7cff709c84485613c58a4b8848afc93a42b008fe7f1a5196e45032f8c'],
  [2176,'5c42f03a33fbdda83a449ff2753b38ea62e7d6a63fdc20603261f5fd9cba336e'],
  [2177,'c9361eabd5daab7103e1f0b429c0f055ee349e2b322d62e029b8338255395c7d'],
  [2178,'daf1dd85a0558a18f22b6daa3d41f32f52c64513f803433b4b43081f48e737dc'],
  [2179,'18dd432c051d287055ee6cfab997e0e3323cfebe47ad5aa90f69dc4aea24162a'],
  [2181,'5f23788108e751564d741e4208b823889fec13b9f457a14da02816acf76bf6ad'],
  [2182,'a8e912eaa1f024c6351792d0ba679042072b4a20e37b9e8ea1fea0d63183f9f2'],
])
export function matchesRecentBuiltInToolbars(manifest) {
  if (manifest?.id!==bundledBars.id) return false
  const hash=recentToolbarDigests.get(manifest.commands?.length)
  return Boolean(hash) && macroDigest(JSON.stringify(manifest))===hash
}
export function matchesToolbars17(manifest) {
  if(manifest?.id!==bundledBars.id||manifest.commands?.length!==1523)return false
  const text=JSON.stringify(manifest)
  return text.length===304582 && macroDigest(text)==='da9e42f3635a78ea8dcea634832b52257f5cec3d475bf02d3ee20b53ddb3a41d'
}
export function matchesToolbars18(manifest) {
  if(manifest?.id!==bundledBars.id||manifest.commands?.length!==1865)return false
  const text=JSON.stringify(manifest)
  return text.length===360686 && macroDigest(text)==='a83e569b7c6b1f3b58e08c1c31411547bcaa98cdf1eac57ec78038431a09c6d1'
}
export function matchesToolbars19(manifest) {
  if(manifest?.id!==bundledBars.id||manifest.commands?.length!==2039)return false
  const text=JSON.stringify(manifest)
  return text.length===388483 && macroDigest(text)==='f93c46fb8f66e010c123310fa1bec9940fec53b583244c89a1ae8539858fdef4'
}
export function matchesToolbars20(manifest) {
  if(manifest?.id!==bundledBars.id||manifest.commands?.length!==2094)return false
  const text=JSON.stringify(manifest)
  return text.length===397209 && macroDigest(text)==='27c4a73812f6a431b19521ef2e40847946ffa8ad6fb746d336d07a1cef5ade5c'
}
export function matchesToolbars21(manifest) {
  if(manifest?.id!==bundledBars.id || manifest.commands?.length!==2105)return false
  const text=JSON.stringify(manifest)
  return text.length===399063 && macroDigest(text)==='3ecaa1c55464809171112a9cb14f7a664a6fe174d7ce8d7727ff6fb6d7663cd1'
}
export function matchesToolbars22(manifest) {
  if(manifest?.id!==bundledBars.id || manifest.commands?.length!==2115)return false
  const text=JSON.stringify(manifest)
  return text.length===400649 && macroDigest(text)==='b3817e7c695de6068d1ef1a46f0fab6fd325807b79805162f8f5e08e51a381b3'
}
function matchesToolbars234(manifest) {
  if (manifest?.id !== bundledBars.id || manifest.commands?.length !== 2132) return false
  const text = JSON.stringify(manifest)
  return text.length === 403519 && macroDigest(text) === '89e5f117259d0a7c97078f4df854749a40476540f77004f70a0bd0900d3ded34'
}
function matchesToolbars239(manifest) {
  if (manifest?.id !== bundledBars.id || manifest.commands?.length !== 2134) return false
  const text = JSON.stringify(manifest)
  return text.length === 403825 && macroDigest(text) === '9257601297ce2944b0ee6be1cf6125703c6ee5b2dac9acbfb3c3ac62fb01edb8'
}
function matchesToolbars242(manifest) {
  if (manifest?.id !== bundledBars.id || manifest.commands?.length !== 2135) return false
  const text = JSON.stringify(manifest)
  return text.length === 404000 && macroDigest(text) === '2c22e4acaff31959351385d9a9b49d361fef56f5c9972319bd5e40d8a46ebb47'
}
function matchesToolbars246(manifest) {
  if (manifest?.id !== bundledBars.id || manifest.commands?.length !== 2137) return false
  const text = JSON.stringify(manifest)
  return text.length === 404341 && macroDigest(text) === 'b7fc5dcd189046ef575bf349a747efac78a895a1c8ab537f93e50f5a5fb77702'
}
function matchesToolbars247(manifest) {
  if (manifest?.id !== bundledBars.id || manifest.commands?.length !== 2139) return false
  const text = JSON.stringify(manifest)
  return text.length === 404665 && macroDigest(text) === '2fda3d290fe36b3cde40dbf66f33d6fddd38807c5d7a578d3df95d53660d1c94'
}
export function matchesToolbars254(manifest) {
  if (manifest?.id !== bundledBars.id || manifest.commands?.length !== 2145) return false
  const text = JSON.stringify(manifest)
  return text.length === 405698 && macroDigest(text) === '745742601ae9023eefea13928a91e4614085d7210c81c46e4338f6e9e2269b01'
}
function matchesToolbars250(manifest) {
  if (manifest?.id !== bundledBars.id || manifest.commands?.length !== 2143) return false
  const text = JSON.stringify(manifest)
  return text.length === 405276 && macroDigest(text) === 'b8a4691bb03fb705d2184729411cc28e0625c59ce2d846bbe70d40a2e18e04a7'
}
function matchesToolbars249(manifest) {
  if (manifest?.id !== bundledBars.id || manifest.commands?.length !== 2142) return false
  const text = JSON.stringify(manifest)
  return text.length === 405121 && macroDigest(text) === '0f18ab7fdaf2f74f4b3baa1ac6f5ea78d63bfa9326050ec891a7a4094c43bfaa'
}
function matchesToolbars248(manifest) {
  if (manifest?.id !== bundledBars.id || manifest.commands?.length !== 2140) return false
  const text = JSON.stringify(manifest)
  return text.length === 404819 && macroDigest(text) === 'a67d9add793dc12ba7fc879f286b135310488e9be7f629e0ef9ed0c7d6740ac3'
}
function matchesToolbars228(manifest) {
  if (manifest?.id !== bundledBars.id || manifest.commands?.length !== 2131) return false
  const text = JSON.stringify(manifest)
  return text.length === 403361 && macroDigest(text) === '6627c37333e0ee2a90929ca8bd824bbae9e36a7cc964f838c7a393fe60567137'
}
function matchesToolbars223(manifest) {
  if (manifest?.id !== bundledBars.id || manifest.commands?.length !== 2130) return false
  const text = JSON.stringify(manifest)
  return text.length === 403193 && macroDigest(text) === '586bbc424c7cf554ad05c2f7084a11c98e55ef0412bf4d5c2af559a04ed71706'
}
function matchesToolbars220(manifest) {
  if (manifest?.id !== bundledBars.id || manifest.commands?.length !== 2128) return false
  const text = JSON.stringify(manifest)
  return text.length === 402878 && macroDigest(text) === '4749c02774f6e050402e34604c024e6828d6782b8ea82247c8d2191da0718d1c'
}
function matchesToolbars218(manifest) {
  if (manifest?.id !== bundledBars.id || manifest.commands?.length !== 2127) return false
  const text = JSON.stringify(manifest)
  return text.length === 402717 && macroDigest(text) === '79c5749413c1bc5eacba33d2b02d00a23b50c0141f58b05a0535ea74ed7c8ac7'
}
function matchesToolbars217(manifest) {
  if (manifest?.id !== bundledBars.id || manifest.commands?.length !== 2125) return false
  const text = JSON.stringify(manifest)
  return text.length === 402378 && macroDigest(text) === '3ccb2d211adbf87ba566cab3fa68c31d3a18c5e50b48fddc02b2fec60bde9f78'
}
function matchesToolbars214(manifest) {
  if (manifest?.id !== bundledBars.id || manifest.commands?.length !== 2124) return false
  const text = JSON.stringify(manifest)
  return text.length === 402206 && macroDigest(text) === '88bb7d9c583c224c2f5ba80e6615d49b6c0851f2cd4338c2615d2d41db6ae224'
}
export function matchesToolbars213(manifest) {
  if (manifest?.id !== bundledBars.id || manifest.commands?.length !== 2122) return false
  const text = JSON.stringify(manifest)
  return text.length === 401855 && macroDigest(text) === 'b577e2b181300a7e537ed23b0bc8ed38386d9a98460b1ff0b0e9575825a5ac78'
}
export function matchesToolbars28(manifest) {
  if (manifest?.id !== bundledBars.id || manifest.commands?.length !== 2120) return false
  const text = JSON.stringify(manifest)
  return text.length === 401531 && macroDigest(text) === '53cca800fb814123c09787a34707a3f551688908094e88ec340bdd2644ab99a8'
}
export function matchesToolbars23(manifest) {
  if (manifest?.id !== bundledBars.id || manifest.commands?.length !== 2118) return false
  const text = JSON.stringify(manifest)
  return text.length === 401147 && macroDigest(text) === 'da3feb8682a4cd154574b5c8cc25ef3660a4198c44a00d36847068fddafdbdad'
}
function matchesRelease(manifest, length, fingerprint) {
  const json = JSON.stringify(manifest)
  if (json.length !== length) return false
  let hash = 0x811c9dc5
  for (let i = 0; i < json.length; i++) hash = Math.imul(hash ^ json.charCodeAt(i), 0x01000193)
  return hash >>> 0 === fingerprint
}
const el = (tag, cls = '', s = '') => {
  const e = document.createElement(tag)
  e.className = cls
  e.textContent = s
  return e
}
const btn = (s, fn) => {
  const b = el('button', '', s)
  b.type = 'button'
  b.onclick = fn
  return b
}
const ascii = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'preset'
const ext = (s) => s.split('.').at(-1).toLowerCase()
const decoder = new TextDecoder()
const filters = {
  graph: '.gh,.ghx,.ghz,.tgraph',
  plugins: '.zip,.tracaext,.json,.txt,.rui,.yak,.rhi,.ghuser,.gha,.rhp',
  mesh: '.obj,.stl',
  all: '.3dm,.zip,.gh,.ghx,.ghz,.ghuser,.tgraph,.tracaext,.json,.txt,.rui,.yak,.rhi,.gha,.rhp,.stl,.obj',
}
export class Workbench {
  constructor(h) {
    this.h = h
    this.registry = new ExtensionRegistry([], isKnownCommand)
    this.lastReport = null
    this.previewModel = new Model(h.model.r)
    this.editor = new GraphEditor(document.querySelector('#graph-workbench'), {
      registry: () => this.registry,
      kernel: h.model.r,
      model: h.model,
      goldFiles: () => this.goldFiles(),
      goldSelection: () => h.ids(),
      goldChanged: ids => h.changed(ids),
      readGoldAsset: path => this.readGoldAsset(path),
      dialog: h.dialog,
      notice: h.notice,
      open: () => this.pick('graph'),
      save: (g) =>
        this.saveFile(
          new TextEncoder().encode(stringifyGraph({ format: 'traca-graph', version: 1, ...g }, 2)),
          ascii(g.name) + '.tgraph',
          'tgraph',
        ),
      saveGHZ: (g) => {
        try {
          this.saveFile(encodeGrasshopper2(g), ascii(g.name) + '.ghz', 'ghz')
        } catch (e) {
          h.notice(e.message, true)
        }
      },
      saveOriginal: (g) => {
        try {
          const { bytes, name, format } = recoverGraphOriginal(g)
          this.saveFile(bytes, name, format)
        } catch (e) {
          this.h.notice(e.message, true)
        }
      },
      importCoverage: (g) => graphImportCoverage(g, this.registry),
      saveGH: g => this.exportGrasshopper(g, 'gh'),
      saveGHX: g => this.exportGrasshopper(g, 'ghx'),
      framePreview: () => {
        this.fitOnPreview = true
      },
      commit: (text) => {
        h.model.change(() => h.model.graphText(text))
        h.changed()
      },
      resolveReference: (id, type) => this.resolveRef(id, type),
      references: (type) => {
        const ids = h.ids()
        if (!ids.length) throw Error('Selecciona primer geometria al model.')
        for (const id of ids) this.resolveRef(id, type)
        return ids
      },
      preview: (values) => this.preview(values),
      bake: (values) => {
        try {
          const ids = h.model.change(() => values.map((v) => addGraphGeometry(h.model, v)))
          h.changed(ids)
          h.notice(ids.length + ' objectes afegits a la capa activa.')
        } catch (e) {
          h.notice(e.message, true)
        }
      },
    })
    if (!window.webkit?.messageHandlers?.documentAction) {
      try {
        this.restore(localStorage.getItem('traca.extensions'))
      } catch (e) {
        h.notice(e.message, true)
      }
    }
  }
  resolveRef(id, type) {
    return this.h.model.withObject(id, (geom) => {
      const kind = this.h.model.types.get(geom.objectType.value)
      if (type === 'pointParam') {
        if (kind !== 'Point') throw Error('Cal seleccionar un punt.')
        return { kind: 'point', p: geom.location }
      }
      if (kind !== 'Curve' || (type === 'lineParam' && !geom.isLinear(1e-8)))
        throw Error('La geometria seleccionada no correspon al paràmetre.')
      return { kind: 'shape', op: 'Reference', args: [id] }
    })
  }
  reload() {
    const old = this.editor.lastText,
      text = this.h.model.graphText()
    this.editor.load(text)
    if (text !== old && text) {
      const graph = this.editor.graph
      const gold = graph.goldResourcePath || graph.nodes?.some(n=>n.type?.startsWith('gold')) ? Promise.all([
        getKernel().then(k => { this.h.model.subdKernel = k }),
        this.ensureGoldAssets(),
      ]) : null
      this.preparedGraph = Promise.all([gold, prepareGoldSolidKernel(graph), prepareGrasshopper2Geometry(graph, getKernel)])
        .then(() => {
          if (this.editor.graph === graph && this.editor.visible) this.editor.solve()
        })
        .catch((e) => this.h.notice(e.message, true))
    } else if (text !== old) this.preparedGraph = null
    if (
      text === old &&
      this.editor.visible &&
      this.editor.graph.nodes.some((n) => n.params?.references?.length)
    )
      this.editor.solve()
  }
  preview(values) {
    const views = this.h.views
    const version = (this.previewVersion || 0) + 1
    this.previewVersion = version
    if (this.previewFrame) cancelAnimationFrame(this.previewFrame)
    if (!values.length) {
      views.graphPreview([])
      return
    }
    this.previewFrame = requestAnimationFrame(() => {
      if (version !== this.previewVersion) return
      const m = this.previewModel
      m.newDocument()
      try {
        const { items, skipped, failure } = graphPreviewItems(values, v => geometryFor(m, addGraphGeometry(m, v, this.h.model)))
        views.graphPreview(items)
        if (items.length && this.fitOnPreview) {
          this.fitOnPreview = false
          views.fit()
        }
        if (failure) this.h.notice('Previsualització · ' + failure, true)
        else if (skipped) this.h.notice('La vista mostra ' + (values.length - skipped) + ' de ' + values.length + ' objectes. El graf conserva el resultat complet.')
      } catch (e) {
        views.graphPreview([])
        this.h.notice('Previsualització · ' + e.message, true)
      }
    })
  }
  restore(text) {
    const previous = typeof text === 'string' ? JSON.parse(text) : text
    const list = previous ?? []
    let upgraded = previous == null, addAdapters = previous == null
    for (const item of list) {
      const m = item.manifest
      const mathUpdate = restoredMathComponents20(m)
      if (mathUpdate) { item.manifest = mathUpdate; upgraded = true }
      if (m?.id === bundledBars.id && (matchesRecentBuiltInToolbars(m) || matchesToolbars254(m) || matchesToolbars250(m) || matchesToolbars249(m) || matchesToolbars248(m) || matchesToolbars247(m) || matchesToolbars246(m) || matchesToolbars242(m) || matchesToolbars239(m) || matchesToolbars234(m) || matchesToolbars228(m) || matchesToolbars223(m) || matchesToolbars220(m) || matchesToolbars218(m) || matchesToolbars217(m) || matchesToolbars214(m) || matchesToolbars213(m) || matchesToolbars28(m) || matchesToolbars23(m) || matchesToolbars22(m) || matchesToolbars21(m) || matchesToolbars20(m) || matchesToolbars19(m) || matchesToolbars18(m) || matchesToolbars17(m) || matchesRelease(m, 136470, 0x70fe18d9) || matchesRelease(m, 172533, 0x287a258f) || matchesRelease(m,202105,0x2f484098) || matchesRelease(m,238830,0xce38c841) || matchesRelease(m,269897,0xfcee9c9d))) {
        addAdapters = true
        item.manifest = bundledBars
        upgraded = true
      }
      if (
        m?.id === 'aliases.acadaliasesforrhino' &&
        (matchesRelease(m, 2160, 0xb45ac3d7) || matchesRelease(m,2489,0xad46cbd1))
      ) {
        const added = [
          ['3DO', "'_RotateView"],
          ['ORBIT', "'_RotateView"],
          ['P', "'_Pan"],
          ['V', '! _NamedView'],
          ['Z', "'_Zoom"],
          ['3A','! _Array'],['AR','! _Array'],['CH','! _Properties'],['DIV','! _Divide'],
          ['LA','! _Layer'],['MA','! _Properties'],['MO','! _Properties'],
          ['SPLINE','! _InterpCrv'],['SPL','! _InterpCrv'],
        ]
        item.manifest = {
          ...m,
          commands: [
            ...m.commands,
            ...added.filter(([label])=>!m.commands.some(c=>c.id===label.toLowerCase())).map(([label, step]) => ({
              id: label.toLowerCase(),
              label,
              dialect: 'rhino',
              steps: [step],
            })),
          ],
        }
        upgraded = true
      }
    }
    if (addAdapters) for (const manifest of sculptAdapterManifests) {
      if (!list.some(entry=>entry.manifest.id===manifest.id)) list.push({manifest,enabled:true})
    }
    this.registry = new ExtensionRegistry(list, isKnownCommand)
    if (upgraded) {
      this.persist(this.registry)
      return
    }
    this.h.refreshTools?.(this.registry)
    this.editor?.refreshPalette()
    if (this.editor?.visible) this.editor.render()
    this.refreshLocalGoldAssets()
  }
  persist(next = this.registry) {
    const json = JSON.stringify(next.serialize())
    if (!this.h.post('extensions', { json })) localStorage.setItem('traca.extensions', json)
    this.registry = next
    this.h.refreshTools?.(next)
    this.editor.refreshPalette()
    if (this.editor.visible) this.editor.render()
    this.refreshLocalGoldAssets()
  }
  goldFiles() {
    if (!this.registry.list().some(p => p.id === goldLibraryId && p.enabled)) return []
    return [...(this.goldAssets?.keys() ?? []), ...this.registry.commands().filter(c => c.packageId === goldLibraryId).map(c => c.resource)]
  }
  async ensureGoldAssets() {
    if (this.goldAssets || !this.registry.list().some(p => p.id === goldLibraryId && p.enabled)) return
    if (!this.goldAssetsLoading) {
      const loading = readLocalGoldAssets().then(assets => {
        if (this.goldAssetsLoading === loading) this.goldAssets = assets
      }).finally(() => {
        if (this.goldAssetsLoading === loading) this.goldAssetsLoading = null
      })
      this.goldAssetsLoading = loading
    }
    await this.goldAssetsLoading
  }
  refreshLocalGoldAssets() {
    if (this.goldAssets || !this.registry.list().some(p => p.id === goldLibraryId && p.enabled)) return
    this.ensureGoldAssets().then(() => {
      if (this.editor?.visible) this.editor.render()
    }).catch(e => this.h.notice(e.message, true))
  }
  async readGoldAsset(name) {
    await this.ensureGoldAssets()
    const key = String(name).replaceAll('\\', '/').toLowerCase()
    const found = this.goldFiles().find(f => f.toLowerCase() === key)
    if (!found) throw Error('El fitxer no és a la biblioteca G Gold activada.')
    if (/\.gh$/i.test(found)) return readGoldGraph(found)
    const value = this.goldAssets.get(found)
    if (!value) throw Error('El recurs local no està disponible. Torna a importar el ZIP.')
    return value.slice()
  }
  unloadGraph() {
    this.pendingGoldGraph = null
    this.editor.show(false)
    this.editor.lastText = undefined
    this.editor.load('')
    this.preparedGraph=null
  }
  command(raw) {
    const cmd = this.registry.command(raw)
    if (!cmd) return false
    if (cmd.dialect==='gold-action') {this.h.goldAction(cmd.action);return true}
    if (cmd.dialect === 'graph-resource') {
      const library = this.registry.list().find(p => p.id === goldLibraryId)
      if (!library?.enabled) throw Error('Importa i activa el ZIP de definicions de Grasshopper Gold al gestor de connectors.')
      const ticket = Symbol(), doc = this.h.model.doc, revision = this.h.model.revision
      this.pendingGoldGraph = ticket
      const current = () => this.pendingGoldGraph === ticket && this.h.model.doc === doc
        && this.h.model.revision === revision && this.registry.list().some(p => p.id === goldLibraryId && p.enabled)
        && this.registry.command(raw)?.resource === cmd.resource
      readGoldGraph(cmd.resource)
        .then(bytes => this.importFile(bytes, cmd.resource.split('/').at(-1), current, cmd.resource))
        .catch(e => this.h.notice(e.message, true))
      return true
    }
    return this.runMenuSteps((run, view) => this.registry.invoke(raw, run, view))
  }
  menuScript(script) {
    return this.runMenuSteps((run, view) => rhinoSteps(script, view).forEach(run))
  }
  runMenuSteps(invoke) {
    const { model, views } = this.h, previous = this.h.ids()
    try {
      model.change(() => {
        invoke(
          (step) => {
            this.h.run(step)
            return true
          },
          { name: views.active, axes: views.axes() },
        )
      }, true)
      this.h.changed()
      return true
    } catch (e) {
      this.h.cancel()
      this.h.changed(previous)
      throw e
    }
  }
  playGraph() {
    const model=this.h.model, original=model.doc
    return showGraphPlayer({
      dialog:this.h.dialog,
      addGeometry:(geometry)=>{
        if(model.doc!==original)throw Error('El document actiu ha canviat. Torna a obrir el reproductor.')
        const ids=model.change(()=>geometry.map(value=>addGraphGeometry(model,value)))
        this.h.changed(ids)
        return ids.length
      },
    })
  }
  pick(kind) {
    if (this.h.post('pick', { kind })) return
    const i = el('input')
    i.type = 'file'
    i.accept = filters[kind] || filters.all
    i.onchange = async () => {
      const f = i.files[0]
      if (f)
        try {
          await this.importFile(new Uint8Array(await f.arrayBuffer()), f.name)
        } catch (e) {
          this.h.notice(e.message, true)
        }
    }
    i.click()
  }
  async exportGrasshopper(graph, format) {
    try {
      const bytes = graph.ghPortArchive
        ? await encodeImportedGH(graph, format)
        : format === 'ghx' ? encodeGraphGHX(graph) : null
      if (!bytes) throw Error('L’exportació GH binària requereix una definició GH1 importada amb ports variables.')
      this.saveFile(bytes, ascii(graph.name) + '.' + format, format)
    } catch (e) {
      this.h.notice(e.message, true)
    }
  }
  saveFile(bytes, name, suffix) {
    if (this.h.post('export', { bytes: this.h.encode(bytes), name, suffix })) return
    const a = el('a')
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }))
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  downloadMesh(format, scope = 'selected') {
    const all = this.h.model.entries(),
      ids =
        scope === 'selected'
          ? this.h.ids()
          : all
              .filter(
                (e) =>
                  e.visible &&
                  (scope !== 'bodies' || ['Brep', 'Mesh', 'Extrusion', 'Surface'].includes(e.kind)),
              )
              .map((e) => e.id)
    if (!ids.length) throw Error('La tria no conté geometria exportable.')
    return exportMeshFile(this.h.model, ids, format)
  }
  downloadFabrication(format, scope = 'selected') {
    if(format!=='dxf'&&format!=='step')throw Error('Format de fabricació desconegut.')
    if(!['selected','visible','compatible'].includes(scope))throw Error('Àmbit d’exportació desconegut.')
    const kinds=format==='dxf'?['Curve']:['Brep','Extrusion']
    const ids=scope==='selected'?this.h.ids():this.h.model.entries()
      .filter(e=>e.visible&&(scope!=='compatible'||kinds.includes(e.kind))).map(e=>e.id)
    return (format==='dxf'?exportFabricationDXF:exportFabricationSTEP)(this.h.model,ids)
  }
  exportDialog() {
    const form = el('form', 'ge-props'),
      format = el('select'),
      scope = el('select')
    format.setAttribute('aria-label','Format')
    scope.setAttribute('aria-label','Objectes')
    for (const [v, s] of [
      ['obj', 'Wavefront OBJ'],
      ['stl', 'STL binari'],
      ['stl-ascii', 'STL de text'],
      ['dxf', 'DXF 2D (mil·límetres)'],
      ['step', 'STEP de sòlids (mil·límetres)'],
    ])
      format.add(new Option(s, v))
    const fabrication=()=>['dxf','step'].includes(format.value)
    const updateScope=()=>{
      scope.replaceChildren()
      if (this.h.ids().length) scope.add(new Option('Selecció del model', 'selected'))
      if(fabrication())scope.add(new Option(format.value==='dxf'?'Corbes visibles':'Cossos B-rep i extrusions visibles','compatible'))
      scope.add(new Option('Tots els objectes visibles', 'visible'))
      if(!fabrication())scope.add(new Option('Superfícies, sòlids i malles visibles', 'bodies'))
    }
    format.onchange=updateScope
    updateScope()
    form.append(el('label', '', 'Format'), format, el('label', '', 'Objectes'), scope)
    const save = el('button', 'primary', 'Desa el fitxer…')
    form.append(save)
    const d = this.h.dialog('Exporta geometria', form)
    const exportData = async () => {
      const current=format.value, path=this.h.filename().replace(/\.3dm$/i, '')
      const suffix = fabrication() ? current : current.startsWith('stl') ? 'stl' : 'obj'
      const data=fabrication() ? await this.downloadFabrication(current,scope.value) : this.downloadMesh(current,scope.value)
      if(!d.open||!d.contains(form))return
      d.close()
      this.saveFile(data,path+'.'+suffix,suffix)
    }
    form.onsubmit = async e => {
      e.preventDefault()
      if(save.disabled)return
      save.disabled=true
      const label=save.textContent
      save.textContent='Exportant…'
      try {
        await exportData()
      } catch (err) {
        let msg = form.querySelector('.ge-warning')
        if (!msg) {
          msg = el('p', 'ge-warning')
          msg.setAttribute('role','alert')
          form.append(msg)
        }
        msg.textContent = err.message
      } finally {
        save.disabled=false
        save.textContent=label
      }
    }
  }
  async importFile(bytes, name, canReplace, resourcePath) {
    if (!canReplace) this.pendingGoldGraph = null
    const k = ext(name)
    if (k === '3dm') return this.h.openModel(bytes, name)
    if (k === 'stl' || k === 'obj') {
      const ids = this.h.model.change(() => importMeshFile(this.h.model, bytes, name))
      this.h.changed(ids)
      this.h.views.fit()
      this.h.notice(ids.length + ' objectes importats de ' + name + '.')
      return true
    }
    if (['gh', 'ghx', 'ghz', 'tgraph'].includes(k)) {
      const g =
        k === 'tgraph'
          ? parseGraphJSON(decoder.decode(bytes))
          : k === 'ghz'
            ? await parseGrasshopper2(bytes, name)
            : await parseGrasshopper(bytes)
      if (k === 'tgraph' && (g.format !== 'traca-graph' || g.version !== 1))
        throw Error('Versió de graf de Traça no admesa.')
      validateGraph(g)
      if (k === 'gh' || k === 'ghx') g.importedOriginal = retainGraphOriginal(bytes, name, k)
      if (resourcePath) g.goldResourcePath = resourcePath
      await prepareGoldSolidKernel(g)
      if (k === 'gh' || k === 'ghx' || g.goldResourcePath) {
        this.h.model.subdKernel ||= await getKernel()
        await this.ensureGoldAssets()
      }
      if (k !== 'gh' && k !== 'ghx') await prepareGrasshopper2Geometry(g, getKernel)
      if (!g.name || g.name === 'Grasshopper') {
        g.name = name.replace(/\.[^.]*$/, '')
        if (g.ghPortArchive) g.ghPortArchive.titleFallback = g.name
      }
      if (canReplace && !canReplace()) return false
      this.editor.replace(g, true)
      const coverage = graphImportCoverage(g, this.registry)
      const pending = this.editor.solved?.errors.size ?? 0
      this.h.notice('Graf obert · ' + name +
        (coverage.unsupported.length ? ' · ' + coverage.unsupported.length + ' blocs necessiten Rhino/Grasshopper' : '') +
        (pending ? ' · ' + pending + ' resultats pendents. Consulta els avisos del graf.' : ''))
      return true
    }
    const next = new ExtensionRegistry(this.registry.serialize(), isKnownCommand),
      reports = [],
      warnings = []
    const installOne = async (assetName, data, adapter=null) => {
      let result = adapter ?? await recognizeSculptPackage(data, assetName)
      if (!result) {
        if (['gha', 'rhp'].includes(ext(assetName))) {
          result = parseCompiledPlugin(data, assetName)
          warnings.push(...result.unsupported.map((x) => x.name + ' · ' + x.reason))
          if (!result.manifest) {
            warnings.push(...result.warnings)
            return
          }
        } else if (ext(assetName) === 'rui') {
          const resolver = await goldToolbarResolver(data)
          result = parseRhinoToolbar(data, assetName, resolver)
          if (resolver) {
            const graphs = result.manifest.commands.filter(c => c.dialect === 'graph-resource').length
            result.warnings.unshift(graphs + ' enllaços obren definicions originals amb el ZIP de definicions Grasshopper Gold instal·lat i actiu.')
          }
        } else if (ext(assetName) === 'txt') result = parseRhinoAliases(data, assetName)
        else result = { manifest: JSON.parse(decoder.decode(data)), warnings: [] }
      }
      warnings.push(...result.warnings)
      if (result.manifest.commands?.length || result.manifest.components?.length) {
        const previous = next.list().find((p) => p.id === result.manifest.id)
        const priorMath = previous && result.assembly?.name === 'MathComponents' && matchesPreviousMathComponents(
          next.serialize().find(p=>p.manifest.id===previous.id)?.manifest, result.manifest)
        if (previous && (result.coverage?.adapter || priorMath || ['rui', 'txt'].includes(ext(assetName)))) next.remove(previous.id)
        const id = next.install(result.manifest)
        if (previous && !previous.enabled) next.setEnabled(id, false)
        reports.push({ name: result.manifest.name, id, coverage: result.coverage })
      } else warnings.push('Cap ordre compatible a ' + assetName + '.')
    }
    const adapter = ['rhi','zip'].includes(k) ? await recognizeSculptPackage(bytes,name) : null
    if (adapter) await installOne(name,bytes,adapter)
    else if (k === 'zip') {
      const archive = await parseGoldArchive(bytes)
      if (!archive) throw Error('Aquest ZIP no correspon als paquets públics de barres o definicions Grasshopper Gold v1 reconeguts.')
      if (archive.type === 'toolbars') {
        for (const asset of archive.resources) await installOne(asset.name, asset.bytes)
        warnings.push(...archive.unsupported.map(path => 'Dependència externa · ' + path))
      } else {
        const manifest = goldLibraryManifest(archive.resources), previous = next.list().find(p => p.id === manifest.id)
        if (previous) next.remove(previous.id)
        const id = next.install(manifest)
        if (previous && !previous.enabled) next.setEnabled(id, false)
        await storeGoldGraphs(archive.resources, archive.assets)
        this.goldAssetsLoading = null
        this.goldAssets = new Map(archive.assets.map(file => [file.name, file.bytes]))
        reports.push({ name: manifest.name, id, coverage: { definitions: archive.resources.length } })
        warnings.push(archive.resources.length + ' definicions i ' + archive.assets.length +
          ' recursos desats només en aquest dispositiu. Els blocs que requereixen components externs apareixen als avisos del graf.')
      }
    } else if (k === 'yak' || k === 'rhi') {
      const archive = k === 'rhi' ? parseRhi(bytes) : parseYak(bytes, name, { compiled: true })
      warnings.push(...archive.warnings, ...archive.unsupported.map((s) => 'Sense executor · ' + s))
      for (const asset of archive.resources) {
        if (!['gha', 'rhp'].includes(ext(asset.name))) {
          await installOne(asset.name, asset.bytes)
          continue
        }
        try {
          await installOne(asset.name, asset.bytes)
        } catch (e) {
          warnings.push(asset.name + ' · ' + e.message)
        }
      }
    } else if (k === 'ghuser') {
      const preset = await parseGrasshopperUserObject(bytes)
      warnings.push(...preset.warnings)
      if (preset.type !== 'unsupported' && components[preset.type]) {
        const spec = components[preset.type],
          outputs = spec.outputs
        const nodes = [{ id: 'ghuser-preset', type: preset.type, x: 0, y: 0, params: preset.params }]
        const links = outputs.map((_, i) => {
          nodes.push({ id: 'out' + i, type: 'output', x: 210, y: i * 60, params: { index: i } })
          return { from: 'ghuser-preset', out: i, to: 'out' + i, input: 0 }
        })
        const manifest = {
          format: 'traca-extension',
          version: 1,
          id: 'ghuser-' + ascii(preset.name),
          name: preset.name,
          commands: [],
          components: [
            {
              id: 'preset',
              label: preset.name,
              inputs: [],
              outputs,
              graph: { name: preset.name, nodes, links },
            },
          ],
        }
        const id = next.install(manifest)
        reports.push({ name: preset.name, id })
      } else warnings.push('Aquest objecte d’usuari necessita un component que Traça encara no pot calcular.')
    } else if (['rui', 'txt', 'tracaext', 'json', 'gha', 'rhp'].includes(k)) await installOne(name, bytes)
    else throw Error('Format no admès · ' + k)
    if (reports.length) this.persist(next)
    this.lastReport = { name, packages: reports, warnings }
    this.manager()
    this.h.notice(
      reports.length ? 'Connector importat · ' + name : 'Fitxer inspeccionat. Cap eina executable a Traça.',
    )
    return true
  }
  manager() {
    const h = this.h,
      wrap = el('div', 'ext-stack'),
      actions = el('div', 'ext-actions'),
      imp = btn('Importa un connector…', () => this.pick('plugins'))
    imp.className = 'primary'
    actions.append(imp)
    wrap.append(actions)
    const pkgs = this.registry.list()
    if (!pkgs.some((p) => p.id === workshop.id)) {
      actions.append(
        btn('Afegeix les eines de taller', () => {
          const next = new ExtensionRegistry(this.registry.serialize(), isKnownCommand)
          next.install(workshop)
          this.persist(next)
          this.manager()
        }),
      )
    }
    if (!pkgs.length)
      wrap.append(
        el(
          'p',
          'empty',
          'Pots afegir eines des d’un paquet de Traça, una barra de Rhino, un fitxer d’àlies o un preset compatible.',
        ),
      )
    for (const p of pkgs) {
      const row = el('section', 'ext-row'),
        tools = el('div', 'ext-actions')
      row.append(
        el('h3', '', p.name),
        el('small', '', p.commands + ' ordres · ' + p.components + ' components'),
      )
      row.dataset.package = p.id
      const toggle = btn(p.enabled ? 'Desactiva' : 'Activa', () => {
        const next = new ExtensionRegistry(this.registry.serialize(), isKnownCommand)
        next.setEnabled(p.id, !p.enabled)
        this.persist(next)
        this.manager()
      })
      tools.append(
        toggle,
        btn('Desinstal·la', async () => {
          try {
            if (p.id === goldLibraryId) {
              await removeGoldGraphs()
              this.goldAssetsLoading = null
              this.goldAssets = null
            }
            const next = new ExtensionRegistry(this.registry.serialize(), isKnownCommand)
            next.remove(p.id)
            this.persist(next)
            this.manager()
          } catch (e) { h.notice(e.message, true) }
        }),
      )
      row.append(tools)
      if (p.enabled) {
        const list = el('details')
        list.append(el('summary', '', 'Eines del paquet'))
        const commands = this.registry.commands().filter((x) => x.packageId === p.id),
          nodes = this.registry.components().filter((x) => x.packageId === p.id)
        for (const cmd of commands)
          list.append(
            btn(cmd.label, () => {
              document.querySelector('#dialog').close()
              h.submit(cmd.key)
            }),
          )
        for (const n of nodes)
          list.append(
            btn(n.label, () => {
              document.querySelector('#dialog').close()
              this.editor.show(true)
              this.editor.add(n.key)
            }),
          )
        row.append(list)
      }
      wrap.append(row)
    }
    const report = this.lastReport
    if (report) {
      const details = el('details')
      details.open = !report.packages.length
      details.append(el('summary', '', report.name + ' · ' + report.warnings.length + ' avisos'))
      const ul = el('ul', 'ext-warning-list')
      for (const w of report.warnings) ul.append(el('li', '', w))
      details.append(ul)
      wrap.append(details)
    }
    h.dialog('Connectors', wrap)
  }
}
