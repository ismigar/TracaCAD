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

## Validació local agregada

Es van contrastar els grafs oberts amb el lector anterior. Una coincidència de topologia significa els mateixos identificadors de nodes i connexions entre ports, incloses les connexions sense fils i els subgrafs presents al lector anterior. Una coincidència de bytes significa que el fitxer original recuperat després de guardar/reobrir la representació del graf és idèntic. No s’han copiat mostres de tercers a la candidata.

| Corpus | Oberts i recuperats byte per byte | Comparació |
| --- | --- | --- |
| GHZ | 237 de 237 | Topologia completa coincident en 237; 2.025 nodes i 1.640 connexions, inclosos 107 nodes interns. S’han recuperat 11 connexions sense fils en 7 grafs i els interiors de 12 embolcalls (6 cadenes i 6 clústers). També és idèntica la reexportació GHZ sense edicions. |
| Gold | 57 de 57 | Topologia completa coincident en 57; 18.241 nodes, 6.258 d’interns, i 24.094 connexions. El càlcul complet no està verificat: els 57 contenen scripts C# o Python pendents i aquests no s’executen. |
| GH i GHX solts | 4 de 4 | Topologia visible coincident en 4; 19 nodes i 15 connexions. Les dues proves GHX es van fer també amb el DOMParser de Chromium. Un component compilat no es calcula. |

A la prova del motor GHZ sense model ni nucli geomètric, 12 grafs es van calcular íntegrament sense errors, enfront de 10 abans dels canvis. És una mesura acotada, no una estimació de la compatibilitat total. Encara hi havia blocs pendents, especialment soroll escalar, assignació de color, índexs de llistes i algunes operacions de malla. En Gold es van identificar 116 instàncies de C# i 24 de GhPython sense executor. Per resoldre-les sense habilitar scripts, la via és una substitució per blocs propis per a fluxos concrets; aquests resultats no en pressuposen equivalència.
