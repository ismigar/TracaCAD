# Fabricació: DXF 2D, STEP i intercanvi amb Rhino 8

Al menú **Exporta geometria** de Traça hi ha dues opcions de fabricació. Fes servir una selecció explícita quan vulguis controlar exactament què s’inclou:

- **DXF 2D (mil·límetres)**. Exporta línies, polilínies, arcs i cercles horitzontals exactes. Han de compartir cota; el fitxer conserva les coordenades X/Y i només posa Z a zero. Les capes separen els camins de tall i gravat: pots exportar només les marques o enviar ambdues capes i assignar l’operació a la talladora. Traça no converteix automàticament text, corbes lliures, sòlids ni geometria inclinada. No canviïs l’escala quan importis; comprova una distància coneguda abans de gravar o tallar. Alguns programes llegeixen les unitats de l’arxiu amb un valor per defecte manual: tria mm.
- **STEP de sòlids (mil·límetres)**. Escriu sòlids B-rep tancats: no són malles ni un STL reetiquetat. Si detecta una malla, una superfície oberta, unitats sense definir o una forma que no es pot convertir vàlidament, rebutja l’exportació. Això no exporta historial CAD ni promet que totes les combinacions de cares retallades, closques o geometries especialitzades siguin transferibles.
- **3DM v8**, amb **Desa com a…**. És el format comú per a Traça, Rhino 8 i Rhino 9. El fitxer conserva geometria nativa i historial quan l’operació és interoperable. Consulta la [matriu d’operacions](compatibilitat-operacions.md) i el [procediment de Rhino](compatibilitat-3dm.md). Ni el STEP ni el DXF substitueixen el 3DM per conservar la relació entre operacions.

Aquesta part afegeix **exportació**; no afegeix importació DXF/STEP a Traça ni certifica una talladora concreta. Mantén les versions originals del disseny.

## Proves reproduïbles

```sh
npm ci
TRACA_FABRICATION_OUT=/tmp/traca-proves-fabricacio node --test tests/fabrication-workflows.test.mjs
npm run build
TRACA_CHROME=/ruta/a/chrome node --test tests/fabrication-browser.test.mjs
```

Sense `TRACA_FABRICATION_OUT` les proves no escriuen fitxers al disc. Si l’indiques, utilitza una carpeta de proves, no de dissenys reals. `TRACA_CHROME` és el camí de l’executable de Chrome o Chromium, no un navegador remot. La prova obre una sessió local temporal i tanca el procés en acabar. En Windows es poden assignar aquestes variables amb la sintaxi d’entorn de PowerShell.

| Cas sintètic | Què es verifica |
| --- | --- |
| **Regle de fusta en L** | Contorn de **150 × 110 mm** tancat, gruix no exportat, 182 marques separades de tall. Pas d’**1 mm** des de l’angle interior **(25,25)**. També es genera un fitxer només de gravat. Un lector independent ezdxf 1.4.3 ha obert tots dos sense errors ni reparacions. Es comproven cercles/arcs, conversió de polzades i el rebuig d’una selecció inclinada o no compatible. |
| **Alça de prova de 15 mm** | Sòlid amb una osca, **40 × 30 × 15 mm**, amb **16.500 mm³** de volum. El lector STEP comprova una única peça sòlida vàlida, les cotes i el volum a partir de les cares del B-rep, no de triangles. La conversió d’una polzada es verifica com a **25,4 mm**. |
| **Loft amb historial**, un únic fitxer | Un 3DM v8 amb tres perfils oberts, una superfície i el seu registre natiu, sense fitxers auxiliars. Es mou un perfil, es recalcula la superfície, es reobre la sortida i es comproven els identificadors. Per validar a Rhino 8 real cal obrir i editar el 3DM, no només executar les proves de l’SDK. |

La prova de Chromium utilitza el mateix diàleg d’exportació que l’usuari, completa descàrregues DXF i STEP i reexporta l’historial 3DM en un sol fitxer. Verificada a macOS; Windows i Linux s’han de validar al seu entorn. L’estructura i les unitats DXF segueixen la [referència oficial d’Autodesk](https://help.autodesk.com/cloudhelp/2026/ENU/AutoCAD-DXF/files/GUID-A85E8E67-27CD-4C59-BE61-4DC9FADBE74A.htm).

**Contrast independent a Rhino 8.37.26307.15002.** El seu lector STEP ha reobert l’alça com una sola peça B-rep vàlida, amb caixa **(0,0,0) → (40,30,15) mm** i volum exacte **16.500 mm³**. També ha obert el 3DM v8 de prova amb quatre objectes i un registre natiu, sense fitxers auxiliars. El lector DXF sense finestra de Rhino no ha retornat cap importació en aquesta prova; el DXF sí que s’ha verificat amb el lector independent ezdxf, i no es declara verificat en Rhino ni en una talladora.
