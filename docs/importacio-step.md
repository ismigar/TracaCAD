# Importació de STEP amb sòlids editables

La importació llegeix fitxers STEP Part 21 de text locals amb el lector
[STEPControl_Reader d’OpenCASCADE](https://dev.opencascade.org/doc/refman/html/class_s_t_e_p_control___reader.html),
ja distribuït com a part del nucli lliure de Traça. No requereix Rhino ni
un servei de conversió. Torna un 3DM v8 provisional en mil·límetres amb
sòlids B-rep editables. L’operació de lectura no modifica el document obert.

S’admeten sòlids vàlids amb cares planes o NURBS que el nucli pot reconstruir
conservant les corbes de retall natives, totes les cares, la validesa
topològica i els límits geomètrics. Les cares planes conserven les
coordenades UV exactes. No es canvien els extrems dels retalls i no es
generen ni malles ni aproximacions. Un fitxer amb diverses arrels és
atòmic: si una falla, no es torna cap sòlid. La prova comprova la mida i
el volum d’un STEP en polzades escrit independentment per OpenCASCADE i de
dos sòlids exportats per Traça.

Ara no s’importen malles, filferro, superfícies obertes, ni altres superfícies
analítiques corbes que requereixin una reparametrització del retall no
verificada, com cilindres parcials, cilindres amb forats o cons. El format no restaura historials, materials, noms d’assemblatge
ni dependències externes. Els fitxers han de declarar una unitat admesa a
cada context 3D. Límits de la primera versió: 16 MiB, 100.000 entitats STEP,
128 sòlids i 600 cares.

També s’admet un cilindre circular analític complet, dret o inclinat, amb
una única cara lateral, dues tapes planes circulars i una costura recta.
El nucli reconstrueix el cilindre exacte a partir de l’eix, el radi,
l’alçada i la costura, sense passar per punts ajustats ni malles. Es
comproven les arestes compartides, els límits i el volum del B-rep
original. Les sondes independents de [Rhino 8](https://developer.rhino3d.com/api/rhinocommon/type/rhino.geometry.volumemassproperties/)
han mesurat els dos sòlids importats amb una diferència inferior a
6 × 10⁻¹² mm³ respecte de 160π mm³, amb tres cares, tres arestes i
l’orientació cap enfora. La descripció de les cares i els límits del
cilindre prové de la [referència oficial d’OpenCASCADE](https://dev.opencascade.org/doc/refman/html/class_b_rep_prim_a_p_i___make_cylinder.html).

```sh
node --test tests/step-import.test.mjs
```


Per repetir la comprovació independent, exporta les proves sintètiques
amb `TRACA_STEP_IMPORT_OUT=/ruta/proves-noves`, copia-hi
`scripts/verify-rhino8-step-cylinder.py` i executa-la amb `rhinocode script`
des de Rhino 8 ja obert. Només llegeix els arxius de prova sense finestres
i escriu un rebut amb les mesures.
