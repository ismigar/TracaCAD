import {rui17Option} from './cad-rui17.js'
import { softOption } from './cad-soft-edit.js'
import { topologyOption } from './cad-brep-topology.js'
import { pointEditOption } from './cad-point-edit.js'
import { rebuildOption } from './cad-rebuild.js'
import { morphOption } from './cad-space-morph.js'
import { extendOption } from './cad-extend.js'
import { polyOption } from './cad-polyhedral.js'
import { tangentOption } from './cad-tangent-tools.js'
import { cuttingOption } from './cad-cutting.js'
import { surfaceAnalysisOption } from './cad-surface-analysis.js'
import { gridOption } from './cad-network-surfaces.js'
import { refinementOption } from './cad-nurbs-refinement.js'
import { transform15Option } from './cad-transform-extra.js'
import { advancedMeshOption } from './cad-mesh-advanced.js'
import { select15Option } from './cad-select.js'
import { pipeOption } from './cad-pipes.js'
import { conicOption } from './cad-conics.js'
import { overlayOption } from './cad-overlay.js'

import { cloudSectionOption } from './cad-cloud-section.js'

const readers = [
  rui17Option,
  softOption,
  topologyOption,
  pointEditOption,
  rebuildOption,
  morphOption,
  extendOption,
  polyOption,
  tangentOption,
  cuttingOption,
  cloudSectionOption,
  surfaceAnalysisOption,
  gridOption,
  refinementOption,
  transform15Option,
  advancedMeshOption,
  select15Option,
  pipeOption,
  conicOption,
  overlayOption,
]
export function modelingOption(command, token) {
  if (!token.includes('=')) return null
  for (const read of readers) {
    const option = read(command, token)
    if (option) return option
  }
  return null
}
