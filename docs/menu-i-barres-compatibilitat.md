# Trobar a Traça les ordres que coneixes de Rhino 9

Comparació de l’edició nativa de Traça amb Rhino 9 per a Mac. Els menús i les barres de Traça es generen a partir de les seves pròpies ordres. Una drecera a la mateixa família no implica que tots els modes, formats o complements siguin equivalents.

## Ordres que ja hi eren, ara més fàcils de trobar

| Lloc a Traça | Què hi trobaràs |
| --- | --- |
| **Fitxer** | Imprimeix (⌘P), importa plànols, estils de cota, plans de construcció, vistes i guies des d’un 3DM. També tens la sessió de treball i les opcions de còpia del document. |
| **Superfícies** | Pla, transició (Loft), escombratge amb una o dues guies i revolució, sense cercar-los al catàleg alfabètic. |
| **Sòlids** | Extrudeix una corba, buida, tapa, arrodoneix i combina sòlids. El tipus de geometria admès depèn de l’operació; no tots els casos tenen el mateix resultat que a Rhino. |
| **Dibuix** | Cotes lineals, de radi, diàmetre i angle, i accés als plànols i estils de secció. |
| **Renderitza** | Render i previsualització, render en una finestra, render per lots de vistes desades, llums, materials i marc segur. |
| **Finestra → Panells** | Capes, objectes, propietats i vistes desades. |

La barra Principal té dos botons per fila. Pots obrir les opcions d’un botó
amb el triangle o amb **Opció + fletxa avall**; **Majúscules + Retorn** executa
l’alternativa. La resta d’ordres segueixen als menús i al catàleg.

## Què és limitat o encara no té equivalent

- **Versions i formats.** **Desa com a** permet 3DM v8 i, quan la conversió està verificada, v9. Si el document ja és v9, no s’ofereix aplanar-lo a v8 amb pèrdua. No inclou tots els formats de Rhino ni el navegador de versions de macOS. **Fitxer → Importa** admet DXF de text amb geometria plana i un subconjunt de sòlids tancats STEP; no és un lector de tots els fitxers DXF/STEP. [Desament a Rhino 9](https://docs.mcneel.com/rhino/9mac/help/en-us/commands/save.htm)
- **Geometria avançada.** Les ordres de booleans, buidat i unions d’arestes existeixen. Alguns casos estan limitats a formes planes o convexes, o produeixen una malla. No tots els casos es conserven com a sòlids NURBS editables.
- **Grafs i extensions.** El reproductor de Rhino pot executar una definició amb les seves entrades sense obrir l’editor de Grasshopper. A Traça, el [reproductor de grafs](reproductor-grafs.md) permet ajustar les entrades i calcular un graf compatible sense tocar l’editor. Només incorpora el resultat al model si li ho demanes. No executa scripts ni complements externs. El gestor de Traça és per als connectors propis i no és un gestor de paquets de Rhino ni carrega els seus complements compilats. [Grasshopper a Rhino](https://docs.mcneel.com/rhino/9mac/help/en-us/commands/grasshopper.htm) · [Gestor de paquets de Rhino](https://docs.mcneel.com/rhino/9mac/help/en-us/commands/packagemanager.htm)
- **Render per lots.** Ja existeix. El flux natiu usa Blender/Cycles extern, i altres edicions poden exportar l’escena i els treballs. No és el mateix renderitzador que integra Rhino. [Renderització a Rhino](https://docs.mcneel.com/rhino/9mac/help/en-us/commands/rendering.htm)
- **Barres.** Les famílies principals són recognoscibles, però les alternatives, les dreceres i els desplegables no es corresponen un a un. No s’hi distribueix cap barra o icona de Rhino.

## Cinta superior i barra lateral Principal

La cinta superior conserva les pestanyes i les accions de Traça. **Finestra → Barres estàndard** la mostra o l’amaga, independentment de la barra de l’esquerra. Les pestanyes no canvien els botons de la barra lateral.

La barra Principal, a l’esquerra del visor, és l’única barra lateral d’eines de modelatge. Té les 20 files del perfil Principal comprovat a Rhino 9 per a Mac
amb les icones i ordres pròpies de Traça. Els botons fan
servir els equivalents disponibles: per exemple, la unió treballa amb els sòlids
admesos pel nucli de Traça i la malla de superfície és una triangulació
aproximada. Si no es poden triangular totes les cares, la conversió s’atura i
conserva el model original. Els triangles obren les famílies corresponents amb ordres de Traça.
**Polígon** inclou tres quadrats: per centre i cantonada, per centre i punt mig del costat, i per dos extrems del costat.
A **Empeny/estira**, el pla de construcció automàtic alterna el mateix mode que el botó «Pla C auto». Amb una selecció individual pren el pla d’una corba plana o el pla tangent d’una cara sense costura. Si no hi ha cap selecció compatible, manté l’alineació sobre cares planes sota el cursor en perspectiva. No adapta automàticament les arestes seleccionades com a subobjectes, les cares amb costura ni les vistes paral·leles amb el pla gairebé de cantell.
A **Mou**, el desplaçament incremental mou la selecció pel sentit positiu de l’eix X del pla actiu, una unitat del model per cada activació, independentment del pas del teclat. Les operacions continuen subjectes als límits del nucli de Traça.

Les dreceres de modelatge són **⌘0** per mostrar o amagar la barra de l’esquerra, **⌘B**
per definir un bloc, **⌘J** per unir, **⌘G / ⇧⌘G** per agrupar o
desagrupar, **⌘F10 / ⌘F11** per mostrar o amagar els punts de control i
**⇧⌘E** per enquadrar el model. A Windows i Linux s’utilitza Control.
Les combinacions també són consultables a **Ajuda → Dreceres**.
