# Arrencada i signatures dels instal·ladors

Aquesta comprovació no publica cap release. Usa els fitxers exactes de la
[preestrena 3](https://github.com/ismigar/TracaCAD/releases/tag/v2.160.3-preview.3)
i en verifica l’empremta abans d’executar-los.

## Linux

La prova FUSE obre l’AppImage amb un llançador local `.desktop` mitjançant
`gio launch` en una sessió gràfica Xvfb. Exigeix veure el muntatge FUSE
real, editar i reobrir un sol 3DM v8, comprovar un plànol A4 i conservar
el registre natiu del Loft. No utilitza l’extracció com a alternativa ni
canvia les proteccions del sistema. És una prova del llançador i de
l’execució, no de la interfície concreta d’un gestor de fitxers.

Ubuntu 22.04 i 24.04 utilitzen respectivament els paquets de compatibilitat
`libfuse2` i `libfuse2t64`, tal com explica la
[documentació d’AppImage](https://docs.appimage.org/user-guide/troubleshooting/fuse.html).
La comprovació també requereix `/dev/fuse` accessible i, per al nucli de
plànols, el `libcrypto.so.3` del sistema. Si la distribució no ofereix FUSE,
extreure és un flux diferent; no es compta com a prova d’arrencada amb FUSE.
Altres famílies de Linux necessiten proves pròpies.

## macOS

La preestrena 3 està signada **ad hoc** i passa la verificació d’integritat
de `codesign`, però no hi ha equip Developer ID ni tiquet de notarització
adherit. El resultat de `spctl --assess` al Mac net és **rejected**.
No cal ni s’ha de desactivar Gatekeeper.

Per a una edició notaritzada de fora de l’App Store:
1. El titular ha d’obtenir una
   [identitat Developer ID Application d’Apple](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/).
   No es publiquen claus o certificats privats al repositori.
2. Generar el paquet en un entorn aïllat, amb el runtime reforçat i els
   permisos mínims necessaris. Signar el codi intern i comprovar la cadena.
3. [Notaritzar i adjuntar el tiquet](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution).
   Verificar el DMG i l’app, el tiquet i Gatekeeper en un Mac net amb
   el fitxer descarregat. Només els bytes comprovats es distribueixen.

## Windows

Amb `Get-AuthenticodeSignature`, tant l’EXE de la preestrena 3 com
l’executable que instal·la donen **NotSigned**. No s’ha modificat ni
simulat SmartScreen. Una signatura Authenticode de confiança acredita qui
publica i protegeix la integritat; no garanteix que desaparegui l’avís de
cop. [Microsoft: reputació SmartScreen](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation).

La confiança pública d’[Azure Artifact Signing](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart)
no admet particulars radicats a la UE (sí organitzacions elegibles).
[SignPath Foundation](https://signpath.org/terms) és una via possible
per a projectes lliures i és qui figuraria com a signant. L’admissió
requereix que el projecte i els components compleixin les seves
condicions; no es dona per feta. L’alternativa és un certificat de
signatura de codi d’una autoritat compatible amb la identitat del titular.

En una candidata signada es verificarien l’instal·lador i l’executable
instal·lat, la cadena i el segell de temps, la instal·lació i actualització
en Windows net, i els avisos observats. La signatura de Mac o Windows és
una qüestió de distribució, no un canvi de llicència del codi.

## Comprovació estricta d’una futura candidata

Els verificadors no signen ni publiquen res i no necessiten credencials.
Al Mac net, amb el DMG final ja notaritzat i amb els tiquets adjunts a
l’app i al DMG, cal passar-ne el SHA-256 i el Team ID del titular:

```sh
tools/desktop-packaging/verify-mac-distribution.sh Fitxer.dmg SHA256 TEAM_ID
```

En un Windows net, primer s’instal·la el paquet final que es vol provar.
El verificador comprova tots dos executables sense executar-los:

```powershell
./tools/desktop-packaging/verify-windows-distribution.ps1 -Installer Fitxer.exe -InstallerSha256 SHA256 -InstalledExe RutaAlPrograma.exe -PublisherCertSha256 SHA256_DEL_CERTIFICAT
```

El certificat és el del signant, no el del segell de temps. La seva empremta,
el Team ID i els hashes dels paquets s’han d’obtenir independentment
dels fitxers que es comproven. Superar els verificadors no substitueix
la prova d’una instal·lació i actualització normals ni l’observació de
Gatekeeper i SmartScreen.
