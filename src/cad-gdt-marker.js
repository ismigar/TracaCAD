import {at,chunk,doubles,guid,merge,nested,short,uint,version,view} from './cad-nurbs-archive.js'

const objectTable=0x10000013, objectRecord=0x20008070, endOfFile=0x7fff
const attributes=0x02008072, attributesUserData=0x02000073
const classUserData=0x27ffd, classUserDataHeader=0x2fff9, classEnd=0x80027fff
const anonymous=0x40008000
const markerId=guid('fa785cf7-c915-4b1b-b5a5-ffaded18921c')
const applicationId=guid('953a29b7-895d-4389-9374-f5106f10d17d')
const markerArchiveVersion=90, markerOpenNurbsVersion=0x92049a06

// The Rhino 9 tolerance marker payload is a versioned Boolean. OpenNURBS
// stores it as attribute user data, so applications can carry it across edits.
const marker=chunk(attributesUserData,[
  chunk(classUserData,[
    Uint8Array.of(0x22),
    nested(chunk(classUserDataHeader,[
      markerId,markerId,uint(1),
      doubles([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]),
      applicationId,Uint8Array.of(1),uint(markerArchiveVersion),uint(markerOpenNurbsVersion),
    ])),
    nested(chunk(anonymous,[nested(chunk(anonymous,[...version(),Uint8Array.of(1)]))])),
  ]),
  short(classEnd),
])

// The input is a private archive containing just the newly placed text object.
export function attachGdtMarker(bytes) {
  let table,eof
  for(let offset=32;offset<bytes.length;){
    const entry=at(bytes,offset)
    if(!entry)break
    if(entry.t===objectTable)table=entry
    if(entry.t===endOfFile)eof=entry
    offset=entry.end
  }
  const record=table&&at(bytes,table.start)
  const end=record&&at(bytes,record.end)
  if(record?.t!==objectRecord||end?.t!==0xffffffff||end.end!==table.end||
    eof?.end!==bytes.length||eof.end-eof.start!==8)throw Error('El 3DM temporal de la tolerància no és vàlid.')
  const fields=[]
  let inserted=false
  for(let offset=record.start;offset<record.end-4;){
    const field=at(bytes,offset)
    if(!field||field.end>record.end-4||field.t===attributesUserData)
      throw Error('Els atributs 3DM de la tolerància no són vàlids.')
    fields.push(nested(bytes.subarray(field.p,field.end)))
    if(field.t===attributes){fields.push(nested(marker));inserted=true}
    offset=field.end
  }
  if(!inserted)throw Error('No s’han trobat els atributs de la tolerància.')
  const updated=chunk(objectTable,[chunk(objectRecord,fields),bytes.subarray(end.p,end.end)])
  const ending=Uint8Array.from(bytes.subarray(eof.p))
  view(ending).setBigUint64(eof.start-eof.p,BigInt(bytes.length+updated.length-(table.end-table.p)),true)
  return merge([bytes.subarray(0,table.p),updated,bytes.subarray(table.end,eof.p),ending])
}
