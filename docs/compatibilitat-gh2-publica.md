# Compatibilitat Grasshopper de la candidata

El lector treballa amb dades del graf. No executa scripts C# o Python, connectors compilats ni executables externs. Quan una funció no està disponible, manté les connexions llegibles i permet recuperar el fitxer original.

## Compatibilitats recuperades a partir d’interfícies públiques

| Caixa de GH2 | Font oficial | Què fa Traça i què no promet |
| --- | --- | --- |
| Group | [GroupObject — SDK](https://developer.rhino3d.com/api/gh2/type/grasshopper2.specialobjects.groupobject/) | Manté els identificadors dels membres i el nom. No interpreta pins ni replica l’estil del grup. |
| Chain | [Chain — SDK](https://developer.rhino3d.com/api/gh2/type/grasshopper2.components.standard.chain/) | Llegeix els nodes interns i vincula els ports als extrems, en el subconjunt de cadenes sense pins compatibles amb el lector. |
| Cluster | [Cluster — SDK](https://developer.rhino3d.com/api/gh2/type/grasshopper2.components.standard.cluster/) | Llegeix el graf intern i els portals que pot comprovar. Un bloc intern no suportat continua pendent. Les configuracions de pins i bucles que no ha verificat no es recalculen. |
| Shout i Listen | [Shout](https://www.rhino3d.com/docs/grasshopper2/specs/000000000f714e419379bbc5c94e3bfb.html), [Listen](https://www.rhino3d.com/docs/grasshopper2/specs/00000000040048a695da69f309009e06.html) | Recupera la connexió sense fils i transmet les dades si hi ha una font inequívoca. No resol fonts ambigües o modes d’índex desconeguts. |
| Preset Picker | [Preset Picker](https://www.rhino3d.com/docs/grasshopper2/specs/00000000e0cf4b05859387c92b14d2c1.html) | Importa els predefinits coherents entre les destinacions; no inventa valors quan falten o no coincideixen. |
| Value List | [Value List](https://www.rhino3d.com/docs/grasshopper2/specs/0000000058e443e4970c354ece1e30cd.html) | Conserva els valors seleccionats, l’ordre i les branques de dades; no és un editor natiu de Grasshopper. |
| Protractor, Colour Swatch i Gradient Editor | [Protractor](https://www.rhino3d.com/docs/grasshopper2/specs/00000000d53544e28c42bc955b7924a7.html), [Colour Swatch](https://www.rhino3d.com/docs/grasshopper2/specs/00000000065a44c89d5e832f8e6e69a6.html), [Gradient Editor](https://www.rhino3d.com/docs/grasshopper2/specs/0000000068a44c1aa55973f466031ec2.html) | Llegeix el valor desat quan és compatible. No recrea la interfície interactiva d’aquests editors. |
| Move | [Move](https://www.rhino3d.com/docs/grasshopper2/specs/0000000066ce4411a8c7d145bc30fd36.html) | Trasllada les formes compatibles un vector finit i retorna la transformació. Pot retornar només la transformació sense forma. Les geometries natives més complexes necessiten el nucli i una forma convertible. |
| Evaluate At Length | [Evaluate At Length](https://www.rhino3d.com/docs/grasshopper2/specs/000000008ade46bba617f82c63fe3926.html) | Avalua posició, tangent i paràmetre en les corbes compatibles, amb longitud real o relativa. Les corbes complexes depenen del nucli i del càlcul numèric de longitud. |
| Mesh Vertices | [Mesh Vertices](https://www.rhino3d.com/docs/grasshopper2/specs/0000000085fa44168bf7e9634a86a3a6.html) | Retorna vèrtexs, normals i colors de les malles compatibles. Els colors no s’inventen si no existeixen; les normals es poden calcular si no estan desades. |
| Item From Index, Cull By Index, Reverse | [Item From Index](https://www.rhino3d.com/docs/grasshopper2/specs/0000000093db4e9bb58d69a782fba1fd.html), [Cull By Index](https://www.rhino3d.com/docs/grasshopper2/specs/0000000017904c5eb07386e3c88b37c9.html), [Reverse](https://www.rhino3d.com/docs/grasshopper2/specs/00000000ef5a4d61b82284bfbe046f5b.html) | Selecciona, omet o inverteix els elements d’una llista. El patró de sortida marca amb `true` els elements que s’ometen, d’acord amb la convenció documentada a [Cull By Pattern](https://www.rhino3d.com/docs/grasshopper2/specs/00000000cd07429ea2f250d9357d34fa.html). Només s’importen les signatures documentades; els ports variables d’Item From Index no es calculen. Els documents amb signatures o modes desconeguts es conserven sense executar-los. |
| Facet From Indices, Construct Mesh, Mesh Counts, Mesh Facet i Indices From Facet | [Facet From Indices](https://www.rhino3d.com/docs/grasshopper2/specs/00000000b2254ed69ad0cb2b5ce95b54.html), [Construct Mesh](https://www.rhino3d.com/docs/grasshopper2/specs/0000000036c548d68c509f204a0da577.html), [Mesh Counts](https://www.rhino3d.com/docs/grasshopper2/specs/0000000090614517ae25d44891f88351.html), [Mesh Facet](https://www.rhino3d.com/docs/grasshopper2/specs/000000001d6f45d3b7d4ee4e25f83f6e.html), [Indices From Facet](https://www.rhino3d.com/docs/grasshopper2/specs/00000000ae754cafbbb3dd6763f96f2a.html) | Construeix triangles i quadrilàters a partir de llistes de punts, amb normals i colors per vèrtex opcionals. Consulta el recompte de vèrtexs, facetes i arestes topològiques, o extreu els índexs i la normal d’una sola faceta. Els índexs no vàlids, les facetes degenerades i els atributs incomplets no creen una malla parcial. |

Amb un GHZ sintètic propi s’ha comprovat una malla mixta (5 vèrtexs, 2 facetes i 6 arestes), la seva previsualització a l’editor, la conservació dels blocs no reconeguts i la reexportació original. No s’ha verificat la serialització amb totes les revisions de Rhino 9. No inclou remallat ni l’execució de scripts o complements.

El flux de les tres caixes de llista s’ha verificat amb un GHZ sintètic escrit per Traça. El lector ha conservat els cables i els bytes originals, i l’índex editat ha canviat la coordenada d’un punt. Encara cal comprovar arxius equivalents, creats des de zero en Rhino 9, abans d’afirmar que totes les revisions de GH2 els serialitzen igual.

## Validació local agregada

Es van contrastar els grafs oberts amb el lector anterior. Una coincidència de topologia significa els mateixos identificadors de nodes i connexions entre ports, incloses les connexions sense fils i els subgrafs presents al lector anterior. Una coincidència de bytes significa que el fitxer original recuperat després de guardar/reobrir la representació del graf és idèntic. No s’han copiat mostres de tercers a la candidata.

| Corpus | Oberts i recuperats byte per byte | Comparació |
| --- | --- | --- |
| GHZ | 237 de 237 | Topologia completa coincident en 237; 2.025 nodes i 1.640 connexions, inclosos 107 nodes interns. S’han recuperat 11 connexions sense fils en 7 grafs i els interiors de 12 embolcalls (6 cadenes i 6 clústers). També és idèntica la reexportació GHZ sense edicions. |
| Gold | 57 de 57 | Topologia completa coincident en 57; 18.241 nodes, 6.258 d’interns, i 24.094 connexions. El càlcul complet no està verificat: els 57 contenen scripts C# o Python pendents i aquests no s’executen. |
| GH i GHX solts | 4 de 4 | Topologia visible coincident en 4; 19 nodes i 15 connexions. Les dues proves GHX es van fer també amb el DOMParser de Chromium. Un component compilat no es calcula. |

A la prova del motor GHZ sense model ni nucli geomètric, 12 grafs es van calcular íntegrament sense errors, enfront de 10 abans dels canvis. És una mesura acotada, no una estimació de la compatibilitat total. Encara hi havia blocs pendents, especialment soroll escalar, assignació de color, índexs de llistes i algunes operacions de malla. En Gold es van identificar 116 instàncies de C# i 24 de GhPython sense executor. Per resoldre-les sense habilitar scripts, la via és una substitució per blocs propis per a fluxos concrets; aquests resultats no en pressuposen equivalència.


## Prioritats pendents

1. **Llistes i arbres:** contrastar el comportament de les branques buides i dels ports variables en Rhino 9 i després afegir List From Index amb les rutes correctes. Per a cada variant, començar amb un graf propi petit i validar el resultat i la topologia.
2. **Malles:** admetre més consultes de facetes i topologia sobre malles originals petites, amb prova de cares no triangulars, normals i casos degenerats. L’objectiu és que una malla importada serveixi per continuar modelant i no només per veure-la.
3. **Colors i soroll:** definir quina metadada viatja al model i al .3dm, i no afirmar equivalència de soroll determinista fins que la sortida s’hagi contrastat amb les mateixes entrades. Les previsualitzacions no demostren igualtat.
4. **Gold, Elefront, Human i scripts:** mantenir la recuperació de l’original, sense executar ni redistribuir complements. Per reemplaçar una tasca concreta, definir-ne les entrades i sortides i fer-ne una versió pròpia amb components de dades portables. No hi ha una equivalència general per a scripts arbitraris.
