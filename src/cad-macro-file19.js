import {macroDigest} from './cad-walkabout.js'
import {rhinoSteps,parseRhinoToolbar} from './extensions.js'
export function macroFileSteps(source,view='Top'){
 if(typeof source!=='string'||source.length>131072)throw Error('El fitxer d’ordres supera 128 KiB.')
 const rows=source.replace(/^\uFEFF/,'').split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!l.startsWith(';'))
 const steps=rows.flatMap(row=>rhinoSteps(row,view))
 if(!steps.length||steps.length>2048)throw Error('Calen entre 1 i 2048 passos declaratius.')
 if(steps.some(s=>/^(?:readcommandfile|repeat|macroeditor|macros)\b/i.test(s.replace(/^'/,''))))throw Error('No es permet invocar un altre fitxer o l’editor recursivament.')
 return steps
}
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const guidRe=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
function stableGuid(seed){
 const s=macroDigest(seed).slice(0,32)
 return s.slice(0,8)+'-'+s.slice(8,12)+'-8'+s.slice(13,16)+'-'+((Number.parseInt(s[16],16)&3)|8).toString(16)+s.slice(17,20)+'-'+s.slice(20)
}
export function toolbarXML(manifest){
 const file=manifest.id.replace(/^rui\./,''),cmds=manifest.commands
 if(!guidRe.test(file)||!cmds.length||cmds.some(c=>!c.id.startsWith('m-')||!guidRe.test(c.id.slice(2))||c.dialect!=='rhino'))throw Error('Tria un paquet de barres llegit d’un RUI.')
 const label=s=>'<text><locale_1033>'+esc(s)+'</locale_1033></text>',macros=cmds.map(c=>'<macro_item guid="'+c.id.slice(2)+'">'+label(c.label)+'<script>'+esc(c.steps.join('\n'))+'</script></macro_item>')
 const bars=manifest.toolbars.map(b=>'<tool_bar guid="'+esc(guidRe.test(b.id)?b.id:stableGuid(file+'/'+b.id))+'">'+label(b.label)+b.buttons.map((row,i)=>'<tool_bar_item guid="'+stableGuid(file+'/'+b.id+'/'+i)+'">'+(row.left?'<left_macro_id>'+esc(row.left.slice(2))+'</left_macro_id>':'')+(row.right?'<right_macro_id>'+esc(row.right.slice(2))+'</right_macro_id>':'')+'</tool_bar_item>').join('')+'</tool_bar>')
 const result=new TextEncoder().encode('<?xml version="1.0" encoding="utf-8"?><RhinoUI guid="'+file+'" major_ver="2" minor_ver="0" default_language_id="1033"><tool_bars>'+bars.join('')+'</tool_bars><macros>'+macros.join('')+'</macros></RhinoUI>')
 const check=parseRhinoToolbar(result,manifest.name+'.rui');if(check.manifest.commands.length!==cmds.length||check.manifest.toolbars.length!==bars.length)throw Error('L’exportació RUI no ha conservat totes les referències.')
 return result
}
export function executeMacroTool19(m,cmd,view,ax,ui,change,form,fileInput){
 const run=(source,count=1)=>{const steps=macroFileSteps(source,{name:view,axes:ax});if(!Number.isInteger(count)||count<1||count*steps.length>2048)throw Error('La repetició supera el límit de 2048 passos.');queueMicrotask(()=>{try{ui.studio.runMenuSteps(invoke=>{for(let n=0;n<count;n++)for(const step of steps)invoke(step)})}catch(e){ui.notice(e.message,true)}})}
 if(cmd==='ReadCommandFile')return fileInput(ui,'.txt,.cmd,.macro',false,([[n,b]])=>run(new TextDecoder('utf-8',{fatal:true}).decode(b)))
 if(cmd==='Repeat')return form('Repeteix una macro',[['Instruccions','textarea',''],['Repeticions','number',2]],run)
 if(cmd==='Macros'||cmd==='MacroEditor'){const key='tracacad.macro-editor.v1';return form('Editor de macros',[['Instruccions Rhino','textarea',m.documentText(key)||''],['Executa en aplicar','checkbox',true]],(script,execute)=>{macroFileSteps(script,{name:view,axes:ax});change(()=>m.documentText(key,script));if(execute)run(script)})}
 if(cmd==='ExportRUIFile'){const items=ui.studio.registry.serialize().map(p=>p.manifest).filter(p=>p.id.startsWith('rui.'));if(!items.length)throw Error('No hi ha cap paquet RUI instal·lat.');return form('Exporta barres',[['Paquet','text',items[0].id,items.map(v=>[v.id,v.name])]],id=>{const m=items.find(p=>p.id===id);ui.studio.saveFile(toolbarXML(m),m.name+'.rui','rui')})}
}
