# Candidata d’escriptori multiplataforma

La candidata d’Electron reutilitza el mateix editor local que Traça web i l’app
AppKit del Mac. **No substitueix ni actualitza l’app de macOS existent.**
Els paquets no necessiten Node, Python ni Rhino a l’ordinador de l’usuari.
Això no implica paritat amb les funcions dels ajudants AppKit ni amb Rhino.
Les candidates Linux i Windows afegeixen [plànols natius 3DM v8](nucli-portable.md).
Per empaquetar localment a Linux, prepara primer el helper com al pas
`Compila i prova el nucli de plànols Linux` del workflow i posa’l a
`dist-native-linux/traca-native`. Necessita el `libcrypto.so.3` del sistema.

| Plataforma inicial | Paquet de prova | Prova automatitzada |
| --- | --- | --- |
| macOS Apple Silicon | DMG | Muntar en només lectura i provar l’executable empaquetat. No certifica una primera obertura per Finder ni la notarització. |
| Windows x64 | Instal·lador NSIS | Instal·lació silenciosa i prova de l’executable amb plànol A4 i detall en un entorn temporal de GitHub; no certifica l’assistent gràfic ni SmartScreen. |
| Linux x64 | AppImage | Extreure la imatge i provar AppRun en Xvfb a Ubuntu 22.04. No certifica FUSE, Ubuntu 24.04 ni totes les distribucions. |

Cada resultat ha d’obrir, editar i desar un Loft sintètic en un sol .3dm v8;
el fitxer resultant ha de conservar el registre natiu. Una prova del lector
o un paquet que només arrenca no acrediten tot el flux. Rhino 8 real i els
altres fluxos de fabricació es validen per separat.

## Construir i provar en un entorn aïllat

Amb Node 22 i les eines de compilació de la plataforma, des de l’arrel:

```sh
npm ci
npm --prefix desktop ci --ignore-scripts
npm --prefix tools/desktop-packaging ci --ignore-scripts
npm run build
node tools/desktop-packaging/build.mjs ./dist-desktop
node tools/desktop-packaging/verify.mjs ./dist-desktop
```

La ruta de sortida ha de ser nova i el codi seguit per Git ha d’estar net. El programa de proves no instal·la l’app
ni canvia el gestor predeterminat de fitxers. A Linux sense pantalla, posa
`xvfb-run -a` davant de l’última ordre.

GitHub Actions conserva temporalment cada candidat superat amb
`SHA256SUMS.txt` i `acceptance.json`. Aquest flux no crea etiquetes, releases
ni actualitzacions automàtiques. El codi i el manifest del repositori
identifiquen les fonts, i la [recepta d’OpenCascade](reconstruir-opencascade.md)
explica com verificar i substituir el nucli. Els avisos de l’editor i les
biblioteques acompanyen cada paquet. Per publicar una release, cal provar-la
en usuaris nous i identificar quines funcions i plataformes es garanteixen.
