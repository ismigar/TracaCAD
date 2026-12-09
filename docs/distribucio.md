# Distribució de Traça CAD

El codi font validat és públic a [ismigar/TracaCAD](https://github.com/ismigar/TracaCAD), amb un historial nou. Les versions anteriors, els models personals i els instal·ladors antics no formen part d'aquest repositori. El DMG d’Apple Silicon es publica com a [preversió](https://github.com/ismigar/TracaCAD/releases/tag/v2.160.3-preview.1), no com a versió estable.

Per contribuir, cloneu la branca pública `main` en una carpeta nova. No hi pugeu branques, etiquetes ni historial de l'antic repositori, encara que la còpia antiga apunti al mateix URL.

## Procedència i compatibilitat

| Funció | Com es conserva | Prova o condició pendent |
| --- | --- | --- |
| Geometria 3DM i historial natiu | openNURBS/rhino3dm; es distingeix historial recalculable, preservat i geometria sola | Loft verificat en tots dos sentits amb Rhino 8 i 9; no generalitzar a totes les ordres |
| Retall i caixes SubD | Dades sintètiques generades amb l'SDK obert; generadors a `scripts/` | Proves de creació, transformació i reobertura |
| Ratllats estàndard i imports PAT | Patrons de sistema d'openNURBS, amb avís; els `.pat` particulars són imports | Prova d'anada i tornada PAT |
| Figures d'escala | Siluetes paramètriques originals de Traça, sense les figures de GH2 | No són còpies dels originals. Etiquetes comunes són aproximacions de posat |
| Grasshopper, Gold, Elefront i Human | Imports locals dels fitxers de l'usuari; no s'empaqueten executables ni recursos dels autors | Blocs sense implementació identificats; no s'executen complements propietaris dins Traça |
| Joieria | Distribució, grapes i castó amb bisell propis | Exemple editable; malles, no equivalència automàtica amb tots els grafs Gold |
| Render d'alta qualitat | L'usuari instal·la Blender; Traça exporta l'escena localment | PNG verificat amb Blender 4.5 en el flux web; falta prova del mateix flux a l’app nativa |
| Tall, sòlids i superfícies | OpenCascade i Manifold, mantenint avisos i instruccions de substitució | Codi d’enllaç, WASM i tipus reproduïts byte a byte amb la recepta fixada; no s’han recompilat de zero tots els objectes C++ |
| Catàlegs de compatibilitat nativa | Identificadors, ports i taules mantenen l'obertura de grafs | Els catàlegs de procedència pendent es van excloure; les associacions disponibles es basen en interfícies documentades |
| Conjunts de dades i fonts | Avisos separats al directori `licenses/` | OEIS regenerat de les fonts oficials; les llicències de tercers consten als avisos |

Vegeu la [matriu de Rhino](compatibilitat-operacions.md) i el detall de [l’importador de Grasshopper i Gold](compatibilitat-gh2-publica.md).

## Control abans de distribuir

1. Fer una còpia nova sense l'historial anterior; revisar fitxers grans, metadades,
   exemples, configuració i secrets. No incorporar els fitxers originals de
   Rhino, Grasshopper i Gold ni models personals.
2. Fer `npm ci`, `npm test` i `npm run build` sense reutilitzar dependències
   locals; provar la demo només amb els fitxers destinats a l'usuari.
   Per al nucli OpenCascade, executar també `npm run verify:occ`. La identitat
   del binari de prova i els límits de la verificació són a
   [l’avís d’OpenCascade](../licenses/OpenCascade.txt). La font i la recepta
   pinades són a [Reconstruir OpenCascade](reconstruir-opencascade.md).
3. Provar a Rhino 8 i Traça amb un sol `.3dm` en ambdós sentits. Inspeccionar que
   no es perdin els vincles d'historial que Traça declara que conserva.
4. Provar els imports en un perfil nou i reobrint el navegador. Si un bloc no
   es pot executar, l'original i els cables han de seguir recuperables.
5. Separar l'aprovació de codi font, demo i instal·lador. L'instal·lador natiu no
   es pot donar per verificat amb una prova web. Cal revisar els fitxers que
   inclou, les biblioteques i els avisos, i provar-lo a cada plataforma publicada.
   Vegeu [la candidata nativa Apple Silicon](app-nativa-mac.md) per a les proves locals.
6. Incloure GPL-3.0-only per al codi propi i els avisos específics de tercers.

## Comprovació automatitzada de procedència

`npm run audit:release` refà el mapa del paquet real de l'app i retorna error
si encara hi ha les taules pendents enumerades a
[Procedència dels catàlegs](procedencia-catalegs.md). Amb `-- --report-only`
es pot generar el mateix informe sense convertir la revisió pendent en
un error del procés. El control és informatiu per a la còpia privada i
obligatori abans de distribuir; no verifica per si sol tots els drets ni
aprova una publicació.

## Prova del DMG en un entorn net

La [prova en dues màquines virtuals noves de GitHub](https://github.com/ismigar/TracaCAD/actions/runs/48340310955) va descarregar el DMG públic sense iniciar sessió, en va comprovar l’empremta i va copiar l’app fora de la imatge muntada. En macOS 15.8.2 i 26.7.2 Apple Silicon, sense Rhino ni Blender, l’app va obrir i tornar a desar el Loft de prova, preservant els quatre objectes i el registre d’historial.

La comprovació de Gatekeeper va rebutjar la preversió no notaritzada en ambdós casos. L’obertura automatitzada no valida la primera obertura des del Finder ni la compatibilitat de totes les ordres.

## Preparar i verificar un paquet local

Des d’una còpia neta del repositori públic, per verificar i compilar la versió web:

```sh
npm ci
npm test
npm run audit:release
npm run build
npm run verify:occ
```

Per preparar una prova web en una carpeta nova: `npm run package:preview -- ./Prova-local`.
El manifest `PROCEDENCIA-CANDIDATA.json` identifica fitxers i empremtes
del codi font; no certifica ni aprova la publicació d’un instal·lador. La llicència
GPLv3 s'aplica al codi propi; el text complet i l'avís d'abast també viatgen
amb les distribucions compilades. Els conjunts de dades i les biblioteques
de tercers conserven els avisos específics.
