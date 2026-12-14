# Traca CAD · escriptori Electron

Aquest és un contenidor multiplataforma per al mateix editor i el mateix nucli 3DM del navegador. La versió AppKit/WebKit del Mac es manté separada.

Des de l’arrel del repositori, amb Node.js i les dependències del projecte:

```sh
npm ci
npm run build
npm --prefix desktop ci
npm --prefix desktop start
```

**Fitxer** permet obrir, crear i desar un 3DM local, amb dreceres Control o ⌘. Després d’obrir un 3DM pel diàleg o pel sistema operatiu, **Desa** actualitza el fitxer que s’ha obert. **Desa com a…** crea un altre fitxer. Si un altre programa ha canviat el fitxer, Traça demana que en desis una còpia i no intenta sobreescriure'l. Els models que s’importen pel camí de navegador o que s’han d’obrir com a còpia, incloses certes conversions v9 a v8, no s’associen automàticament a l’original.

El procés de la finestra no pot obrir fitxers per ruta ni accedir a Node; només pot sol·licitar obrir, crear o desar el model a través del procés principal. No hi ha ni servidor, ni contingut remot, ni pujada automàtica. Aquesta primera versió limita els 3DM a 128 MiB i necessita una unitat que admeti el desament atòmic. Les funcions exclusives dels ponts AppKit del Mac no migren automàticament: la finestra conserva l’alternativa del navegador on existeix (per exemple, els altres formats es baixen sense passar pel pont 3DM).

## Estadístiques d’ús voluntàries

En les versions empaquetades, obre **Privacitat → Compartir estadístiques d’ús…** (Electron) o **Traca CAD → Compartir estadístiques d’ús…** (macOS natiu). La compartició està desactivada per defecte. Activa-la només si vols contribuir al recompte d’instal·lacions actives.

Quan hi dones permís, l’aplicació crea un identificador aleatori per al perfil local. Envia al tauler del projecte a Cloudflare aquest identificador pseudònim, el sistema operatiu, la versió i l’activitat (alta voluntària, ús diari o canvi de versió). El servidor rep l’adreça IP durant la connexió i la fa servir per limitar peticions. El registre d’ús conserva el resum diari amb una empremta de l’identificador durant 90 dies. El recompte no inclou fitxers, noms, rutes ni contingut dels models.

Torna al mateix menú per desactivar els enviaments i eliminar l’identificador local. Les dades ja rebudes caduquen segons el termini indicat. Una nova activació genera un altre identificador. Els modes de verificació i desenvolupament queden exclosos.

La prova nativa es pot executar amb `swiftc -swift-version 5 mac/Usage.swift tests/native-usage.swift -o "$TMPDIR/traca-usage-test" && "$TMPDIR/traca-usage-test"` a macOS. Les proves dels dos clients fan servir perfils temporals i un transport simulat.

## Empaquetament i prova

A l’aplicació empaquetada cal incloure `dist/` a `process.resourcesPath/traca-web` (com a recursos externs de l’app, no dins del mòdul JavaScript). El protocol intern `tracacad://studio/index.html` només serveix aquests recursos. Per associar fitxers, l’empaquetador ha de registrar `.3dm`; el contenidor accepta l’argument de fitxer i l’obertura de document de macOS.

```sh
npm --prefix desktop test
npm --prefix desktop run verify -- /ruta/a/prova-sintetica.3dm /ruta/a/sortida-nova.3dm
```

L’executable empaquetat accepta els mateixos dos fitxers amb `--verify`. Aquest mode crea un perfil temporal, no mostra cap finestra, obre el model real, afegeix una caixa, el desa a una ruta nova i torna a obrir la sortida. No sobreescriu l’entrada. A Linux sense sessió gràfica, cal una pantalla de prova (per exemple Xvfb) amb l’aïllament d’Electron habilitat.

### Plànols i seccions 3DM v8

L’ajudant d’OpenNURBS de Linux x64, Windows x64 i macOS Apple Silicon rep fitxers com a bytes, no rutes.
«ImportLayout» selecciona pàgines amb detalls d’una plantilla 3DM v8 existent;
no en copia la geometria de l’espai de model no referenciada. «ExportLayout»
desa els plànols seleccionats en un sol 3DM v8 reutilitzable que **sí conté
la geometria del model** i els seus recursos; comprova el contingut abans
de compartir-lo. Els recursos
que requeririen obrir fitxers externs es rebutgen en comptes d’intentar
localitzar-los. «ChangeSpace» permet moure o copiar objectes compatibles pel
detall escollit; un tipus que no admet la projecció es rebutja. La projecció
sobre el paper **no és reversible**: es perd la profunditat. Fes servir
«Copia» per conservar l’original tridimensional.

El desament 3DM v8 també porta a la vista i al pla de tall natius els ajustos
de secció que crea Traça. Això no equival a gestionar el catàleg d’estils amb
nom de Rhino 9, que necessita un ajudant v9 verificat. La versió Electron de
macOS encara no porta aquest ajudant v8. L’app nativa de macOS continua fent
servir el seu pont propi, que aquesta ampliació no modifica.

### Estils de secció amb nom de 3DM v9

Obre un 3DM v9 que tingui estils de secció amb nom i executa `SectionStyles`.
Tria un estil, edita el color visible i el factor de gruix de la vora, aplica el
canvi i desa el 3DM. Si el color és heretat, l’edició del gruix no el canvia
llevat que marquis «Fixa un color de vora». Els objectes i les capes que en fan ús mantenen el mateix
vincle, i no es modifica el patró de trama ni el fons. Es conserva el 3DM v9:
no cal cap fitxer addicional. El flux no crea ni elimina estils, no canvia els
estils assignats i no permet editar tots els camps de Rhino.

L’ajudant v9 està separat del v8. Quan l’editor no pot comprovar que les dades
no editades es conserven, atura el flux abans d’escriure res. Un fitxer v9 no
es podria editar sense la part v9 si conté estils amb nom. Mac i Linux fan
servir les capçaleres públiques OpenNURBS v9 i el runtime MIT publicat de
Rhino3dm 9.2.0-beta.1; Windows compila OpenNURBS v9 a partir del codi font
publicat (sense Rhino ni SDK propietari). Els paquets adjunten els avisos.
El runtime Linux inclou FreeType 2.6.3, amb el text de la llicència FTL del
[tag oficial](https://github.com/freetype/freetype/blob/VER-2-6-3/docs/FTL.TXT),
i els avisos OpenNURBS, zlib i android_uuid.
