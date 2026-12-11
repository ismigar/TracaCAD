# Joieria paramètrica de Traca CAD

Importa `Joieria-parametrica.tgraph` a l'editor de gràfics. Mou el control de
diàmetre per veure com es recalculen la fila, les grapes i el castó separat.
Pots afegir els tres nodes des de la categoria **Joieria · Traça**.

- **Fila de pedres.** Reparteix pedres rodones amb pas constant al llarg dels
  segments d'una guia, amb els centres separats dels extrems en una guia
  oberta. Pots connectar punts d'una corba dividida; una llista de punts
  amb el primer punt repetit al final es tracta com un recorregut tancat.
- **Grapes per a pedra rodona.** Genera de 3 a 12 grapes per cada centre.
  Ajusta el diàmetre, l'alçada i el gir en graus. No uneix les grapes entre si.
- **Castó rodó amb bisell.** Genera una corona al voltant d'un forat passant
  amb gruix, alçada i bisell exterior ajustables. Posa el bisell a zero per
  tenir una vora recta.

Les dimensions segueixen les unitats del document i les peces són verticals
respecte al món (eix Z). Els nodes generen malles tancades de modelatge, no
validen toleràncies de fabricació ni són components executables de Grasshopper.
En materialitzar-los pots intercanviar la geometria via `.3dm`; el gràfic
paramètric propi es desa com a `.tgraph`.
