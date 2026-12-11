# Traca CAD

[English](README.md) · Català

[Documentació](docs/README.md)

Traca CAD és un modelador 3D amb edició de fitxers `.3dm` i un editor de grafs paramètrics. És un projecte independent i no està afiliat a McNeel.

Aquest és el repositori públic del codi font. El codi propi s’ofereix sota [GPL-3.0-only](LICENSE); les biblioteques, fonts i dades de tercers conserven les seves [llicències i avisos](NOTICE.md). La [preversió del DMG](https://github.com/ismigar/TracaCAD/releases/tag/v2.160.3-preview.1) és pública. Està signada localment i no està notaritzada.

## Començar

Cal Node.js 22, Python 3 i un navegador amb WebGL. Des de l'arrel del repositori:

```sh
npm ci
npm test
npm run build
npm start
```

Obre http://127.0.0.1:8765. El servidor només escolta a l'ordinador local i els projectes no s'envien a cap servei.

## Edició d’escriptori multiplataforma (candidata)

La [candidata compartida](docs/distribucio-multiplataforma.md) reutilitza el mateix editor local en Windows, Linux i macOS. El DMG natiu existent es manté per separat durant la validació. Vegeu les [proves de fabricació DXF i STEP](docs/compatibilitat-fabricacio.md) i el [format obert de components paramètrics](docs/components-parametrics-portables.md).

## Compatibilitat

Amb Rhino 8, deseu en format `.3dm` v8. Hem verificat l’anada i tornada d’un Loft amb historial editable entre Traça i Rhino 8 i 9, sense fitxers auxiliars. Això no garanteix el recàlcul de totes les ordres. Algunes operacions natives no estan disponibles al navegador.

Traça no executa complements externs de Rhino o Grasshopper. La importació local conserva el fitxer original i indica quins blocs no pot calcular. Les barres són pròpies de Traça; el repositori no inclou complements comercials ni els fitxers d’exemple originals de Rhino, Grasshopper i Grasshopper Gold.

## Aplicació de macOS i render

El repositori inclou el [codi i les instruccions per compilar l’app nativa de macOS per a Apple Silicon](docs/app-nativa-mac.md). La compilació genera una còpia local. Per descarregar el DMG precompilat, consulta [GitHub Releases](https://github.com/ismigar/TracaCAD/releases/tag/v2.160.3-preview.1). És per a Apple Silicon amb macOS 14 o posterior.

El render de Cycles és opcional: Traça pot exportar l’escena i utilitzar un [Blender instal·lat al teu ordinador](docs/render-blender.md).

Consulta la [guia de distribució i compatibilitat](docs/distribucio.md) i les [proves de la primera versió del codi públic](docs/estat-candidata.md).
