# Importación de STEP con sólidos editables

La importación lee archivos STEP Parte 21 de texto locales con el lector [STEPControl_Reader de OpenCASCADE](https://dev.opencascade.org/doc/refman/html/class_s_t_e_p_control___reader.html), ya distribuido como parte del núcleo libre de Traca. No requiere Rhino ni un servicio de conversión. Vuelve un 3DM v8 provisional en milímetros con sólidos B-rep editables. La operación de lectura no modifica el documento abierto.

Se admiten sólidos válidos con caras planas o NURBS que el núcleo puede reconstruir conservando las curvas de recorte nativas, todas las caras, la validez topológica y los límites geométricos. Las caras planas conservan las coordenadas UV exactas. No se cambian los extremos de los recortes y no se generan mallas ni aproximaciones. Un archivo con varias raíces es atómico: si una falla, no se vuelve ningún sólido. La prueba comprueba el tamaño y volumen de un STEP en pulgadas escrito independientemente por OpenCASCADE y de dos sólidos exportados por Traca.

Ahora no se importan mallas, alambre, superficies abiertas, ni otras superficies analíticas curvas que requieran una reparametrización del recorte no verificada, como cilindros parciales, cilindros con agujeros o conos. El formato no restaura historiales, materiales, nombres de ensamblaje ni dependencias externas. Los archivos deben declarar una unidad admitida en cada contexto 3D. Límites de la primera versión: 16 MiB, 100.000 entidades STEP, 128 sólidos y 600 caras.

También se admite un cilindro circular analítico completo, derecho o inclinado, con una única cara lateral, dos tapas planas circulares y una costura recta. El núcleo reconstruye el cilindro exacto a partir del eje, radio, altura y costura, sin pasar por puntos ajustados ni mallas. Se comprueban las aristas compartidas, los límites y el volumen del B-rep original. Las sondas independientes de [Rhino 8](https://developer.rhino3d.com/api/rhinocommon/type/rhino.geometry.volumemassproperties/) han medido los dos sólidos importados con una diferencia inferior a 6×10⁻¹² mm³ respecto de 160π mm³, con tres caras, tres aristas y la orientación hacia afuera. La descripción de las caras y límites del cilindro proviene de la [referencia oficial de OpenCASCADE](https://dev.opencascade.org/doc/refman/html/class_b_rep_prim_a_p_i___make_cylinder.html).

```sh
node --test tests/step-import.test.mjs
```


Para repetir la comprobación independiente, exporta las pruebas sintéticas con `TRACA_STEP_IMPORT_OUT=/ruta/proves-noves`, copia `scripts/verify-rhino8-step-cylinder.py` y ejecútala con `rhinocode script` desde Rhino 8 ya abierto. Sólo lee los archivos de prueba sin ventanas y escribe un recibo con las mediciones.
