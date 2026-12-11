# Render con Blender instalado por separado

Traca no incluye Blender. Instala [Blender 4.5 LTS o posterior](https://www.blender.org/download/) y no es necesario añadir ningún complemento.

1. Abre el modelo y prepara la vista y los materiales en Traca CAD.
2. En **Render**, elige **Guardar la escena para Blender…**. Se descarga un archivo `.traca-render.json` con la geometría visible, la cámara, los materiales y la iluminación. Basta con compartirlo si realmente quieres compartir el modelo.
3. Desde la carpeta de Traca, crea el PNG con:

   ```sh
   node scripts/render-blender.mjs ~/Downloads/disseny.traca-render.json ~/Downloads/disseny.png
   ```

En la app de macOS, `Vista → Renderitza amb Cycles…` renderiza con Blender externo y permite guardar el PNG. El test nativo comprueba perspectiva y vista superior ortográfica, sin copiar Blender en la app.

El lanzador busca Blender en las ubicaciones estándar y en el PATH. Si está en otra parte, añade `--blender "/ruta/a/l’executable/de/Blender"`. No se abre ningún servidor ni se envían los datos a ningún servicio. Las imágenes renderizadas son archivos normales; el lanzador nunca sobrescribe un PNG existente. Para una serie de vistas o fotogramas indica una carpeta de salida que ya exista en lugar de un nombre PNG.

**Textures.** Las imágenes incorporadas en el 3DM viajan con la escena. Si el modelo referencia imágenes externas, ponlas en una misma carpeta, con los nombres originales y sin duplicados, y añade `--textures "/ruta/a/la/carpeta"`. Si falta una imagen, la renderización se detiene con su nombre. Los canales de textura de malla que dependen del núcleo nativo y las texturas en modelos vinculados no se transfieren por esta vía: la descarga te avisa en lugar de desaparecerlos. En el segundo caso, puedes incorporar el modelo en vez de vincularlo. Esta vía genera PNG externos, no previsualización Cycles en directo dentro del navegador.

Ejecuta sólo escenas que hayas exportado tú o de origen fiable. El script de renderización de Traca se distribuye con el proyecto; Blender y sus licencias se obtienen por separado en la web oficial.
