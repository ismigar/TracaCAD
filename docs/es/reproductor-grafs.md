# Reproductor de grafos

El reproductor permite calcular una definición local sin sustituir el grafo abierto ni tener que trabajar en el lienzo del editor.

1. Ejecuta **GrasshopperPlayer** en la barra de órdenes o búsqueda **Reproductor de grafos** a **Herramientas de modelado**.
2. Elige un archivo `.tgraph`, `.gh`, `.ghx` o `.ghz`. Se muestran los controles libres reconocidos, con el nombre y valores originales. Por ejemplo, si el grafo tiene un control numérico llamado *Radio*, se podrá modificar sin tocar el archivo.
3. Pulsa **Calcula**. Cada puerto de salida que no alimenta a otro componente muestra el recuento y una muestra corta de los resultados. Si cambias una entrada, tendrás que volver a calcularla antes de añadir geometría.
4. Si el cálculo genera geometría, **Añade la geometría al modelo** crea los objetos en la capa activa como una sola acción que se puede deshacer. El reproductor no modifica el documento hasta que pulsas este botón. No modifica ni guarda el grafo.

Para realizar la primera prueba rápidamente, abre [Reproductor-cercle.tgraph](../../Exemples/Reproductor-cercle.tgraph), cambia el radio de 8 a 13 y calcula.

## ¿Qué admite

Es una implementación propia del flujo de trabajo, inspirada en la [descripción pública de GrasshopperPlayer de McNeel](https://docs.mcneel.com/rhino/9/help/en-us/commands/grasshopper.htm), no una copia del reproductor de Rhino. La compatibilidad depende de los bloques presentes, no sólo de la extensión del archivo:

- Controles numéricos y booleanos, texto, operaciones aritméticas, series y bloques de lista reconocidos.
- Construcción de puntos, líneas, círculos, polilíneas, esferas y mallas compatibles.
- Algunas consultas de facetas, índices y topología.
- Archivos de hasta 4 MiB, 200 bloques y 800 cables, con presupuesto de cálculo local. Se pueden añadir hasta 256 objetos por cálculo.

No utiliza Rhino ni instala complementos. No ejecuta scripts, ni órdenes guardadas, ni clusters, ni expresiones incrustadas. No abre archivos vinculados ni solicita datos por red. Tampoco interpreta las órdenes interactivas propias de Grasshopper como Get Geometry. Si detecta un blog o una configuración que no puede reproducir con garantías o el cálculo da error, no añade resultados parciales: abre el documento al lector de grafos de Traca para revisar su compatibilidad sin perder el archivo original.

Pruebas con documentos sintéticos originales: lectura y cálculo TGraph, GH, GHX y GHZ; en el editor web empaquetado, un radio editado se convierte en un círculo sólo cuando se acepta añadirlo y el grafo ya abierto queda intacto. La prueba no implica compatibilidad con todos los documentos reales de Grasshopper.
