# Traça CAD · escriptori Electron

Aquest és un contenidor multiplataforma per al mateix editor i el mateix nucli 3DM del navegador. La versió AppKit/WebKit del Mac es manté separada.

Des de l’arrel del repositori, amb Node.js i les dependències del projecte:

```sh
npm ci
npm run build
npm --prefix desktop ci
npm --prefix desktop start
```

**Fitxer** permet obrir, crear i desar un 3DM local, amb dreceres Control o ⌘. Després d’obrir un 3DM pel diàleg o pel sistema operatiu, **Desa** actualitza el fitxer que s’ha obert. **Desa com a…** crea un altre fitxer. Si un altre programa ha canviat el fitxer, Traça demana que en desis una còpia i no intenta sobreescriure'l. Els models que s’importen pel camí de navegador o que s’han d’obrir com a còpia, incloses certes conversions v9 a v8, no s’associen automàticament a l’original.

El procés de la finestra no pot obrir fitxers per ruta ni accedir a Node; només pot sol·licitar obrir, crear o desar el model a través del procés principal. No hi ha ni servidor, ni contingut remot, ni pujada automàtica. Aquesta primera versió limita els 3DM a 128 MiB i necessita una unitat que admeti el desament atòmic. Les funcions exclusives dels ponts AppKit del Mac no migren automàticament: la finestra conserva l’alternativa del navegador on existeix (per exemple, els altres formats es baixen sense passar pel pont 3DM).

## Empaquetament i prova

A l’aplicació empaquetada cal incloure `dist/` a `process.resourcesPath/traca-web` (com a recursos externs de l’app, no dins del mòdul JavaScript). El protocol intern `tracacad://studio/index.html` només serveix aquests recursos. Per associar fitxers, l’empaquetador ha de registrar `.3dm`; el contenidor accepta l’argument de fitxer i l’obertura de document de macOS.

```sh
npm --prefix desktop test
npm --prefix desktop run verify -- /ruta/a/prova-sintetica.3dm /ruta/a/sortida-nova.3dm
```

L’executable empaquetat accepta els mateixos dos fitxers amb `--verify`. Aquest mode crea un perfil temporal, no mostra cap finestra, obre el model real, afegeix una caixa, el desa a una ruta nova i torna a obrir la sortida. No sobreescriu l’entrada. A Linux sense sessió gràfica, cal una pantalla de prova (per exemple Xvfb) amb l’aïllament d’Electron habilitat.
