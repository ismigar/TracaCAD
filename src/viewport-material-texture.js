import { Matrix3, Vector4 } from 'three'

const channels = {
  color: ['map_fragment','diffuseColor.rgb',true],
  emission: ['emissivemap_fragment','totalEmissiveRadiance',true],
  roughness: ['roughnessmap_fragment','roughnessFactor'],
  metallic: ['metalnessmap_fragment','metalnessFactor'],
  opacity: ['alphamap_fragment','diffuseColor.a'],
  alpha: ['alphamap_fragment','tracaCoverage'],
  bump: ['normal_fragment_maps','normal'],
}

export function usesMaterialShader(slot, spec, mapped) {
  return Boolean(channels[slot] && spec && (spec.projection || spec.kind==='checker2d' ||
    spec.channel>1 || mapped?.has(spec.channel||1) ||
    (slot==='alpha' && spec.path) || (slot!=='color' && slot!=='bump' && spec.rdk && spec.path)))
}

function supported(node, mapped) {
  return (!(node.channel > 1) || mapped.has(node.channel)) && node.matrix?.length === 6 && node.matrix.every(Number.isFinite) &&
    (node.kind === 'checker2d' ? node.arms.every(arm=>!arm.texture || supported(arm.texture,mapped)) : Boolean(node.path))
}

export function configureViewportMaterialTexture(material, specs, hasUV, frames, alpha=1, mapped=new Set()) {
  const uniforms = {}
  const declarations = []
  const functions = []
  const bitmaps = []
  const uniform = (type, name, value) => {
    declarations.push(`uniform ${type} ${name};`)
    return uniforms[name] = {value}
  }
  const projectors = new Set()
  const attributes = new Set()
  function projector(projection) {
    const box = projection === 'world-box'
    const name = box ? 'tracaBoxUV' : 'tracaWorldUV'
    if (projectors.has(projection)) return name
    projectors.add(projection)
    const frame = frames[projection] ?? [[1,0,0,0],[0,1,0,0],[0,0,1,0]].slice(0,box ? 3 : 2)
    const rows = frame.map((row,i) => {
      uniform('vec4', `${name}Row${i}`, new Vector4(...row))
      return `dot(p, ${name}Row${i})`
    })
    const position = frames[projection] ? 'tracaObjectPosition' : 'tracaWorldPosition'
    if (!box) functions.push(`vec2 ${name}() {
      vec4 p = vec4(${position}, 1.0);
      return vec2(${rows.join(', ')});
    }`)
    else {
      const linear = new Matrix3().set(...frame.flatMap(row=>row.slice(0,3)))
      uniform('mat3', 'tracaBoxNormal', linear.invert().transpose())
      functions.push(`vec2 ${name}() {
        vec4 p = vec4(${position}, 1.0);
        vec3 local = vec3(${rows.join(', ')});
        #ifdef FLAT_SHADED
          vec3 surface = cross(dFdx(${position}), dFdy(${position}));
          if (!gl_FrontFacing) surface = -surface;
        #else
          vec3 surface = tracaWorldNormal;
        #endif
        vec3 n = tracaBoxNormal * surface;
        if (all(equal(n, vec3(0.0)))) n = local;
        vec3 a = abs(n);
        if (a.x >= max(a.y, a.z)) return vec2(n.x < 0.0 ? -local.y : local.y, local.z);
        if (a.y >= a.z) return vec2(n.y < 0.0 ? local.x : -local.x, local.z);
        return vec2(n.z < 0.0 ? -local.x : local.x, local.y);
      }`)
    }
    return name
  }
  let count = 0
  function compile(node, root=false) {
    const name = `tracaTexture${count++}`
    uniform('mat3', `${name}Transform`, new Matrix3().set(...node.matrix, 0, 0, 1))
    const channel=node.channel || (root ? 1 : 0)
    let coordinate='uv'
    if (node.projection) coordinate=`${projector(node.projection)}()`
    else if (mapped.has(channel)) {
      coordinate=`tracaMappedUV${channel}`
      attributes.add(channel)
    }
    const mapUV = `vec2 mapped = (${name}Transform * vec3(${coordinate}, 1.0)).xy;`
    if (node.kind === 'checker2d') {
      const arms = node.arms.map((arm, i) => {
        const color = `${name}Ink${i}`
        uniform('vec4', color, new Vector4(...arm.color))
        if (!arm.texture) return `vec4 ink${i} = ${color};`
        const child = compile(arm.texture)
        const amount = `${name}Blend${i}`
        uniform('float', amount, arm.amount)
        return `vec4 detail${i} = ${child.name}(childUV);
          vec4 ink${i} = mix(${color}, vec4(mix(${color}.rgb, detail${i}.rgb, ${amount}), detail${i}.a), ${child.ready});`
      })
      functions.push(`vec4 ${name}(vec2 uv) {
        ${mapUV}
        vec2 childUV = mapped * ${node.remap ? '2.0' : '1.0'};
        ${arms.join('\n')}
        vec2 cell = floor(2.0 * mapped);
        return mix(ink1, ink0, mod(cell.x + cell.y, 2.0));
      }`)
      return {name, ready: '1.0'}
    }
    const sampler = `${name}Map`, ready = `${name}Ready`
    bitmaps.push({spec: node, map: uniform('sampler2D', sampler, null), ready: uniform('float', ready, 0)})
    functions.push(`vec4 ${name}(vec2 uv) {
      ${mapUV}
      vec4 texel = texture2D(${sampler}, mapped);
      return vec4(texel.rgb, ${node.alpha === false ? '1.0' : 'texel.a'});
    }`)
    return {name, ready}
  }
  const roots = new Set()
  const fragments = new Map()
  function append(chunk, code) {
    fragments.set(chunk,(fragments.get(chunk) ?? '')+code)
  }
  const inputUV = hasUV ? 'tracaMaterialUV' : 'vec2(0.0)'
  const gray = 'vec3(0.2126, 0.7152, 0.0722)'
  let coverage = ''
  for (const [slot,spec] of Object.entries(specs)) {
    if ((!hasUV && !spec.projection && !mapped.has(spec.channel||1)) || !supported(spec,mapped)) continue
    const root = compile(spec,true)
    roots.add(slot)
    const [chunk,target,color] = channels[slot]
    const name = `traca_${slot}`
    const sample = `vec4 ${name}Sample = ${root.name}(${inputUV});`
    if (slot==='bump') {
      uniform('float', 'tracaBumpDistance', .01*(spec.amount ?? 1))
      append(chunk,`
        ${sample}
        float tracaHeight = dot(traca_bumpSample.rgb, ${gray}) * tracaBumpDistance * ${root.ready};
        vec3 tracaDx = dFdx(-vViewPosition);
        vec3 tracaDy = dFdy(-vViewPosition);
        vec3 tracaSlopeX = cross(tracaDy, normal);
        vec3 tracaSlopeY = cross(normal, tracaDx);
        float tracaDet = dot(tracaDx, tracaSlopeX) * faceDirection;
        vec3 tracaSlope = dFdx(tracaHeight) * tracaSlopeX + dFdy(tracaHeight) * tracaSlopeY;
        if (abs(tracaDet) > 0.0) normal = normalize(normal - tracaSlope / tracaDet);
      `)
      continue
    }
    const base = color ? `sRGBTransferOETF(vec4(${target}, 1.0)).rgb` : target
    const component={roughness:'g',metallic:'b',opacity:'g'}[slot]
    const sampled = color ? `${name}Sample.rgb` : !spec.rdk && component ? `${name}Sample.${component}` : `dot(${name}Sample.rgb, ${gray})`
    uniform('float', `${name}Amount`, Math.max(0, Math.min(1, spec.amount ?? 1)))
    const mix = `mix(${base}, ${sampled}, ${name}Amount * ${spec.rdk ? `${name}Sample.a * ` : ''}${root.ready})`
    const code = `
      ${sample}
      ${target} = ${color ? `sRGBTransferEOTF(vec4(${mix}, 1.0)).rgb` : mix};
    `
    if (slot==='alpha') coverage=code
    else append(chunk,code)
  }
  if (alpha!==1 || coverage) {
    uniform('float','tracaBaseAlpha',alpha)
    append('alphamap_fragment',`
      float tracaCoverage = tracaBaseAlpha;
      ${coverage}
      diffuseColor.a *= tracaCoverage;
    `)
  }
  if (!fragments.size) return {bitmaps,roots}
  const varyings = []
  const inputs = []
  const coordinates = []
  for (const channel of attributes) {
    inputs.push(`attribute vec2 tracaChannel${channel};`)
    varyings.push(`varying vec2 tracaMappedUV${channel};`)
    coordinates.push(`tracaMappedUV${channel} = tracaChannel${channel};`)
  }
  if (hasUV) {
    varyings.push('varying vec2 tracaMaterialUV;')
    coordinates.push('tracaMaterialUV = uv;')
  }
  if ([...projectors].some(mode=>!frames[mode])) {
    varyings.push('varying vec3 tracaWorldPosition;')
    coordinates.push('tracaWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;')
  }
  if ([...projectors].some(mode=>frames[mode])) {
    varyings.push('varying vec3 tracaObjectPosition;')
    coordinates.push('tracaObjectPosition = transformed;')
  }
  if (projectors.has('world-box')) {
    varyings.push('varying vec3 tracaWorldNormal;')
    coordinates.push('tracaWorldNormal = transformDirectionByInverseViewMatrix(transformedNormal, viewMatrix);')
  }
  const source = [...varyings,...declarations,...functions].join('\n')
  const previous = material.onBeforeCompile
  const previousKey = material.customProgramCacheKey()
  const key = JSON.stringify([previousKey,source,[...fragments]])
  material.customProgramCacheKey = () => key
  material.onBeforeCompile = (shader,renderer) => {
    previous.call(material,shader,renderer)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', ['#include <common>',...inputs,...varyings].join('\n'))
      .replace('#include <project_vertex>', ['#include <project_vertex>',...coordinates].join('\n'))
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_pars_fragment>',`#include <map_pars_fragment>\n${source}`)
    for (const [chunk,fragment] of fragments) {
      const include=`#include <${chunk}>`
      shader.fragmentShader=shader.fragmentShader.replace(include,include+fragment)
    }
  }
  material.needsUpdate = true
  return {bitmaps,roots}
}
