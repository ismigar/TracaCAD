# Importación DXF de geometría editable

**Archivo → Importa** añade geometría al modelo abierto; no cambia el nombre del modelo ni el origen guardado. La operación puede deshacerse con una sola orden. Admite DXF de texto ASCII o UTF-8 con líneas, puntos, círculos, arcos y polilíneas planas, modernas o antiguas. Los segmentos circulares de las polilíneas se reconstruyen a partir de la curvatura (*bulge*), no como una serie de rectas.

La importación convierte las unidades de longitud del archivo a las del modelo. Si el DXF es sin unidades, pregunta cuáles representan las coordenadas. Conserva los nombres de las capas bajo el prefijo **DXF ·** y utiliza un nombre nuevo si ya existe una igual. No importa colores, estilos de línea ni metadatos de maquetación.

Los archivos binarios, bloques insertados, texto, cotas, tramas, polilíneas con ancho, mallas y espacio papel quedan fuera de este lector. Si el documento tiene una entidad no admitida o una geometría inválida, no añade un resultado parcial. El límite de archivo es 20 MB.

Referencias de Autodesk: [polilínea ligera](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-748FC305-F3F2-4F74-825A-61F04D757A50.htm), [vértice](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-0741E831-599E-4CBF-91E1-8ADBCFD6556D.htm), [ejes de la entidad](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-E19E5B42-0CC7-4EBA-B29F-5E1D595149EE.htm) y [unidades del archivo](https://help.autodesk.com/cloudhelp/2026/ENU/AutoCAD-DXF/files/GUID-A85E8E67-27CD-4C59-BE61-4DC9FADBE74A.htm).
