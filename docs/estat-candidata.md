# Comprovacions de la candidata GPLv3

2026-12-09. Candidata local de codi i paquets de prova. Cap publicació.

- 29 proves amb una instal·lació neta; auditoria dels catàlegs i del conjunt
  OEIS; llicències de les dependències del paquet identificades.
- Codi propi sota GPL-3.0-only. Dades i codi de tercers amb avisos separats.
- Lector de grafs amb associacions documentades; els blocs no disponibles
  no es calculen, però se’n pot recuperar el document original. Els calendaris
  sense implementació verificable donen un avís sense alterar-ne el codi.
- Edició web verificada en Chrome sense redirigir trànsit a cap servei.
- Loft provat entre Traça i Rhino 8/9 en un sol .3dm. El DMG Apple Silicon
  també reexporta aquest document conservant el registre. No està notaritzat.
- S’ha tornat a enllaçar offline OpenCascade amb la recepta fixada de Replicad,
  els wrappers del mateix commit i l’imatge TauCAD íntegrament identificada.
  El resultat JS, WASM i tipus coincideix byte a byte amb npm 1.2.1. El WASM
  del resultat ha calculat correctament el volum 24 d’una caixa 2 × 3 × 4.
  S’han reemprat les biblioteques estàtiques de la imatge. No és una compilació
  de zero de totes les biblioteques C++ ni una determinació jurídica.

Recomanació: publicar, si s’autoritza, només el codi font de la candidata en
un repositori nou. Mantenir privat l’original i fora de la primera publicació
el DMG de prova i els binaris precompilats. La demo allotjada també distribuiria
el WASM; cal tractar-la com un pas separat.
