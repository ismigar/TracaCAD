# Traca CAD, candidata nativa para macOS

**Prueba privada para Apple Silicon con macOS 14 o posterior.** No es un DMG de distribución, ni está notarizada. Tiene una identidad, preferencias, biblioteca de patrones y directorio de recuperación separados de la Traca CAD instalada. No cambia ninguna aplicación existente ni el gestor predeterminado de los archivos.

## Qué aporta la app nativa

- Ventanas nativas, menús propios en catalán, ventanas flotantes, diálogos de archivo e integración con el entorno de edición de Traca.
- El propio editor 3D y de grafos de la prueba web, ejecutado localmente con WebKit.
- Ayudantes OpenNURBS para planos, SubD, bloques vinculados, operaciones de geometría, herramientas de dibujo, estilos de sección y sesiones de trabajo; más contornos de letra con CoreText. Es necesario validar individualmente los flujos especializados antes de prometer paridad.
- Render Cycles con **Blender proporcionado por el usuario** a `/Applications/Blender.app` o `~/Applications/Blender.app`. No se distribuye Blender ni se activa la ejecución de scripts de las escenas.

Quedan fuera el menú original y los archivos de ejemplo, barras, patrones y complementos incluidos con Rhino/Grasshopper/Gold. Los patrones PAT que el usuario puede utilizar se pueden añadir al directorio `~/Library/Application Support/Traça CAD Candidate/Patrons`. Las tablas de compatibilidad de procedencia pendiente no se incluyen en la edición pública. La comprobación de la interoperabilidad con el **programa Rhino** es diferente de la prueba automática del SDK.

## Construcción y verificación

Con Node 22, las dependencias del proyecto y Xcode Command Line Tools:

```sh
npm ci
node scripts/build-native-mac.mjs "$PWD/Traça-CAD-Prova.app"
```

La ruta debe ser nueva. El constructor no escribe ni en `/Applications` ni sobre una aplicación existente. Se compilan los ayudantes de Traca con las cabeceras originales de [OpenNURBS 8](https://github.com/mcneel/opennurbs/tree/fe7be5f4dd51f0d1ff2e8a3cc6b02d3a3058f866) y [OpenNURBS 9](https://github.com/mcneel/opennurbs/tree/39742772f4576e2c78063b2c725b10e8fd925500), y los binarios publicados de [Rhino3dm 8.6.0](https://www.nuget.org/packages/Rhino3dm/8.6.0) y [Rhino3d 9.2.0-beta.1](https://www.nuget.org/packages/Rhino3dm/9.2.0-beta.1). Se comprueban las sumas SHA-256; no se incluyen archivos de cabeceras copiados de Rhino. La compilación genera una firma local ad hoc, sin pretender sustituir a una firma de distribución.

El constructor admite los archivos fuente oficiales ya descargados vía `TRACA_OPENNURBS_8_ARCHIVE` y `TRACA_OPENNURBS_9_ARCHIVE`, o las bibliotecas publicadas vía `TRACA_RHINO3DM_8_NATIVE` y `TRACA_RHINO3DM_9_NATIVE`. En todos los casos se valida la misma suma.

La prueba siguiente abre un 3DM sintético por el flujo nativo de archivo, consulta el núcleo de planos y el contorno de letra y escribe una copia .3dm v8. No pone ninguna ventana delante, ni abre documentos reales:

```sh
node scripts/make-rhino8-loft-proof.mjs "$PWD/prova-rhino8-nova"
"$PWD/Traça-CAD-Prova.app/Contents/MacOS/TracaCAD" --verify-native \
  "$PWD/prova-rhino8-nova/Traça - Loft editat.3dm" "$PWD/prova-rhino8-nova/Sortida nativa.3dm"
codesign --verify --deep --strict "$PWD/Traça-CAD-Prova.app"
```
