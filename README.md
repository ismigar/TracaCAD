# Traça CAD

Candidata de distribució de Traça CAD per executar localment al navegador. Inclou el modelador 3D, l'edició de fitxers 3DM i l'editor de grafs paramètrics. És una distribució independent i no està afiliada a McNeel.

## Començar

Cal Node.js 22, Python 3 i un navegador amb WebGL. Des de l'arrel del repositori:

```sh
npm ci
npm test
npm run build
npm start
```

Obre http://127.0.0.1:8765. El servidor només escolta a l'ordinador local i els projectes no s'envien a cap servei.

## Abast

Aquesta edició no inclou l'aplicació nativa de macOS, Cycles, les releases anteriors ni els complements comercials o fitxers d'exemple originals de Rhino, Grasshopper i Grasshopper Gold. Les barres són pròpies de Traça CAD. La importació de fitxers i complements que l'usuari ja té és diferent de la seva distribució amb l'app. Algunes operacions natives no estan disponibles al navegador.

Els avisos i les llicències dels components i conjunts de dades de tercers són a [licenses/](licenses/). La visibilitat pública del repositori no concedeix una llicència general sobre el codi propi.

## Preparació de la distribució

Consulta el [pla de distribució i compatibilitat](docs/distribucio.md). Traça
no executa complements externs de Rhino o Grasshopper. La importació local
conserva l'original i indica quins blocs no pot calcular.

El render de Cycles és opcional: la versió web permet exportar l'escena i
utilitzar un [Blender instal·lat al teu ordinador](docs/render-blender.md).

Per fer un paquet privat de prova per al Mac, després de compilar:
`npm run package:preview -- ./Prova-local`. El paquet s'obre amb
`Obre Traça CAD.command`. Fa servir el port local 8767 perquè el navegador
conservi els imports entre sessions. No substitueix ni instal·la l'app nativa.

Per provar l’app d’escriptori: [candidata nativa Apple Silicon](docs/app-nativa-mac.md).
És una còpia local amb identitat pròpia; no substitueix ni actualitza
l’aplicació instal·lada. Cap dels paquets de prova no és una release pública.

## Candidata de distribució

Aquesta instantània local no conté l’historial Git, instal·ladors ni documents personals. Els catàlegs de procedència pendent s’han separat; els grafs incompatibles es poden conservar i recuperar. Aquesta carpeta no és una publicació ni concedeix una llicència sobre el codi.

Llicència del codi propi: GPLv3. Vegeu [l’avís de llicències](NOTICE.md).
