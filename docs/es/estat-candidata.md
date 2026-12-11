# Comprobaciones de la candidata GPLv3

2026-12-09. Comprobaciones del código fuente publicado y de los paquetes de prueba locales. Existe un [DMG público de preversión](https://github.com/ismigar/TracaCAD/releases/tag/v2.160.3-preview.1), no notarizado ni marcado como estable.

- 29 pruebas con una instalación limpia; auditoría de los catálogos y del conjunto OEIS; licencias de las dependencias del paquete identificadas.
- Código propio bajo GPL-3.0-only. Datos y código de terceros con avisos separados.
- Lector de grafos con asociaciones documentadas; los blogs no disponibles no se calculan, pero se puede recuperar su documento original. Los calendarios sin implementación verificable dan un aviso sin alterar su código.
- Edición web verificada en Chrome sin redirigir tráfico a ningún servicio.
- Loft probado entre Traca y Rhino 8/9 en un solo .3dm. El DMG Apple Silicon también reexporta este documento conservando el registro. No está notarizado.
- Se ha vuelto a enlazar offline OpenCascade con la receta fijada de Replicad, los wrappers del mismo commit y la imagen TauCAD íntegramente identificada. El resultado JS, WASM y tipos coincide byte a byte con npm 1.2.1. El WASM del resultado ha calculado correctamente el volumen 24 de una caja 2×3×4. Se han reemplazado las bibliotecas estáticas de la imagen. No es una compilación de cero de todas las bibliotecas C++ ni una determinación jurídica.

El DMG de preversión, los avisos y los archivos de código fuente se distribuyen por separado en GitHub Releases. Una futura demo alojada también distribuiría el WASM y requeriría una revisión separada.
