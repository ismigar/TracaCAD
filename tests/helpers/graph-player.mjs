export const readyGraph={
  format:'traca-graph',version:1,name:'Plantilla de cercle',
  nodes:[
    {id:'radius',type:'slider',x:0,y:0,params:{nickname:'Radi del cercle',value:8,min:1,max:20,step:1}},
    {id:'center',type:'pointXYZ',x:0,y:80,params:{nickname:'Centre'}},
    {id:'circle',type:'circle',x:180,y:30,params:{nickname:'Cercle final'}},
  ],
  links:[{from:'radius',out:0,to:'circle',input:1},{from:'center',out:0,to:'circle',input:0}],
}
export const asFile=(graph=readyGraph)=>new TextEncoder().encode(JSON.stringify(graph))
