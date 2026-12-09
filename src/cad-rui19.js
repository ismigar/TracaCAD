import {document19,docQueries,docVariants,executeDocument19} from './cad-document19.js'
import {view19,viewVariants,executeViews19} from './cad-views19.js'
import {construct19,constructVariants,executeConstruct19} from './cad-construct19.js'
import {mesh19,executeMesh19} from './cad-mesh19.js'
import {cages19,executeCages} from './cad-cages19.js'
import {curves19,executeCurves19,curveVariants} from './cad-curves19.js'
import {solids19,executeSolids19,solidVariants} from './cad-solids19.js'
import {surfaces19,executeSurfaces19} from './cad-surfaces19.js'
import {parityCommands,parityQueries,parityVariants,executeParity} from './cad-rhino9-parity.js'
export const families19=[
 {commands:construct19,run:executeConstruct19},
 {commands:view19,run:executeViews19},
 {commands:document19,run:executeDocument19},
 {commands:mesh19,run:executeMesh19},
 {commands:cages19,run:executeCages},
 {commands:curves19,run:executeCurves19},
 {commands:solids19,run:executeSolids19,option(cmd,s){
  const match=cmd==='MirrorHole' && /^_?copy=_?(yes|no)$/i.exec(s)
  return match?{key:'copy',value:match[1].toLowerCase()}:null
 }},
 {commands:surfaces19,run:executeSurfaces19},
 {commands:parityCommands,run:executeParity},
]
export const queries19=new Set(['Clash','EdgeContinuity','GlobalEdgeContinuity',...docQueries,...Object.keys(view19),...parityQueries,'Hydrostatics','GCon','CrvDeviation','SelSubDCrv','SelControls','SelCaptives'])
const ordinary=Object.assign({},...families19.map(f=>f.commands))
const known=Object.fromEntries(Object.keys(ordinary).map(cmd=>[cmd.toLowerCase(),cmd]))
const variants={...known,...docVariants,...viewVariants,...constructVariants,...solidVariants,...curveVariants,...parityVariants,subdivide:'Subdivide',addngonstomesh:'AddNgonsToMesh',deletemeshngons:'DeleteMeshNgons',setperfacecolorbyfacepack:'SetPerFaceColorByFacePack',midpoint:"'OsnapOnceMid",perpendicular:"'OsnapOncePerpendicular",tan:"'OsnapOnceTan",vertex:"'OsnapOnceVertex",'noecho end,point,midpoint,center,intersection,tangent,perpendicular,quadrant':"'"+"OsnapSetMainEight"}
export function macro19(signature,transparent=false){
 const value=Object.hasOwn(variants,signature)&&variants[signature]
 if(!value||transparent&&!queries19.has(value)&&!value.startsWith("'"))return null
 return [transparent&&!value.startsWith("'")?"'"+value:value]
}
