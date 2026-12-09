# Matriu provada d’historial 3DM

Objectiu: continuar el treball amb **un únic 3DM v8**, sense barrejar els nivells de prova. Casos sintètics executats sobre el codi públic `4d7f55f`, amb Rhino 8.37.26307.15002. Els resultats descriuen aquests casos, no totes les variants d’una ordre.

| Operació i variant | Traça: reobrir, editar l’entrada, recalcular i desar | Rhino 8 real | Rhino 9 real |
| --- | --- | --- | --- |
| **Loft**, tres perfils oberts cúbics compatibles | Sí. Identitat del registre i dels objectes conservada. | Sí: v8, la superfície torna a encaixar amb el perfil mogut i Traça reobre i recalcula el retorn. | Sí: mateix cas en v8 i v9. Vegeu [resultats del Loft](compatibilitat-3dm.md). |
| **RemapCPlane**, còpia d’una línia | Sí. La còpia segueix el pla de destinació. | Sí: després d’editar a Rhino, la còpia passa a `[4,12,3] → [5,16,5]`; Traça torna a editar i desar mantenint el mateix registre. | Pendent de provar amb l’app. |
| **Symmetry**, corba oberta i continuïtat de posició | Sí. La meitat reflectida segueix la font. | Sí: després d’editar a Rhino, la corba passa a `[0,3,2] → [-6,7,2]`; el retorn recalcula i conserva l’identificador. | Pendent de provar amb l’app. |
| **ExtractIsoCurve**, superfície d’una cara i domini complet | Sí. La corba conserva el paràmetre relatiu en moure la superfície. | Sí: després d’editar a Rhino, els extrems són `[0,1,2] → [8,1,2]`; Traça torna a editar i conserva l’identificador. | Pendent de provar amb l’app. |
| **ExtractClippingSlices**, tall pla d’una esfera | Sí. En moure l’esfera 1 mm en X, el tall es mou 1 mm en X; conserva la identitat. | Rhino obre geometria i detecta el registre. El tall **no** ha seguit l’edició en la prova de Rhino executada; no s’ha verificat el recàlcul en Rhino. | Pendent de provar amb l’app. |
| Registre desconegut o amb una peça d’origen absent | **Preservat, no recalculable**. Es bloqueja desar si la sortida perd el registre. | L’operació de destí pot dependre de la versió o del complement. | Mateix límit. |
| 3DM sense historial natiu | **Només geometria** pel que fa a Rhino. Pot contenir historial propi de Traça. | No hi ha cap operació de destí per recalcular a partir del 3DM. | Mateix límit. |

Per passar entre Rhino 8, Rhino 9 i Traça, tria **3DM v8**. Fora dels casos anteriors, un registre visible o un fitxer que s’obre **no** demostra que l’altra app el pugui recalcular. Això no converteix la cronologia de Fusion ni els grafs de Grasshopper en historial natiu.

## Reproducció

```sh
npm ci
TRACA_3DM_MATRIX_OUT=/tmp/traca-proves-3dm node --test tests/operation-matrix.test.mjs
node --test tests/history-3dm.test.mjs
```

La primera prova genera els models de partida i desats de Traça i anota els UUID i les coordenades esperades en JSON. A Rhino, obre només el 3DM de partida, activa l’actualització dels resultats de l’historial i mou l’objecte d’entrada triat (UUID a `input`). Mou **(2,3,4)** per a la còpia de pla, **(0,3,2)** per al reflex, **(0,0,2)** per a la isocorba i **(1,0,0)** per al tall. Comprova les coordenades del resultat del JSON i desa un nou .3dm v8. Quan l’obris a Traça, l’objecte de sortida i el registre han de conservar la mateixa identitat i respondre a una altra edició.
