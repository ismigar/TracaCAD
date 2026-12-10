# Matriu provada d’historial 3DM

Objectiu: continuar el treball amb **un únic 3DM v8**, sense barrejar els nivells de prova. Casos sintètics executats sobre el codi públic `4d7f55f`, amb Rhino 8.37.26307.15002. Els resultats descriuen aquests casos, no totes les variants d’una ordre.

| Operació i variant | Traça: reobrir, editar l’entrada, recalcular i desar | Rhino 8 real | Rhino 9 real |
| --- | --- | --- | --- |
| **Loft**, tres perfils oberts cúbics compatibles | Sí. Identitat del registre i dels objectes conservada. | Sí: v8, la superfície torna a encaixar amb el perfil mogut i Traça reobre i recalcula el retorn. | Sí: mateix cas en v8 i v9. Vegeu [resultats del Loft](compatibilitat-3dm.md). |
| **RemapCPlane**, còpia d’una línia | Sí. La còpia segueix el pla de destinació. | Sí: després d’editar a Rhino, la còpia passa a `[4,12,3] → [5,16,5]`; Traça torna a editar i desar mantenint el mateix registre. | Pendent de provar amb l’app. |
| **Symmetry**, corba oberta i continuïtat de posició | Sí. La meitat reflectida segueix la font. | Sí: després d’editar a Rhino, la corba passa a `[0,3,2] → [-6,7,2]`; el retorn recalcula i conserva l’identificador. | Pendent de provar amb l’app. |
| **ExtractIsoCurve**, superfície d’una cara i domini complet | Sí. La corba conserva el paràmetre relatiu en moure la superfície. | Sí: després d’editar a Rhino, els extrems són `[0,1,2] → [8,1,2]`; Traça torna a editar i conserva l’identificador. | Pendent de provar amb l’app. |
| **ExtractClippingSlices**, tall pla d’una esfera | Sí. En moure l’esfera 1 mm en X, el tall es mou 1 mm en X; conserva la identitat. | Rhino obre geometria i detecta el registre. El tall **no** ha seguit l’edició en la prova de Rhino executada; no s’ha verificat el recàlcul en Rhino. | Pendent de provar amb l’app. |
| **Mirror**, còpia d’una línia, polilínia oberta, NURBS oberta o periòdica, o caixa B-rep amb pla fix | Sí, a partir d’un registre natiu de Rhino v8 reconegut. | Sí, inclòs un pla desplaçat. El sòlid manté el volum de 27 unitats cúbiques i l’orientació cap enfora. | Pendent de provar. |
| **ExtrudeCrv**, direcció +Z amb una polilínia horitzontal, un cercle o una NURBS tancada, també periòdica | Sí, per als registres natius verificats, amb o sense tapes en els casos indicats. | Sí: la polilínia tancada i la NURBS mantenen les dues tapes, i l’extrusió circular de dos costats passa de Z=−2–6 a Z=0–8. | Pendent de provar. |
| Registre desconegut o amb una peça d’origen absent | **Preservat, no recalculable**. Es bloqueja desar si la sortida perd el registre. | Es conserva el registre, no es promet el recàlcul. | Mateix límit. |
| 3DM sense historial natiu | **Només geometria** pel que fa a Rhino. Pot contenir historial propi de Traça. | L’extrusió bessona generada a Rhino 8 sense gravar historial s’obre com a geometria sola. | Mateix límit. |

Per passar entre Rhino 8, Rhino 9 i Traça, tria **3DM v8**. Fora dels casos anteriors, un registre visible o un fitxer que s’obre **no** demostra que l’altra app el pugui recalcular. Això no converteix la cronologia de Fusion ni els grafs de Grasshopper en historial natiu.

## Reproducció

```sh
npm ci
TRACA_3DM_MATRIX_OUT=/tmp/traca-proves-3dm node --test tests/operation-matrix.test.mjs
node --test tests/history-3dm.test.mjs
```

La primera prova genera els models de partida i desats de Traça i anota els UUID i les coordenades esperades en JSON. A Rhino, obre només el 3DM de partida, activa l’actualització dels resultats de l’historial i mou l’objecte d’entrada triat (UUID a `input`). Mou **(2,3,4)** per a la còpia de pla, **(0,3,2)** per al reflex, **(0,0,2)** per a la isocorba i **(1,0,0)** per al tall. Comprova les coordenades del resultat del JSON i desa un nou .3dm v8. Quan l’obris a Traça, l’objecte de sortida i el registre han de conservar la mateixa identitat i respondre a una altra edició.

### Controls de Rhino: ExtrudeCrv amb i sense historial

S’han creat dues extrusions independents a Rhino 8.37 a partir d’un rectangle tancat, amb `DeleteInput=No`. En el primer fitxer s’ha gravat historial i Rhino confirma que el resultat té un registre. La versió d’aquell control encara el marcava com a **preservat**; en afegir-hi una tercera línia sense relació amb l’extrusió i desar, el registre original es conserva byte a byte. El segon fitxer, amb la mateixa geometria i sense gravar historial, es marca com a **només geometria**. Fer servir aquest segon arxiu com a possible desat del primer activa correctament la protecció contra pèrdua. Cap dels fitxers sintètics inclou dades ni dissenys de l’usuari.

## Ampliació amb Rhino 8.37 (9 de desembre de 2026)

En aquest segon lot s’ha fet servir el codi públic `a0afa4f6` i el DMG Apple
Silicon de la preestrena 2. Tot l’intercanvi de geometria i historial es fa
amb **un sol fitxer .3dm v8 per document**. Els JSON de la prova només
contenen les mesures i els identificadors esperats; cap aplicació els
necessita per obrir ni recalcular el model.

| Variant | Edició a Rhino 8.37 a partir d’un 3DM de Traça | Tornada a Traça |
| --- | --- | --- |
| **Loft recte**, dos perfils oberts cúbics | Puja 2 mm el perfil superior. Les dues cantonades d’aquesta vora passen de Z=0 a Z=2; la vora inferior no es mou. | Reobre i recalcula amb una segona pujada fins a Z=4. |
| **ExtractIsoCurve en V**, un pla de 8 × 6 mm | La corba segueix la cara a Z=2 i manté X=3 i Y=0, 3 i 6 als tres punts verificats. | Reobre i recalcula la isocorba a Z=4. |
| **Symmetry suau**, extrem inicial d’una corba cúbica oberta | En pujar la font 2 mm, l’inici, mig i final de la còpia mantenen X/Y i arriben a Z=2. | Reobre i recalcula la còpia reflectida a Z=4. |

Rhino va reconèixer i recalcular el registre natiu en tots tres casos. El
desat per Rhino i el nou recàlcul a Traça van conservar els identificadors
del registre i dels objectes implicats. El pla de simetria pot moure’s amb
l’entrada sense que el registre perdi la identitat. El **DMG públic** també
va obrir les tres variants, hi va afegir una caixa independent, les va desar
i reobrir amb les mateixes mesures i relacions d’historial. Aquesta prova
del paquet és complementària i no substitueix la prova d’edició de
l’entrada. Vegeu [les mesures i empremtes de l’execució](evidencies/rhino8-expansion.json).

Són casos concrets a macOS i en format v8, **no** una afirmació sobre totes les
variants, altres ordres, sistemes operatius o l’historial de Fusion. La prova
anterior d’`ExtractClippingSlices` a Rhino continua sense recàlcul verificat.

### Repetir l’ampliació

1. Crea els models en un directori nou, sense espais a la ruta per facilitar
   les macros. Conserva una còpia dels models originals a banda: Rhino pot
   autodesar el document de prova en editar-lo. Copia-hi la sonda:

   ```sh
   TRACA_RHINO8_PROOF_OUT=/tmp/traca-rhino8-prova-nova node --test tests/rhino8-expanded.test.mjs
   cp scripts/verify-rhino8-expanded.py /tmp/traca-rhino8-prova-nova/probe.py
   ```

2. Amb l’actualització dels resultats d’historial activa, obre cada
   `.3dm` sintètic a Rhino 8 i, des d’aquell document actiu, executa dues
   vegades `_-RunPythonScript /tmp/traca-rhino8-prova-nova/probe.py` com a
   ordres separades. La primera aplica l’edició i la segona en comprova els
   efectes, després que Rhino hagi acabat el recàlcul. Només desa una còpia
   nova `*-Rhino8.3dm` quan passen les mesures i es conserva l’historial.
   Si el document actiu no és el fitxer sintètic esperat, la sonda no edita.
3. Valida els desats de Rhino a Traça i torna’ls a recalcular; el test
   comprova la geometria i el registre després de reobrir el 3DM resultant:

   ```sh
   TRACA_RHINO8_PROOF_INPUT=/tmp/traca-rhino8-prova-nova \
   TRACA_RHINO8_PROOF_RETURN=/tmp/traca-rhino8-prova-nova \
   node --test tests/rhino8-expanded.test.mjs
   ```

4. Opcionalment, executa l’executable dins del DMG amb
   `--verify ENTRADA.3dm SORTIDA.3dm` (directori separat, sortida nova,
   mateix nom base). Amb `TRACA_RHINO8_PROOF_INPUT` apuntant a les còpies no obertes a Rhino i `TRACA_RHINO8_PROOF_PACKAGED` a les sortides, el mateix test
   verifica independentment les mesures i la identitat del registre.

### Una ordre diferent creada a Rhino: Mirror

Rhino 8 va crear una còpia reflectida d’una línia i en va gravar l’historial
natiu. El DMG de Traça va obrir aquest 3DM, hi va afegir una caixa independent
i el va desar mantenint els **645 bytes** del registre originals. Traça el
marcava «per continuar a Rhino»: aquella versió encara **no recalculava Mirror**. En reobrir la còpia
de Traça a Rhino, vam pujar la línia d’entrada 2 mm. La línia reflectida també
va passar de Z=0 a Z=2, amb els mateixos extrems X/Y i l’historial encara actiu.

Per repetir el control, copia també `scripts/verify-rhino8-mirror.py` al
directori dels fitxers sintètics. Obre `MirrorSeed.3dm` a Rhino 8 i executa-hi
la sonda una vegada. Amb el DMG de Traça, prova el fitxer resultant
`Mirror-Rhino8.3dm` mitjançant `--verify`, amb nom de sortida
`Mirror-roundtrip.3dm` al mateix directori. Obre aquesta còpia a Rhino 8 i
executa-hi la sonda dues vegades en ordres separades. Conserva una còpia
intacta de `Mirror-roundtrip.3dm` **abans** d’obrir-lo a Rhino, perquè
l’autodesat de Rhino pot canviar el fitxer que s’ha obert. Per validar, posa
la còpia intacta en un directori amb `Mirror-Rhino8.3dm`,
`Mirror-recalculated-Rhino8.3dm` i els dos rebuts
`MirrorSeed-result.json` i `Mirror-roundtrip-result.json`. Finalment:

```sh
TRACA_RHINO8_PROOF_MIRROR=/tmp/traca-rhino8-prova-nova node --test tests/rhino8-expanded.test.mjs
```

### Mirall i extrusió amb recàlcul a Traça

El codi nou adopta variants verificades de dues ordres d’historial **creat a Rhino**. No
genera registres natius nous per a aquestes dues ordres de Traça.
Quan s’edita la font, desa la geometria i conserva el registre original
byte a byte en el mateix **.3dm v8**. Els fitxers amb una variant no
reconeguda, una referència absent o geometria que no concorda amb el
registre es conserven sense prometre recàlcul. El mirall requereix una
reflexió plana fixa i un objecte complet. En sòlids, s’adopta una B-rep
simple amb sis cares planes d’un únic contorn, dotze arestes rectes i
vuit vèrtexs valents a tres arestes. La prova verifica que es conserva
el volum, l’orientació cap enfora i el mateix identificador. No inclou
sòlids complexos, superfícies obertes, subcorbes o plans vinculats a un
altre objecte.

L’extrusió exigeix un perfil horitzontal únic i els camps verificats
(distància positiva en direcció +Z). En un cercle, la paret conserva
la representació NURBS racional exacta, sense poligonització. També
s’ha provat una NURBS de grau 3 tancada, no periòdica i periòdica.
En el cas periòdic, Rhino i Traça mantenen la **font periòdica** i
fixen els nusos dels extrems només en una còpia del perfil de paret.
No es modifica el domini ni es torna a ajustar la corba. A la prova
d’anada i tornada s’han comparat 41 punts als mateixos paràmetres,
l’estat de la costura, les dues tapes i els identificadors del registre
i dels objectes. Al mirall, font i còpia continuen sent periòdiques.

En cas d’una altra representació nativa que no coincideixi amb la
geometria prevista, es manté el registre sense recàlcul. En el lot verificat amb Rhino 8.37 no es van provar
la direcció obliqua, la distància negativa, la conicitat, els dos costats
sense tapes ni els perfils múltiples. Vegeu més avall les noves proves sintètiques. El recàlcul dels casos periòdics s’ha
verificat amb Rhino 8.37 i Traça nativa a macOS, no amb Rhino 9, Windows
o Linux.

La implementació és pròpia, a partir de fitxers sintètics creats amb Rhino
8.37 i de les referències públiques de McNeel:
[Transform.Mirror](https://developer.rhino3d.com/api/rhinocommon/rhino.geometry.transform/mirror),
[ExtrudeCrv](https://docs.mcneel.com/rhino/8/help/en-us/commands/extrudecrv.htm)
i [Extrusion](https://developer.rhino3d.com/api/rhinocommon/type/rhino.geometry.extrusion/)
i [Brep.SolidOrientation](https://developer.rhino3d.com/api/rhinocommon/type/rhino.geometry.brep/?member=solidorientation).
No distribueix els executables de Rhino, els fitxers de prova generats
per Rhino ni el seu codi.

Per repetir la prova completa, prepara un 3DM v8 de mirall com en la secció
anterior i un `ExtrudeCrv-native.3dm` amb historial activat, un rectangle
tancat de dimensions 4 × 3 a XY, origen (0,0,0), i l’ordre
`_-ExtrudeCrv _DeleteInput=_No _Solid=_No 4`. Fes servir només dades
sintètiques. Executa:

```sh
TRACA_RHINO8_SIMPLE_INPUT=/ruta/entrades-sintetiques TRACA_RHINO8_SIMPLE_EXCHANGE=/ruta/intercanvi-nou node --test tests/rhino8-simple-history.test.mjs
cp scripts/verify-rhino8-simple-history.py /ruta/intercanvi-nou/
```

Amb el recàlcul automàtic de l’historial activat, llança la sonda des del
Rhino 8 ja obert amb `rhinocode script`. Obre els dos fitxers temporalment
en documents sense finestra, mou les fonts, comprova els UUID i escriu
fitxers diferents amb les mesures. No obre ni canvia el document de
l’usuari. Després verifica el retorn amb les dues variables
`TRACA_RHINO8_SIMPLE_INPUT` i `TRACA_RHINO8_SIMPLE_RETURN` (directori
d’intercanvi) i el mateix test. El test també comprova que la desaparició
de la font no s’anunciï com a recàlcul.

Per repetir l’ampliació, copia `scripts/create-rhino8-simple-variants.py`
a un directori nou. Executa-la amb `rhinocode script` a Rhino 8 en
macOS: crea finestres separades per als models de prova, sense editar
documents oberts prèviament, i només desa fitxers sintètics amb noms nous.
Indica aquest directori amb `TRACA_RHINO8_SIMPLE_VARIANTS`. Indica un
directori nou amb `TRACA_RHINO8_SIMPLE_EXCHANGE` per preparar l’anada,
executa la sonda de verificació de Rhino des d’aquest directori i torna a
executar el test amb `TRACA_RHINO8_SIMPLE_VARIANTS_RETURN` apuntant-hi.
Les variants de l’ampliació verifiquen el recompte de tapes, els UUID,
els límits geomètrics en els tres eixos i els bytes del registre natiu.

Per provar també el sòlid, el cercle i la NURBS amb tapes, indica el mateix directori d’entrada amb
`TRACA_RHINO8_SIMPLE_SOLIDS` i el directori dels fitxers que retorna Rhino
amb `TRACA_RHINO8_SIMPLE_SOLIDS_RETURN`.


Per a les dues operacions amb una NURBS periòdica, fes servir
`TRACA_RHINO8_SIMPLE_PERIODIC` per al directori de fitxers originals
i `TRACA_RHINO8_SIMPLE_PERIODIC_RETURN` per als 3DM retornats per Rhino.
La prova local de nusos i geometria paramètrica s’executa sempre, fins i
tot sense tenir Rhino instal·lat.

### Ampliació amb arxius sintètics v8

Traça també pot recalcular un **Mirror** de pla fix per a polilínies
tancades, arcs/circumferències i NURBS tancades no periòdiques, sempre
que la geometria d’origen i la còpia concordin amb el registre.
Per a **ExtrudeCrv** d’un perfil horitzontal únic, el reconeixement
admet el signe de la distància, la direcció vertical inversa i
l’extrusió a dos costats sense tapes. Es comproven el perfil, els
extrems del recorregut i les tapes abans de donar el cas per recalculable.

Les proves sintètiques de polilínia tancada i circumferència reflectides,
extrusió negativa, direcció inversa, i extrusió a dos costats sense tapes
amb perfil obert o tancat, fan una edició, desen, reobren **només el
`.3dm`**, fan una segona edició i comproven el mateix registre byte a byte:

```sh
node --test tests/rhino-native-history-variants.test.mjs
```

Aquests arxius de prova no proven l’anada i tornada de les noves variants
amb Rhino 8 o 9; una disposició de camps o geometria que no coincideixi
amb les condicions continua **preservada, no recalculable**. Una extrusió
obliqua o cònica, amb diversos perfils o un resultat B-rep no equivalent
a l’extrusió simple, queda fora d’aquesta ampliació.
