# Encontrar en Traca las órdenes que conoces de Rhino 9

Comparación de la edición nativa de Traca con Rhino 9 para Mac. Los menús y barras de Traca se generan a partir de sus propias órdenes. Un atajo a la misma familia no implica que todos los modos, formatos o complementos sean equivalentes.

## Órdenes que ya estaban, ahora más fáciles de encontrar

| Lugar en Traca | Qué encontrarás |
| --- | --- |
| **Archivo** | Imprimir (⌘P), importa planos, estilos de cota, planes de construcción, vistas y guías desde un 3DM. También tienes la sesión de trabajo y las opciones de copia del documento. |
| **Superficies** | Plano, transición (Loft), barrido con una o dos guías y revolución, sin buscarlos en el catálogo alfabético. |
| **Sólidos** | Extrude una curva, vacía, tapa, redondea y combina sólidos. El tipo de geometría admitido depende de la operación; no todos los casos tienen el mismo resultado que en Rhino. |
| **Dibujo** | Cotas lineales, de radio, diámetro y ángulo, y acceso a los planos y estilos de sección. |
| **Renderiza** | Render y previsualización, render en una ventana, render por lotes de vistas guardadas, luces, materiales y marco seguro. |
| **Ventana → Paneles** | Capas, objetos, propiedades y vistas guardadas. |

La barra principal tiene dos botones por fila. Puedes abrir las opciones de un botón con el triángulo o con **Opción + flecha abajo**; **Mayúsculas + Retorno** ejecuta la alternativa. El resto de órdenes siguen en los menús y en el catálogo.

## ¿Qué es limitado o todavía no tiene equivalente

- **Versiones y formatos.** **Guardar como a** permite 3DM v8 y, cuando la conversión está verificada, v9. Si el documento ya es v9, no se ofrece aplanarlo a v8 con pérdida. No incluye todos los formatos de Rhino ni el navegador de versiones de macOS. **Archivo → Importa** admite DXF de texto con geometría plana y un subconjunto de sólidos cerrados STEP; no es un lector de todos los archivos DXF/STEP. [Guardar en Rhino 9](https://docs.mcneel.com/rhino/9mac/help/en-us/commands/save.htm)
- **Geometría avanzada.** Las órdenes de booleanos, vaciado y uniones de aristas existen. Algunos casos están limitados a formas planas o convexas, o producen una malla. No todos los casos se conservan como sólidos NURBS editables.
- **Grafos y extensiones.** El reproductor de Rhino puede ejecutar una definición con sus entradas sin abrir el editor de Grasshopper. En Traca, el [reproductor de grafos](reproductor-grafs.md) permite ajustar las entradas y calcular un grafo compatible sin tocar el editor. Sólo incorpora el resultado al modelo si se lo pides. No ejecuta scripts ni complementos externos. El gestor de rastreo es para los conectores propios y no es un gestor de paquetes de Rhino ni carga sus complementos compilados. [Grasshop para Rhino](https://docs.mcneel.com/rhino/9mac/help/en-us/commands/grasshopper.htm) · [Gestor de paquetes de Rhino](https://docs.mcneel.com/rhino/9mac/help/en-us/commands/packagemanager.htm)
- **Render por lotes.** Ya existe. El flujo nativo utiliza Blender/Cycles externo, y otras ediciones pueden exportar la escena y los trabajos. No es el mismo renderizador que integra a Rhino. [Renderización en Rhino](https://docs.mcneel.com/rhino/9mac/help/en-us/commands/rendering.htm)
- **Barres.** Las familias principales son reconocibles, pero las alternativas, los atajos y los desplegables no se corresponden uno a uno. No se distribuye ninguna barra o icono de Rhino.

## Cinta superior y barra lateral Principal

La cinta superior conserva las pestañas y las acciones de Traca. **Ventana → Barras estándar** la muestra o la esconde, independientemente de la barra de la izquierda. Las pestañas no cambian los botones de la barra lateral.

La barra Principal, a la izquierda del visor, es la única barra lateral de herramientas de modelado. Tiene las 20 filas del perfil Principal comprobado en Rhino 9 para Mac con los iconos y órdenes propios de Traca. Los botones utilizan los equivalentes disponibles: por ejemplo, la unión trabaja con los sólidos admitidos por el núcleo de Traca y la malla de superficie es una triangulación aproximada. Si no se pueden triangular todas las caras, la conversión se detiene y conserva el modelo original. Los triángulos abren las familias correspondientes con órdenes de Traca. **Polígono** incluye tres cuadrados: por centro y esquina, por centro y punto medio de al lado, y por dos extremos de al lado. En **Empeny/estira**, el plan de construcción automático alterna el mismo modo que el botón «Plan C auto». Con una selección individual toma el plano de una curva plana o el plano tangente de una cara sin costura. Si no hay ninguna selección compatible, mantiene la alineación sobre caras planas debajo del cursor en perspectiva. No adapta automáticamente las aristas seleccionadas como subobjetos, las caras con costura ni las vistas paralelas con el plano casi de canto. En **Mou**, el desplazamiento incremental mueve la selección por el sentido positivo del eje X del plano activo, una unidad del modelo por cada activación, independientemente del paso del teclado. Las operaciones siguen sujetas a los límites del núcleo de Traca.

Los atajos de modelado son **⌘0** para mostrar u ocultar la barra izquierda, **⌘B** para definir un bloque, **⌘J** para unir, **⌘G / ⇧⌘G** para agrupar o desagrupar, **⌘F10 / ⌘F11** para mostrar u ocultar los puntos de control y **⇧⌘E** para encuadrar el modelo. En Windows y Linux se usa Control. También puedes consultar las combinaciones en **Ayuda → Atajos**.
