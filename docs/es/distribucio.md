# Distribución de Traca CAD

El código fuente validado es público en [ismigar/TracaCAD](https://github.com/ismigar/TracaCAD), con un historial nuevo. Las versiones anteriores, modelos personales e instaladores antiguos no forman parte de este repositorio. El DMG de Apple Silicon se publica como [preversión](https://github.com/ismigar/TracaCAD/releases/tag/v2.160.3-preview.1), no como versión estable.

Para contribuir, clone la rama pública `main` en una carpeta nueva. No suba ramas, etiquetas ni historial del antiguo repositorio, aunque la copia antigua apunte a la misma URL.

## Procedencia y compatibilidad

| Función | Cómo se conserva | Prueba o condición pendiente |
| --- | --- | --- |
| Geometría 3DM e historial nativo | openNURBS/rhino3dm; se distingue historial recalculable, preservado y geometría sola | Loft verificado en ambos sentidos con Rhino 8 y 9; no generalizar a todas las órdenes |
| Recorte y cajas SubD | Datos sintéticos generados con el SDK abierto; generadores en `scripts/` | Pruebas de creación, transformación y reapertura |
| Rallados estándar e importes PAT | Patrones de sistema de openNURBS, con aviso; los `.pat` particulares son importes | Prueba de ida y vuelta PAT |
| Figuras de escalera | Siluetas paramétricas originales de Traca, sin las figuras de GH2 | No son copias de los originales. Etiquetas comunes son aproximaciones de ademán |
| Grasshopper, Gold, Elefront y Human | Importes locales de los archivos del usuario; no se empaquetan ejecutables ni recursos de los autores | Blogs sin implementación identificados; no se ejecutan complementos propietarios dentro Traca |
| Joyería | Distribución, grapas y castón con bisel propios | Ejemplo editable; mallas, no equivalencia automática con todos los grafos Gold |
| Render de alta calidad | El usuario instala Blender; Traca exporta la escena localmente | PNG verificado con Blender 4.5 en el flujo web; falta prueba del mismo flujo en la app nativa |
| Corte, sólidos y superficies | OpenCascade y Manifold, manteniendo avisos e instrucciones de sustitución | Código de enlace, WASM y tipos reproducidos byte a byte con la receta fijada; no se han recompilado de cero todos los objetos C++ |
| Catálogos de compatibilidad nativa | Identificadores, puertos y tablas mantienen la apertura de grafos | Los catálogos de procedencia pendiente se excluyeron; las asociaciones disponibles se basan en interfaces documentadas |
| Conjuntos de datos y fuentes | Avisos separados en el directorio `licenses/` | OEIS regenerado de las fuentes oficiales; las licencias de terceros constan en los avisos |

Véase la [matriz de Rhino](compatibilitat-operacions.md) y el detalle de [el importador de Grasshopper y Gold](compatibilitat-gh2-publica.md).

## Control antes de distribuir

1. Hacer una copia nueva sin el historial anterior; revisar archivos grandes, metadatos, ejemplos, configuración y secretos. No incorporar los archivos originales de Rhino, Grasshopper y Gold ni modelos personales.
2. Hacer `npm ci`, `npm test` y `npm run build` sin reutilizar dependencias locales; probar la demo sólo con los archivos destinados al usuario. Para el núcleo OpenCascade, ejecutar también `npm run verify:occ`. La identidad del binario de prueba y los límites de la verificación se encuentran en [el aviso de OpenCascade](../../licenses/OpenCascade.txt). La fuente y la receta pinadas están en [Reconstruir OpenCascade](reconstruir-opencascade.md).
3. Probar en Rhino 8 y Traca con un solo `.3dm` en ambos sentidos. Inspeccionar que no se pierdan los vínculos de historial que Traca declara conservar.
4. Probar los importes en un perfil nuevo y reabriendo el navegador. Si un blog no se puede ejecutar, el original y los cables deben seguir recuperables.
5. Separar la aprobación de código fuente, demo e instalador. El instalador nativo no puede darse por verificado con una prueba web. Es necesario revisar los archivos que incluye, las bibliotecas y los avisos, y probarlo en cada plataforma publicada. Véase [la candidata nativa Apple Silicon](app-nativa-mac.md) para las pruebas locales.
6. Incluir GPL-3.0-only para el código propio y los avisos específicos de terceros.

## Comprobación automatizada de procedencia

`npm run audit:release` rehace el mapa del paquete real de la app y devuelve error si todavía están las tablas pendientes enumeradas en [Procedencia de los catálogos](procedencia-catalegs.md). Con `-- --report-only` puede generarse el mismo informe sin convertir la revisión pendiente en un error del proceso. El control es informativo para la copia privada y obligatorio antes de su distribución; no verifica por sí solo todos sus derechos ni aprueba una publicación.

## Prueba del DMG en un entorno limpio

La [prueba en dos máquinas virtuales nuevas de GitHub](https://github.com/ismigar/TracaCAD/actions/runs/48340310955) descargó el DMG público sin iniciar sesión, comprobó su huella y copió la app fuera de la imagen montada. En macOS 15.8.2 y 26.7.2 Apple Silicon, sin Rhino ni Blender, la app abrió y volvió a guardar el Loft de prueba, preservando los cuatro objetos y el registro de historial.

La comprobación de Gatekeeper rechazó la preversión no notarizada en ambos casos. La apertura automatizada no valida la primera apertura desde Finder ni la compatibilidad de todas las órdenes.

## Preparar y verificar un paquete local

Desde una copia limpia del repositorio público, para verificar y compilar la versión web:

```sh
npm ci
npm test
npm run audit:release
npm run build
npm run verify:occ
```

Para preparar una prueba web en una carpeta nueva: `npm run package:preview -- ./Prova-local`. El manifiesto `PROCEDENCIA-CANDIDATA.json` identifica archivos y huellas del código fuente; no certifica ni aprueba la publicación de un instalador. La licencia GPLv3 se aplica al código propio; el texto completo y el aviso de alcance también viajan con las distribuciones compiladas. Los conjuntos de datos y las bibliotecas de terceros conservan los avisos específicos.
