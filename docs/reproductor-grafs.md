# Reproductor de grafs

El reproductor permet calcular una definició local sense substituir el graf obert ni haver de treballar al llenç de l’editor.

1. Executa **GrasshopperPlayer** a la barra d’ordres o cerca **Reproductor de grafs** a **Eines de modelatge**.
2. Tria un fitxer `.tgraph`, `.gh`, `.ghx` o `.ghz`. Es mostren els controls lliures reconeguts, amb el nom i els valors originals. Per exemple, si el graf té un control numèric anomenat *Radi*, es podrà modificar sense tocar el fitxer.
3. Prem **Calcula**. Cada port de sortida que no alimenta un altre component mostra el recompte i una mostra curta dels resultats. Si canvies una entrada, hauràs de tornar a calcular abans d’afegir geometria.
4. Si el càlcul genera geometria, **Afegeix la geometria al model** crea els objectes a la capa activa com una sola acció que es pot desfer. El reproductor no modifica el document fins que prems aquest botó. No modifica ni desa el graf.

Per fer la primera prova ràpidament, obre [Reproductor-cercle.tgraph](../Exemples/Reproductor-cercle.tgraph), canvia el radi de 8 a 13 i calcula.

## Què admet

És una implementació pròpia del flux de treball, inspirada en la [descripció pública de GrasshopperPlayer de McNeel](https://docs.mcneel.com/rhino/9/help/en-us/commands/grasshopper.htm), no una còpia del reproductor de Rhino. La compatibilitat depèn dels blocs presents, no només de l’extensió del fitxer:

- Controls numèrics i booleans, text, operacions aritmètiques, sèries i blocs de llista reconeguts.
- Construcció de punts, línies, cercles, polilínies, esferes i malles compatibles.
- Algunes consultes de facetes, índexs i topologia.
- Fitxers de fins a 4 MiB, 200 blocs i 800 cables, amb pressupost de càlcul local. Es poden afegir fins a 256 objectes per càlcul.

No utilitza Rhino ni instal·la complements. No executa scripts, ni ordres desades, ni clústers, ni expressions incrustades. No obre fitxers vinculats ni demana dades per xarxa. Tampoc interpreta les ordres interactives pròpies de Grasshopper com *Get Geometry*. Si detecta un bloc o una configuració que no pot reproduir amb garanties o el càlcul dóna error, no afegeix resultats parcials: obre el document al lector de grafs de Traça per revisar-ne la compatibilitat sense perdre el fitxer original.

Proves amb documents sintètics originals: lectura i càlcul TGraph, GH, GHX i GHZ; a l’editor web empaquetat, un radi editat es converteix en un cercle només quan s’accepta afegir-lo i el graf ja obert queda intacte. La prova no implica compatibilitat amb tots els documents reals de Grasshopper.
