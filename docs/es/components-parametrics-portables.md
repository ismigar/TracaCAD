# Componentes paramétricos portables V2

Un componente portable es un pequeño grafo escrito en JSON. Traca lo calcula con sus propias operaciones. El paquete no incluye JavaScript, Python, C#, plug-ins de Rhino, comandos, archivos vinculados ni acceso a la red. Tampoco depende de otro paquete y no altera el árbol de operaciones del modelo.

## Pruébalo

1. Abre Traca CAD y ejecuta `Connectors`. Importar [Taladro-v2.tracaext.json](../../Exemples/Trepant-v2.tracaext.json).
2. Abre el grafo de ejemplo [Prueba-taladro.tgraph](../../Exemples/Prova-trepant.tgraph). Verás un punto en (12, 20, 0) y un círculo de diámetro 6, en las unidades del documento.
3. Edita el número del diámetro de 6 a 8 para ver el radio cambiar de 3 a 4. El grafo sólo previsualiza la geometría. Para añadirla al modelo, elige **Convierte en objetos**.
4. Para reutilizar el componente en otro grafo, busca **Círculo de taladro** en la paleta. Para compartir un grafo que lo utilice, envía también el archivo del complemento para instalarlo en la otra máquina.

## Crear un

Parte del ejemplo, asigna al paquete un identificador propio, como `nom.taller`, y pone un identificador estable en cada componente. Un identificador sigue el patrón `^[a-z][a-z0-9._-]{0,47}$`. Los identificadores de paquete y componente forman la clave que se guarda en el grafo, p. ej. `taller.portable:cercle-trepant`. No cambies una clave ni el orden de los puertos mientras el componente deba seguir abriéndose con grafos anteriores. Si distribuyes un cambio incompatible, utiliza una nueva clave.

El manifiesto lleva `format: "traca-extension"`, `version: 2` y `profile: "portable-graph"`. [JSON Schema](../esquema-connector-v2.schema.json) ayuda a escribir uno en un editor. El validador de Traca también comprueba las relaciones entre nodos y los tipos de cables, que el esquema no puede comprobar solo.

- El grafo debe tener exactamente un nodo `input` o `output` por cada puerto declarado, con `params.index` empezando por 0. Todos los nodos deben alimentar alguna salida.
- Las entradas del componente son numéricas. Los nodos `number` toman una constante `params.value`, sin cable de entrada. El resto de operaciones carecen de parámetros arbitrarios. Cada entrada interna recibe un solo cable del tipo correcto y no puede haber ciclos.
- Una conexión es `{"from":"origen","out":0,"to":"desti","input":0}`. `x` y `y` sólo sitúan la caja en el lienzo. Los índices de conexión comienzan por 0.
- Guarda el paquete como `.tracaext` o `.tracaext.json` e importalo. Para probar cambios con el mismo identificador, primero retira la versión de prueba desde el gestor; la app no la sobrescribe automáticamente.

| Tipo de nodo | Entradas internas | Salidas internas |
| --- | --- | --- |
| `input` | Cabo | Número |
| `number` | Cabo | Número |
| `addition`, `subtraction`, `multiply`, `division`, `minimum`, `maximum` | Dos números, en orden | Número |
| `abs`, `negative`, `sqrt` | Número | Número |
| `pointXYZ` | X, Y, Z numéricos | Punto |
| `line` | Punto inicial, punto final | Línea |
| `circle` | Punto central, radio positivo | Círculo en el plano XY del centro |
| `output` | Número, punto, línea o círculo | Puerto de salida del componente |

Un paquete admite hasta 16 componentes, 8 entradas y 8 salidas por componente, 64 nodos y 128 cables por componente y 512 nodos y 1.024 cables en total. Los valores de entrada y las constantes deben ser números finitos de valor absoluto como máximo 10¹². Un llamamiento admite como máximo 256 ramas y 1.024 valores de entrada en total y comparte el presupuesto de cálculo del grafo que lo llama.

## Compatibilidad y límites

El documento de Taladro y el conector son diferentes: el `.tgraph` guarda la referencia al conector, no instala el código. Si no está o está desactivado, el grafo y los cables se mantienen, pero esa caja indica que no se puede calcular. Las salidas con geometría no pueden pasarse directamente a una entrada de componente portable V2, que sólo admite números; sí se pueden pasar a otras cajas compatibles de Traca.

V2 introduce un nuevo formato y no cambia los manifiestos V1 ni la lectura de GH/GHX/GHZ. No se puede cargar un plug-in de Grasshopper pasándolo a JSON, ni ejecutar scripts, bucles, comandos de Rhino o blogs sin equivalente. Para llevar una operación, es necesario describirla como grafo propio con las primitivas disponibles. Para probar un aporte, añade un grafo sintético y comprueba las salidas numéricas o geométricas con `node --test tests/portable-graph-extension.test.mjs`.
