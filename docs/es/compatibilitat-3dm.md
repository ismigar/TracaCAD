# Continuar un diseño entre Traca CAD y Rhino 8

Utiliza **un solo archivo `.3dm` v8**. Al abrirlo, Traca comprueba el historial nativo y muestra el resultado:

- **Recalculable en Traca**: se pueden leer la versión y los datos de entrada del registro, y el documento puede volver a ejecutar la operación.
- **Para continuar en Rhino**: Traca conserva el registro original sin ejecutarlo. Si el archivo que se va a guardar ya no contiene ese registro intacto, Traca bloquea el guardado e indica que hay que continuar con el original en Rhino. Esto no garantiza que Rhino disponga de un complemento de terceros.
- **Sin historial nativo de Rhino**: se conserva la geometría. El archivo puede contener historial propio de Traca. Rhino no recalcula esas operaciones.

Un archivo puede mezclar registros de los dos primeros grupos. Cuando el lector no puede verificar la tabla de historial, no afirma que el archivo carezca de historial. Este proceso tampoco convierte la cronología original de Autodesk Fusion ni los grafos de Grasshopper en historial nativo de Rhino.

Consulta la [matriz de pruebas 3DM](compatibilitat-operacions.md) para ver los resultados por operación.

## Prueba reproducible con Rhino 8

En el directorio raíz, después de ejecutar `npm ci`:

```sh
npm test
node scripts/make-rhino8-loft-proof.mjs ./prova-rhino8-nova
```

El segundo paso crea dos archivos sintéticos v8 sin complementos, archivos auxiliares ni datos personales. También muestra los identificadores del perfil central y de la superficie. **Traca - Loft inicial.3dm** contiene tres curvas abiertas y el Loft nativo. **Traca - Loft editat.3dm** contiene los mismos objetos y el mismo registro tras subir el perfil central 3 mm en Traca.

1. Abre el archivo *editado* en **Rhino 8**. Comprueba que la superficie tiene historial y que encaja con el perfil central editado.
2. Con la actualización del historial de Rhino activada, selecciona el perfil central y sube **los cuatro puntos de control** 2 mm. Comprueba que la superficie cambia y sigue encajando con el perfil. Guarda una copia en formato v8 y conserva el archivo de prueba original.
3. Abre la copia en **Traca** y comprueba que marca el Loft como recalculable. Mueve el perfil central, guarda y vuelve a abrir el archivo en Rhino 8. Verifica de nuevo la relación entre la superficie y el perfil.
4. Si la prueba falla, anota el comando, la versión de Rhino, la dirección de la transferencia y si la geometría aún se abre. La lectura del archivo con el SDK por sí sola resulta insuficiente para confirmar la compatibilidad nativa.

La prueba automatizada comprueba el cálculo, la reapertura y los identificadores del registro y de los objetos en Traca con el lector v8. También verifica que se conserva al guardar un registro nativo con una revisión desconocida y que se bloquea el guardado si el archivo ha perdido ese registro.

## Resultados con las aplicaciones nativas (9 de diciembre de 2026)

- **Rhino 8.37.26307.15002**: Rhino reconoció el historial nativo del Loft generado por Traca. Al subir el perfil central 2 mm, la distancia del punto de prueba a la superficie pasó de 1,702 mm a 0. El archivo se guardó en formato v8. Traca reabrió el 3DM resultante, reconoció y conservó el mismo registro con los mismos objetos y volvió a calcular el Loft al editar el perfil. La prueba cubre Loft. Las demás órdenes y el árbol de Fusion quedan fuera de su alcance.
- **Rhino 9.2.26342.13002**: El mismo Loft de Traca, abierto como 3DM v8, se recalculó al subir el perfil central 2 mm. La distancia del punto de prueba a la superficie volvió a pasar de 1,702 mm a 0. Se guardaron dos archivos, v8 y v9. Traca reabrió ambos, conservó el registro de historial original, recalculó la superficie al volver a editar el perfil y reabrió cada archivo guardado en su formato correspondiente.
- **Formato común recomendado**: utiliza v8 para intercambiar el mismo archivo entre Traca, Rhino 8 y Rhino 9. Para este Loft, el formato v9 se probó entre Rhino 9 y Traca. La prueba con Rhino 8 se hizo en v8.
