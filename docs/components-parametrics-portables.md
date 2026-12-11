# Components paramètrics portables V2

Un component portable és un petit graf escrit en JSON. Traça el calcula amb les seves pròpies operacions. El paquet no inclou JavaScript, Python, C#, plug-ins de Rhino, ordres, fitxers vinculats ni accés a la xarxa. Tampoc depèn d’un altre paquet i no altera l’arbre d’operacions del model.

## Prova-ho

1. Obre Traca CAD i executa `Connectors`. Importa [Trepant-v2.tracaext.json](../Exemples/Trepant-v2.tracaext.json).
2. Obre el graf d’exemple [Prova-trepant.tgraph](../Exemples/Prova-trepant.tgraph). Veuràs un punt a (12, 20, 0) i un cercle de diàmetre 6, en les unitats del document.
3. Edita el nombre del diàmetre de 6 a 8 per veure el radi canviar de 3 a 4. El graf només previsualitza la geometria. Per afegir-la al model, tria **Converteix en objectes**.
4. Per reutilitzar el component en un altre graf, busca **Cercle de trepant** a la paleta. Per compartir un graf que l’utilitzi, envia també el fitxer del connector per instal·lar-lo a l’altra màquina.

## Crea’n un

Parteix de l’exemple, assigna al paquet un identificador propi, com ara `nom.taller`, i posa un identificador estable a cada component. Un identificador segueix el patró `^[a-z][a-z0-9._-]{0,47}$`. Els identificadors de paquet i component formen la clau que es desa al graf, p. ex. `taller.portable:cercle-trepant`. No canviïs una clau ni l’ordre dels ports mentre el component s’hagi de continuar obrint amb grafs anteriors. Si distribueixes un canvi incompatible, usa una nova clau.

El manifest porta `format: "traca-extension"`, `version: 2` i `profile: "portable-graph"`. El [JSON Schema](esquema-connector-v2.schema.json) ajuda a escriure’n un en un editor. El validador de Traça també comprova les relacions entre nodes i els tipus dels cables, que l’esquema no pot comprovar tot sol.

- El graf ha de tenir exactament un node `input` o `output` per cada port declarat, amb `params.index` començant per 0. Tots els nodes han d’alimentar alguna sortida.
- Les entrades del component són numèriques. Els nodes `number` prenen una constant `params.value`, sense cable d’entrada. La resta d’operacions no tenen paràmetres arbitraris. Cada entrada interna rep un sol cable del tipus correcte i no hi pot haver cicles.
- Una connexió és `{"from":"origen","out":0,"to":"desti","input":0}`. `x` i `y` només situen la caixa al llenç. Els índexs de connexió comencen per 0.
- Guarda el paquet com a `.tracaext` o `.tracaext.json` i importa’l. Per provar canvis amb el mateix identificador, primer retira la versió de prova des del gestor; l’app no la sobreescriu automàticament.

| Tipus de node | Entrades internes | Sortides internes |
| --- | --- | --- |
| `input` | Cap | Nombre |
| `number` | Cap | Nombre |
| `addition`, `subtraction`, `multiply`, `division`, `minimum`, `maximum` | Dos nombres, en ordre | Nombre |
| `abs`, `negative`, `sqrt` | Nombre | Nombre |
| `pointXYZ` | X, Y, Z numèrics | Punt |
| `line` | Punt inicial, punt final | Línia |
| `circle` | Punt central, radi positiu | Cercle al pla XY del centre |
| `output` | Nombre, punt, línia o cercle | Port de sortida del component |

Un paquet admet fins a 16 components, 8 entrades i 8 sortides per component, 64 nodes i 128 cables per component i 512 nodes i 1.024 cables en total. Els valors d’entrada i les constants han de ser nombres finits de valor absolut com a màxim 10¹². Una crida admet com a màxim 256 branques i 1.024 valors d’entrada en total i comparteix el pressupost de càlcul del graf que la crida.

## Compatibilitat i límits

El document de Trepant i el connector són diferents: el `.tgraph` desa la referència al connector, no n’instal·la el codi. Si no hi és o està desactivat, el graf i els cables es mantenen, però aquella caixa indica que no es pot calcular. Les sortides amb geometria no es poden passar directament a una entrada de component portable V2, que només admet nombres; sí que es poden passar a altres caixes compatibles de Traça.

El V2 introdueix un format nou i no canvia els manifests V1 ni la lectura de GH/GHX/GHZ. No es pot carregar un plug-in de Grasshopper passant-lo a JSON, ni executar scripts, bucles, ordres de Rhino o blocs sense equivalent. Per fer portable una operació, cal descriure-la com a graf propi amb les primitives disponibles. Per provar una aportació, afegeix un graf sintètic i comprova les sortides numèriques o geomètriques amb `node --test tests/portable-graph-extension.test.mjs`.
