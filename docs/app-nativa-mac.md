# Traça CAD, candidata nativa per a macOS

**Prova privada per a Apple Silicon amb macOS 14 o posterior.** No és un DMG de distribució, ni està notaritzada. Té una identitat, preferències, biblioteca de patrons i directori de recuperació separats de la Traça CAD instal·lada. No canvia cap aplicació existent ni el gestor predeterminat dels fitxers.

## Què aporta l’app nativa

- Finestres nadiues, menús propis en català, finestres flotants, diàlegs de fitxer i integració amb l’entorn d’edició de Traça.
- El mateix editor 3D i de grafs de la prova web, executat localment amb WebKit.
- Ajudants OpenNURBS per a plànols, SubD, blocs vinculats, operacions de geometria, eines de dibuix, estils de secció i sessions de treball; més contorns de lletra amb CoreText. Cal validar individualment els fluxos especialitzats abans de prometre paritat.
- Render Cycles amb **Blender proporcionat per l’usuari** a `/Applications/Blender.app` o `~/Applications/Blender.app`. No es distribueix Blender ni s’activa l’execució de scripts de les escenes.

Queden fora el menú original i els fitxers d’exemple, les barres, els patrons i complements inclosos amb Rhino/Grasshopper/Gold. Els patrons PAT que l’usuari pot fer servir es poden afegir al directori `~/Library/Application Support/Traça CAD Candidate/Patrons`. Les taules de compatibilitat de procedència pendent impedeixen tractar aquesta còpia com una distribució pública certificada. La comprovació de la interoperabilitat amb el **programa Rhino** és diferent de la prova automàtica de l’SDK.

## Construcció i verificació

Amb Node 22, les dependències del projecte i Xcode Command Line Tools:

```sh
npm ci
node scripts/build-native-mac.mjs "$PWD/Traça-CAD-Prova.app"
```

La ruta ha de ser nova. El constructor no escriu a `/Applications` ni sobre una aplicació existent. Es compilen els ajudants de Traça amb les capçaleres originals d’[OpenNURBS 8](https://github.com/mcneel/opennurbs/tree/fe7be5f4dd51f0d1ff2e8a3cc6b02d3a3058f866) i [OpenNURBS 9](https://github.com/mcneel/opennurbs/tree/39742772f4576e2c78063b2c725b10e8fd925500), i els binaris publicats de [Rhino3dm 8.6.0](https://www.nuget.org/packages/Rhino3dm/8.6.0) i [Rhino3dm 9.2.0-beta.1](https://www.nuget.org/packages/Rhino3dm/9.2.0-beta.1). Es comproven les sumes SHA-256; no s’inclouen arxius de capçaleres copiats de Rhino. La compilació genera una signatura local ad hoc, sense pretendre substituir una signatura de distribució.

El constructor admet els arxius font oficials ja descarregats via `TRACA_OPENNURBS_8_ARCHIVE` i `TRACA_OPENNURBS_9_ARCHIVE`, o les biblioteques publicades via `TRACA_RHINO3DM_8_NATIVE` i `TRACA_RHINO3DM_9_NATIVE`. A tots els casos es valida la mateixa suma.

La prova següent obre un 3DM sintètic pel flux natiu de fitxer, consulta el nucli de plànols i el contorn de lletra i escriu una còpia .3dm v8. No posa cap finestra al davant, ni obre documents reals:

```sh
node scripts/make-rhino8-loft-proof.mjs "$PWD/prova-rhino8-nova"
"$PWD/Traça-CAD-Prova.app/Contents/MacOS/TracaCAD" --verify-native \
  "$PWD/prova-rhino8-nova/Traça - Loft editat.3dm" "$PWD/prova-rhino8-nova/Sortida nativa.3dm"
codesign --verify --deep --strict "$PWD/Traça-CAD-Prova.app"
```
