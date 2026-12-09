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

Ara no s’importen malles, filferro, superfícies obertes, ni cares analítiques
corbes que requereixin una reparametrització del retall no verificada
(per exemple, un cilindre que el fitxer declara directament com a superfície
cilíndrica). El format no restaura historials, materials, noms d’assemblatge
ni dependències externes. Els fitxers han de declarar una unitat admesa a
cada context 3D. Límits de la primera versió: 16 MiB, 100.000 entitats STEP,
128 sòlids i 600 cares.

```sh
node --test tests/step-import.test.mjs
```
