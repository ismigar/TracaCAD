# Matriz de pruebas del historial 3DM

Objetivo: continuar el trabajo con **un único 3DM v8**, sin mezclar los niveles de prueba. Casos sintéticos ejecutados sobre el código público `4d7f55f`, con Rhino 8.37.26307.15002. Los resultados describen estos casos, no todas las variantes de un comando.

| Operación y variante | Traca: reabrir, editar la entrada, recalcular y guardar | Aplicación Rhino 8 | Aplicación Rhino 9 |
| --- | --- | --- | --- |
| **Loft**, tres perfiles abiertos cúbicos compatibles | Sí. Identidad del registro y objetos conservada. | Sí: v8, la superficie vuelve a encajar con el perfil movido y Traca reabre y recalcula el retorno. | Sí: mismo caso en v8 y v9. Véase [resultados del Loft](compatibilitat-3dm.md). |
| **RemapCPlane**, copia de una línea | Sí. La copia sigue el plano de destino. | Sí: después de editar en Rhino, la copia pasa a `[4,12,3] → [5,16,5]`; Traca vuelve a editar y guardar manteniendo el mismo registro. | Pendiente de probar con la app. |
| **Symmetry**, curva abierta y continuidad de posición | Sí. La mitad reflejada sigue la fuente. | Sí: después de editar en Rhino, la curva pasa a `[0,3,2] → [-6,7,2]`; el retorno recalcula y conserva el identificador. | Pendiente de probar con la app. |
| **ExtractIsoCurve**, superficie de una cara y dominio completo | Sí. La curva conserva el parámetro relativo al mover la superficie. | Sí: después de editar en Rhino, los extremos son `[0,1,2] → [8,1,2]`; Traca vuelve a editar y conserva el identificador. | Pendiente de probar con la app. |
| **ExtractClippingSlices**, corte plano de una esfera | Sí. Al mover la esfera 1 mm en X, el corte se mueve 1 mm en X; conserva la identidad. | Rhino abre geometría y detecta el registro. El corte **no** ha seguido la edición en la prueba de Rhino ejecutada; no se ha verificado el recálculo en Rhino. | Pendiente de probar con la app. |
| **Mirror**, copia de una línea, polilínea abierta, NURBS abierta o periódica, o caja B-rep con plano fijo | Sí, a partir de un registro nativo de Rhino v8 reconocido. | Sí, incluido un plano desplazado. El sólido mantiene el volumen de 27 unidades cúbicas y la orientación hacia afuera. | Pendiente de probar. |
| **ExtrudeCrv**, dirección +Z con una polilínea horizontal, un círculo o una NURBS cerrada, también periódica | Sí, para los registros nativos verificados, con o sin tapas en los casos indicados. | Sí: la polilínea cerrada y la NURBS mantienen las dos tapas, pasando la extrusión circular de dos lados de Z=−2–6 a Z=0–8. | Pendiente de probar. |
| Registro desconocido o con una pieza de origen ausente | **Preservado, no recalculable**. Se bloquea guardar si la salida pierde el registro. | Se conserva el registro, no se promete el recálculo. | Mismo límite. |
| 3DM sin historial nativo | **Solo geometría** con respecto a Rhino. Puede contener historial propio de Traca. | La extrusión gemela generada en Rhino 8 sin grabar historial se abre como geometría sola. | Mismo límite. |

Para pasar entre Rhino 8, Rhino 9 y Traca, elige **3DM v8**. Fuera de los casos anteriores, un registro visible o un archivo que se abre **no** demuestra que la otra app pueda recalcularlo. Esto no convierte la cronología de Fusion ni los grafos de Grasshopper en historial nativo.

## Reproducción

```sh
npm ci
TRACA_3DM_MATRIX_OUT=/tmp/traca-proves-3dm node --test tests/operation-matrix.test.mjs
node --test tests/history-3dm.test.mjs
```

La primera prueba genera los modelos de partida y los archivos guardados por Traca, y registra los UUID y las coordenadas esperadas en JSON. En Rhino, abre solo el 3DM inicial, activa la actualización de los resultados del historial y mueve el objeto de entrada elegido (UUID en `input`). Desplázalo **(2,3,4)** para la copia de plano, **(0,3,2)** para la simetría, **(0,0,2)** para la isocurva y **(1,0,0)** para el corte. Comprueba las coordenadas del resultado en el JSON y guarda un nuevo .3dm v8. Al abrirlo en Traca, el objeto de salida y el registro deben conservar sus identificadores y responder a otra edición.

### Controles de Rhino: ExtrudeCrv con y sin historial

Se han creado dos extrusiones independientes en Rhino 8.37 a partir de un rectángulo cerrado, con `DeleteInput=No`. En el primer archivo se ha grabado historial y Rhino confirma que el resultado tiene un registro. La versión de ese control todavía lo marcaba como **preservat**; al añadir una tercera línea sin relación con la extrusión y guardar, el registro original se conserva byte a byte. El segundo archivo, con la misma geometría y sin grabar historial, se marca como **sólo geometría**. Usar este segundo archivo como posible guardado del primero activa correctamente la protección contra pérdida. Ninguno de los archivos sintéticos incluye datos ni diseños del usuario.

## Ampliación con Rhino 8.37 (9 de diciembre de 2026)

En este segundo lote se ha utilizado el código público `a0afa4f6` y el DMG Apple Silicon del preestreno 2. Todo el intercambio de geometría e historial se hace con **un solo archivo .3dm v8 por documento**. Los JSON de la prueba sólo contienen las medidas y los identificadores esperados; ninguna aplicación los necesita para abrir ni recalcular el modelo.

| Variante | Edición en Rhino 8.37 a partir de un 3DM de Traca | Regreso a Traca |
| --- | --- | --- |
| **Loft recto**, dos perfiles abiertos cúbicos | Sube 2 mm el perfil superior. Las dos esquinas de este borde pasan de Z=0 a Z=2; el borde inferior no se mueve. | Reabre y recalcula con una segunda subida hasta Z=4. |
| **ExtractIsoCurve en V**, un plano de 8 × 6 mm | La curva sigue la cara en Z=2 y mantiene X=3 y Y=0, 3 y 6 en los tres puntos verificados. | Reabre y recalcula la isocurva a Z=4. |
| **Symmetry suave**, extremo inicial de una curva cúbica abierta | Al subir la fuente 2 mm, el inicio, medio y final de la copia mantienen X/Y y llegan a Z=2. | Reabre y recalcula la copia reflejada en Z=4. |

Rhino reconoció y recalculó el registro nativo en los tres casos. El guardado por Rhino y el nuevo recálculo en Traca conservaron los identificadores del registro y de los objetos implicados. El plano de simetría puede moverse con la entrada sin que el registro pierda la identidad. El **DMG público** también abrió las tres variantes, añadió una caja independiente, las guardó y reabrió con las mismas medidas y relaciones de historial. Esta prueba del paquete es complementaria y no sustituye a la prueba de edición de la entrada. Véase [las medidas y huellas de la ejecución](../evidencies/rhino8-expansion.json).

Son casos concretos en macOS y en formato v8, **no** una afirmación sobre todas las variantes, otros comandos, sistemas operativos o el historial de Fusion. La prueba anterior de `ExtractClippingSlices` en Rhino sigue sin recálculo verificado.

### Repetir la ampliación

1. Crea los modelos en un directorio nuevo, sin espacios en la ruta para facilitar las macros. Conserva una copia de los modelos originales aparte: Rhino puede autoguardar el documento de prueba al editarlo. Copia la sonda:

   ```sh
   TRACA_RHINO8_PROOF_OUT=/tmp/traca-rhino8-prova-nova node --test tests/rhino8-expanded.test.mjs
   cp scripts/verify-rhino8-expanded.py /tmp/traca-rhino8-prova-nova/probe.py
   ```

2. Con la actualización de los resultados de historial activa, abre cada `.3dm` sintético en Rhino 8 y, desde ese documento activo, ejecuta dos veces `_-RunPythonScript /tmp/traca-rhino8-prova-nova/probe.py` como órdenes separadas. La primera aplica la edición y la segunda comprueba sus efectos, después de que Rhino haya terminado el recálculo. Sólo guarda una copia nueva `*-Rhino8.3dm` cuando pasan las medidas y se conserva el historial. Si el documento activo no es el archivo sintético esperado, la sonda no edita.
3. Valida los guardados de Rhino en Traca y vuelve a recalcularlos; el test comprueba la geometría y el registro después de reabrir el 3DM resultante:

   ```sh
   TRACA_RHINO8_PROOF_INPUT=/tmp/traca-rhino8-prova-nova \
   TRACA_RHINO8_PROOF_RETURN=/tmp/traca-rhino8-prova-nova \
   node --test tests/rhino8-expanded.test.mjs
   ```

4. Opcionalmente, ejecuta el ejecutable dentro del DMG con `--verify ENTRADA.3dm SORTIDA.3dm` (directorio separado, salida nueva, mismo nombre base). Con `TRACA_RHINO8_PROOF_INPUT` apuntando a las copias no abiertas en Rhino y `TRACA_RHINO8_PROOF_PACKAGED` en las salidas, el mismo test verifica independientemente las medidas y la identidad del registro.

### Una orden diferente creada en Rhino: Mirror

Rhino 8 creó una copia reflejada de una línea y grabó su historial nativo. El DMG de Traca abrió este 3DM, añadió una caja independiente y lo guardó manteniendo los **645 bytes** del registro originales. Traca le marcaba «para continuar en Rhino»: aquella versión todavía **no recalculaba Mirror**. Al reabrir la copia de Traca a Rhino, subimos la línea de entrada 2 mm. La línea reflejada también pasó de Z=0 a Z=2, con los mismos extremos X/Y y el historial todavía activo.

Para repetir el control, copia también `scripts/verify-rhino8-mirror.py` en el directorio de los archivos sintéticos. Abre `MirrorSeed.3dm` en Rhino 8 y ejecuta la sonda una vez. Con el DMG de Traca, prueba el archivo resultante `Mirror-Rhino8.3dm` mediante `--verify`, con nombre de salida `Mirror-roundtrip.3dm` en el mismo directorio. Abre esta copia a Rhino 8 y ejecuta la sonda dos veces en órdenes separadas. Conserva una copia intacta de `Mirror-roundtrip.3dm` de **abans** para abrirlo en Rhino, porque el autodesayuno de Rhino puede cambiar el archivo abierto. Para validar, coloca la copia intacta en un directorio con `Mirror-Rhino8.3dm`, `Mirror-recalculated-Rhino8.3dm` y los dos recibos `MirrorSeed-result.json` y `Mirror-roundtrip-result.json`. Por último:

```sh
TRACA_RHINO8_PROOF_MIRROR=/tmp/traca-rhino8-prova-nova node --test tests/rhino8-expanded.test.mjs
```

### Espejo y extrusión con recálculo en Traca

El nuevo código adopta variantes verificadas de dos órdenes de historial **creat en Rhino**. No genera nuevos registros nativos para estas dos órdenes de Traca. Cuando se edita la fuente, guarda la geometría y conserva el registro original byte a byte en el mismo **.3dm v8**. Los archivos con una variante no reconocida, una referencia ausente o geometría que no concuerda con el registro se conservan sin prometer recálculo. El espejo requiere una reflexión plana fija y objeto completo. En sólidos, se adopta una B-rep simple con seis caras planas de un único contorno, doce aristas rectas y ocho vértices valientes a tres aristas. La prueba verifica que se conserva el volumen, la orientación hacia afuera y el propio identificador. No incluye sólidos complejos, superficies abiertas, subcurvas o planos vinculados a otro objeto.

La extrusión exige un perfil horizontal único y los campos verificados (distancia positiva en dirección +Z). En un círculo, la pared conserva la representación NURBS racional exacta, sin poligonización. También se ha probado una NURBS de grado 3 cerrada, no periódica y periódica. En el caso periódico, Rhino y Traca mantienen la **fuente periódica** y fijan los nudos de los extremos sólo en una copia del perfil de pared. No se modifica el dominio ni se vuelve a ajustar la curva. En la prueba de ida y vuelta se han comparado 41 puntos en los mismos parámetros, el estado de la costura, las dos tapas y los identificadores del registro y de los objetos. En el espejo, fuente y copia siguen siendo periódicas.

En caso de otra representación nativa que no coincida con la geometría prevista, se mantiene el registro sin recálculo. En el lote verificado con Rhino 8.37 no se probaron la dirección oblicua, la distancia negativa, la conicidad, ambos lados sin tapas ni los perfiles múltiples. Vea más abajo las nuevas pruebas sintéticas. El recálculo de los casos periódicos se ha verificado con Rhino 8.37 y Traca nativa en macOS, no con Rhino 9, Windows o Linux.

La implementación es propia y se basa en archivos sintéticos creados con Rhino 8.37 y en las referencias públicas de McNeel: [Transform.Mirror](https://developer.rhino3d.com/api/rhinocommon/rhino.geometry.transform/mirror), [ExtrudeCrv](https://docs.mcneel.com/rhino/8/help/en-us/commands/extrudecrv.htm), [Extrusion](https://developer.rhino3d.com/api/rhinocommon/type/rhino.geometry.extrusion/) y [Brep.SolidOrientation](https://developer.rhino3d.com/api/rhinocommon/type/rhino.geometry.brep/?member=solidorientation). No se distribuyen ejecutables de Rhino, archivos de prueba generados por Rhino ni su código.

Para repetir la prueba completa, prepara un 3DM v8 de espejo como en la sección anterior y un `ExtrudeCrv-native.3dm` con historial activado, un rectángulo cerrado de dimensiones 4×3 a XY, origen (0,0,0), y el orden `_-ExtrudeCrv _DeleteInput=_No _Solid=_No 4`. Utiliza sólo datos sintéticos. Ejecuta:

```sh
TRACA_RHINO8_SIMPLE_INPUT=/ruta/entrades-sintetiques TRACA_RHINO8_SIMPLE_EXCHANGE=/ruta/intercanvi-nou node --test tests/rhino8-simple-history.test.mjs
cp scripts/verify-rhino8-simple-history.py /ruta/intercanvi-nou/
```

Con el recálculo automático del historial activado, lanza la sonda desde el Rhino 8 ya abierto con `rhinocode script`. Abre los dos archivos temporalmente en documentos sin ventana, mueve las fuentes, comprueba los UUID y escribe archivos diferentes con las medidas. No abre ni cambia el documento del usuario. Luego verifica el regreso con las dos variables `TRACA_RHINO8_SIMPLE_INPUT` y `TRACA_RHINO8_SIMPLE_RETURN` (directorio de intercambio) y el mismo test. El test también comprueba que la desaparición de la fuente no se anuncie como recálculo.

Para repetir la ampliación, copia `scripts/create-rhino8-simple-variants.py` en un nuevo directorio. Ejectala con `rhinocode script` en Rhino 8 en macOS: crea ventanas separadas para los modelos de prueba, sin editar documentos abiertos previamente, y sólo guarda archivos sintéticos con nombres nuevos. Indica este directorio con `TRACA_RHINO8_SIMPLE_VARIANTS`. Indica un directorio nuevo con `TRACA_RHINO8_SIMPLE_EXCHANGE` para preparar la ida, ejecuta la sonda de verificación de Rhino desde ese directorio y vuelve a ejecutar el test con `TRACA_RHINO8_SIMPLE_VARIANTS_RETURN` apuntando a él. Las variantes de la ampliación verifican el recuento de tapas, UUID, límites geométricos en los tres ejes y bytes del registro nativo.

Para probar también el sólido, el círculo y la NURBS con tapas, indica el mismo directorio de entrada con `TRACA_RHINO8_SIMPLE_SOLIDS` y el directorio de los archivos que devuelve Rhino con `TRACA_RHINO8_SIMPLE_SOLIDS_RETURN`.


Para las dos operaciones con una NURBS periódica, utiliza `TRACA_RHINO8_SIMPLE_PERIODIC` para el directorio de archivos originales y `TRACA_RHINO8_SIMPLE_PERIODIC_RETURN` para los 3DM devueltos por Rhino. La prueba local de nudos y geometría paramétrica se ejecuta siempre, incluso sin tener Rhino instalado.

### Ampliación con archivos sintéticos v8

Traca también puede recalcular un **Mirror** de plano fijo para polilíneas cerradas, arcos/circunferencias y NURBS cerradas no periódicas, siempre que la geometría de origen y la copia concuerden con el registro. Para **ExtrudeCrv** de un perfil horizontal único, el reconocimiento admite el signo de la distancia, la dirección vertical inversa y la extrusión a dos lados sin tapas. Se comprueban el perfil, los extremos del recorrido y las tapas antes de dar el caso por recalculable.

Las pruebas sintéticas cubren la simetría de polilíneas cerradas y circunferencias, la extrusión negativa o en sentido inverso y la extrusión bilateral sin tapas con perfil abierto o cerrado. Hacen una edición, guardan, reabren **solo el `.3dm`**, hacen una segunda edición y comprueban que el registro sigue siendo idéntico byte a byte:

```sh
node --test tests/rhino-native-history-variants.test.mjs
```

Estos archivos de prueba no prueban la ida y vuelta de las nuevas variantes con Rhino 8 o 9; una disposición de campos o geometría que no coincida con las condiciones continua **preservada, no recalculable**. Una extrusión oblicua o cónica, con varios perfiles o un resultado B-recibo no equivalente a la extrusión simple, queda fuera de esta ampliación.
