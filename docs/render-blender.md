# Render amb Blender instal·lat per separat

Traça no inclou Blender. Instal·la [Blender 4.5 LTS o posterior](https://www.blender.org/download/) i no cal afegir-hi cap complement.

1. Obre el model i prepara la vista i els materials a Traca CAD.
2. A **Render**, tria **Desa l’escena per a Blender…**. Es descarrega un fitxer `.traca-render.json` amb la geometria visible, la càmera, els materials i la il·luminació. Només cal compartir-lo si realment vols compartir el model.
3. Des de la carpeta de Traça, crea el PNG amb:

   ```sh
   node scripts/render-blender.mjs ~/Downloads/disseny.traca-render.json ~/Downloads/disseny.png
   ```

A l’app de macOS, `Vista → Renderitza amb Cycles…` renderitza amb el Blender extern i permet desar el PNG. El test natiu comprova perspectiva i vista superior ortogràfica, sense copiar Blender a l’app.

El llançador busca Blender a les ubicacions estàndard i en el PATH. Si és en un altre lloc, afegeix `--blender "/ruta/a/l’executable/de/Blender"`. No s’obre cap servidor ni s’envien les dades a cap servei. Les imatges renderitzades són fitxers normals; el llançador no sobreescriu mai un PNG existent. Per a una sèrie de vistes o fotogrames, indica una carpeta de sortida que ja existeixi en lloc d’un nom PNG.

**Textures.** Les imatges incorporades al 3DM viatgen amb l’escena. Si el model referencia imatges externes, posa-les en una mateixa carpeta, amb els noms originals i sense duplicats, i afegeix `--textures "/ruta/a/la/carpeta"`. Si falta una imatge, la renderització s’atura amb el seu nom. Els canals de textura de malla que depenen del nucli natiu i les textures en models vinculats no es transfereixen per aquesta via: la descàrrega t’avisa en lloc de fer-los desaparèixer. En el segon cas, pots incorporar el model en lloc de vincular-lo. Aquesta via genera PNG externs, no previsualització Cycles en directe dins del navegador.

Executa només escenes que hagis exportat tu o d’origen fiable. L’script de renderització de Traça es distribueix amb el projecte; Blender i les seves llicències s’obtenen per separat al web oficial.
