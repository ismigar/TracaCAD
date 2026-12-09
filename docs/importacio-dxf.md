# Importació DXF de geometria editable

**Fitxer → Importa** afegeix geometria al model obert; no canvia el nom del model ni l’origen desat. L’operació es pot desfer amb una sola ordre. Admet DXF de text ASCII o UTF-8 amb línies, punts, cercles, arcs i polilínies planes, modernes o antigues. Els segments circulars de les polilínies es reconstrueixen a partir de la curvatura (*bulge*), no com una sèrie de rectes.

La importació converteix les unitats de longitud del fitxer a les del model. Si el DXF és sense unitats, demana quines representen les coordenades. Conserva els noms de les capes sota el prefix **DXF ·** i fa servir un nom nou si ja n’hi ha una d’igual. No importa colors, estils de línia ni metadades de maquetació.

Els fitxers binaris, blocs inserits, text, cotes, trames, polilínies amb amplada, malles i espai paper queden fora d’aquest lector. Si el document té una entitat no admesa o una geometria invàlida, no afegeix un resultat parcial. El límit de fitxer és 20 MiB.

Referències d’Autodesk: [polilínia lleugera](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-748FC305-F3F2-4F74-825A-61F04D757A50.htm), [vèrtex](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-0741E831-599E-4CBF-91E1-8ADBCFD6556D.htm), [eixos de l’entitat](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-E19E5B42-0CC7-4EBA-B29F-5E1D595149EE.htm) i [unitats del fitxer](https://help.autodesk.com/cloudhelp/2026/ENU/AutoCAD-DXF/files/GUID-A85E8E67-27CD-4C59-BE61-4DC9FADBE74A.htm).
