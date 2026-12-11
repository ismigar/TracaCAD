# Fabricación: DXF 2D, STEP e intercambio con Rhino 8

En el menú **Exporta geometría** de Traca hay dos opciones de fabricación. Usa una selección explícita cuando quieras controlar exactamente qué se incluye:

- **DXF 2D (milímetros)**. Exporta líneas, polilíneas, arcos y círculos horizontales exactos. Tienen que compartir cota; el archivo conserva las coordenadas X/Y y sólo pone Z a cero. Las capas separan los caminos de corte y grabado: puedes exportar sólo las marcas o enviar ambas capas y asignar la operación a la cortadora. Traca no convierte automáticamente texto, curvas libres, sólidos ni geometría inclinada. No cambies la escala cuando importes; comprueba una distancia conocida antes de grabar o cortar. Algunos programas leen las unidades del archivo con un valor por defecto manual: elige mm.
- **STEP de sólidos (milímetros)**. Escribe sólidos B-rep cerrados: no son mallas ni un STL reetiquetado. Si detecta una malla, una superficie abierta, unidades sin definir o una forma que no puede convertirse válidamente, rechaza la exportación. Esto no exporta historial CAD ni promete que todas las combinaciones de caras recortadas, caparazones o geometrías especializadas sean transferibles.
- **3DM v8**, con **Guardar como…**. Es el formato común para Traca, Rhino 8 y Rhino 9. El archivo conserva geometría nativa e historial cuando la operación es interoperable. Consulta la [matriz de operaciones](compatibilitat-operacions.md) y el [procedimiento de Rhino](compatibilitat-3dm.md). Ni el STEP ni el DXF sustituyen al 3DM para conservar la relación entre operaciones.

Esta parte añade **exportación**; no añade importación DXF/STEP a Traca ni certifica una cortadora concreta. Mantenga las versiones originales del diseño.

## Pruebas reproducibles

```sh
npm ci
TRACA_FABRICATION_OUT=/tmp/traca-proves-fabricacio node --test tests/fabrication-workflows.test.mjs
npm run build
TRACA_CHROME=/ruta/a/chrome node --test tests/fabrication-browser.test.mjs
```

Sin `TRACA_FABRICATION_OUT` las pruebas no escriben archivos en el disco. Si lo indicas, utiliza una carpeta de pruebas, no de diseños reales. `TRACA_CHROME` es el camino del ejecutable de Chrome o Chromium, no un navegador remoto. La prueba abre una sesión local temporal y cierra el proceso al terminar. En Windows se pueden asignar estas variables con la sintaxis de entorno de PowerShell.

| Caso sintético | Qué se verifica |
| --- | --- |
| **Regle de madera en L** | Contorno de **150 × 110 mm** cerrado, espesor no exportado, 182 marcas separadas de corte. Paso de **1 mm** desde el ángulo interior **(25,25)**. También se genera un archivo sólo de grabado. Un lector independiente ezdxf 1.4.3 ha abierto ambos sin errores ni reparaciones. Se comprueban círculos/arcos, conversión de pulgadas y el rechazo de una selección inclinada o no compatible. |
| **Alza de prueba de 15 mm** | Sólido con una muesca, **40 × 30 × 15 mm**, con **16.500 mm³** de volumen. El lector STEP comprueba una única pieza sólida válida, cotas y volumen a partir de las caras del B-rep, no de triángulos. La conversión de una pulgada se verifica como **25,4 mm**. |
| **Loft con historial**, un único archivo | Un 3DM v8 con tres perfiles abiertos, una superficie y su registro nativo, sin archivos auxiliares. Se mueve un perfil, se recalcula la superficie, se reabre la salida y se comprueban los identificadores. Para validar en Rhino 8 real es necesario abrir y editar el 3DM, no sólo ejecutar las pruebas del SDK. |

La prueba de Chromium utiliza el mismo diálogo de exportación que el usuario, completa descargas DXF y STEP y reexporta el historial 3DM en un solo archivo. Verificada en macOS; Windows y Linux deben validarse en su entorno. La estructura y las unidades DXF siguen la [referencia oficial de Autodesk](https://help.autodesk.com/cloudhelp/2026/ENU/AutoCAD-DXF/files/GUID-A85E8E67-27CD-4C59-BE61-4DC9FADBE74A.htm).

**Verificación independiente en Rhino 8.37.26307.15002.** Su lector STEP reabrió el suplemento como una sola pieza B-rep válida, con caja delimitadora **(0,0,0) → (40,30,15) mm** y volumen exacto de **16.500 mm³**. También abrió el 3DM v8 de prueba con cuatro objetos y un registro nativo, sin archivos auxiliares. El lector DXF sin interfaz de Rhino no devolvió ninguna importación en esta prueba. El DXF se verificó con el lector independiente ezdxf. Queda pendiente su verificación en Rhino y en una cortadora.
