# Continuar un disseny entre Traca CAD i Rhino 8

Empra **un sol fitxer `.3dm` v8**. Traça mostra el resultat de revisar l’historial natiu en obrir-lo:

- **Recalculable a Traça**: la versió i les dades d’entrada d’aquell registre es poden llegir i el document les pot tornar a executar.
- **Per continuar a Rhino**: Traça conserva el registre original sense executar-lo. Si la sortida que es vol desar ja no conté aquell registre intacte, Traça bloqueja el desat i indica que cal continuar amb l’original a Rhino. Això no garanteix que un complement de tercers estigui disponible a Rhino.
- **Sense historial natiu de Rhino**: es conserva la geometria. El fitxer encara pot contenir historial propi de Traça; Rhino no recalcula aquestes operacions.

Un fitxer pot barrejar registres del primer i segon grup. Quan el lector no pot verificar la taula d’historial, no afirma que no hi hagi historial. Això tampoc converteix la cronologia original d’Autodesk Fusion ni els gràfics de Grasshopper en historial natiu de Rhino.

Per consultar els resultats per operació, vegeu la [matriu de proves 3DM](compatibilitat-operacions.md).

## Prova repetible amb Rhino 8

Al directori arrel, després de `npm ci`:

```sh
npm test
node scripts/make-rhino8-loft-proof.mjs ./prova-rhino8-nova
```

El segon pas crea dos fitxers sintètics v8 sense complements, fitxers auxiliars ni dades personals. Mostra també els identificadors del perfil central i de la superfície. **Traça - Loft inicial.3dm** conté tres corbes obertes i el Loft natiu. **Traça - Loft editat.3dm** conté els mateixos objectes i el mateix registre després de pujar el perfil central 3 mm a Traça.

1. Obre el fitxer *editat* a **Rhino 8**, comprova que la superfície té historial i que encaixa amb el perfil central editat.
2. Amb l’actualització d’historial de Rhino activada, selecciona el perfil central i puja **els quatre punts de control** 2 mm. Comprova que la superfície canvia i continua encaixant amb aquell perfil. Desa una còpia en format v8, sense substituir el fitxer de prova original.
3. Obre la còpia a **Traça** i comprova que marca el Loft com a recalculable. Mou el perfil central, desa i torna a obrir a Rhino 8. Verifica una altra vegada la relació entre la superfície i el perfil.
4. Si falla, apunta l’ordre, la versió de Rhino, la direcció del pas i si la geometria encara s’obre. No consideris aprovada la compatibilitat nativa només perquè l’SDK pot llegir el fitxer.

La prova automatitzada comprova el càlcul, la reobertura i els identificadors de registre i objectes a Traça amb el lector v8. També verifica que un registre natiu amb una revisió desconeguda es preserva en desar, i que un arxiu que l’hagi perdut no passa el control de desat.

## Resultat amb les apps natives (9 de desembre de 2026)

- **Rhino 8.37.26307.15002**: el Loft generat per Traça reconeixia l’historial
  natiu. En pujar el perfil central 2 mm, la distància del punt de prova a
  la superfície va passar d’1,702 mm a 0. Es va desar en format v8. Traça
  va reobrir el 3DM resultant, va reconèixer i conservar el mateix registre amb
  els mateixos objectes i va tornar a recalcular el Loft en editar el perfil.
  És una prova del Loft, no de totes les ordres ni de l’arbre de Fusion.
- **Rhino 9.2.26342.13002**: el mateix Loft de Traça, obert com a 3DM v8,
  va recalcular-se en pujar el perfil central 2 mm. La distància del punt
  de prova a la superfície va tornar a passar d’1,702 mm a 0. Es van desar
  dos fitxers, v8 i v9. Traça va reobrir tots dos, va conservar el registre
  d’historial original, va recalcular la superfície quan es va tornar a
  editar el perfil i va reobrir el nou desat en el format respectiu.
- **Format comú recomanat**: v8 per passar el mateix fitxer entre Traça,
  Rhino 8 i Rhino 9. El format v9 s’ha provat entre Rhino 9 i Traça per
  aquest Loft, no amb Rhino 8.
