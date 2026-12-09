# Inventari de distribució: 2.160.3-preview.3

**Abast:** els tres instal·ladors [publicats](https://github.com/ismigar/TracaCAD/releases/tag/v2.160.3-preview.3), construïts amb [5484462](https://github.com/ismigar/TracaCAD/commit/5484462599389b4d929fcf93564111e95770efeb) a [CI 48385770475](https://github.com/ismigar/TracaCAD/actions/runs/48385770475). No és un dictamen jurídic ni un aval per promoure la preversió a estable. Els resultats no cobreixen l’app AppKit independent, paquets de versions antigues o actius aportats per l’usuari.

## Resultat fitxer a fitxer

[inventari-preview.3.json](inventari-preview.3.json) conserva les mides, SHA-256 i els enllaços simbòlics observats: 330 entrades al DMG, 121 a l’app extreta de Windows més 9 a l’embolcall NSIS, i 135 a SquashFS. L’AppImage també porta un executable fora de SquashFS: els primers **188.392 bytes**, SHA-256 `24da8e0e149b7211cbfb00a545189a1101cb18d1f27d4cfc1895837d2c30bc30`. Es va comparar byte per byte amb `runtime-x64` de la distribució oficial `appimage-12.0.1`.

| Capa | Evidència exacta i què falta |
| --- | --- |
| Codi propi | GPL-3.0-only. Cada instal·lador inclou GPL i l’avís de l’autor; la pàgina de release enllaça l’arxiu de la font del commit, que inclou les receptes d’empaquetament. L’`app.asar` dels tres paquets té els cinc fitxers de Traça (quatre scripts i `package.json`), sense dependències npm addicionals; l’inventari calcula també les empremtes de cada fitxer intern. No s’aplica la GPL a tot el directori `Licenses`. |
| Editor web | Els 12 fitxers i 33 avisos són idèntics byte a byte als tres instal·ladors. `DependencyInventory.txt` identifica les 17 dependències npm lliurades, inclosos motors separats; `package-lock.json` fixa versions i integritat. OpenCASCADE, Manifold, Rhino3dm, Three i parsers disposen d’avisos propis. GitHub i el registre d’origen no substitueixen una còpia dels materials corresponents quan aquesta s’exigeix. |
| Dades i gràfics | L’únic fitxer de dades separat de l’editor és `oeis-data.js`; l’avís i la recepta amb checksums el mantenen sota [CC BY-SA 4.0 i els termes OEIS](https://oeis.org/wiki/The_OEIS_End-User_License_Agreement). Els avisos també separen atribucions de Open Color, cmocean, patrons openNURBS, figures GD&T i crèdits dels conjunts viaris accessibles des de l’editor. No hi ha manuals, fonts tipogràfiques independents, fitxers CAD, binaris de Rhino/Grasshopper/Gold ni sprites de Rhino com a fitxers separats en aquest payload. Els dos CSS amb nom `rhino-mac` no són un sprite: no hi ha el fitxer d’imatge i els selectors de panell tenen l’art desactivat. Per al contingut incrustat s’ha d’aplicar també la prova de fonts/actius del repositori; cercar noms no prova l’origen dels gràfics. |
| Electron 45.6.2 | Tots inclouen `LICENSE.electron.txt` i `LICENSES.chromium.html`. Això cobreix l’avís MIT d’[Electron](https://github.com/electron/electron/blob/v45.6.2/LICENSE) i documenta nombrosos components de Chromium, Node i dependències (FFmpeg, ICU i SwiftShader, entre d’altres). S’han separat els fitxers de Chromium/Electron dels de l’app. Cal conservar l’enllaç a [la versió exacta](https://github.com/electron/electron/releases/tag/v45.6.2), els avisos i associar les dependències de binaris amb la seva font corresponent quan pertoqui. |
| Forma, icones i marques | El DMG inclou fons TIFF, una icona `electron.icns` i un enllaç `Applications`; l’AppImage inclou sis icones PNG. El fons coincideix byte a byte amb `templates/background.tiff` de `dmg-builder@26.18.1`; els sis PNG coincideixen amb les plantilles `electron-linux` d’`app-builder-lib@26.18.1`, i `electron.icns` amb el ZIP d’Electron 45.6.2. L’NSIS reanomena el bitmap oficial `nsis3-metro.bmp` sense modificar-lo. La procedència no concedeix drets de marca addicionals: per una marca pròpia convé substituir les icones genèriques per originals. No s’han inventariat gràfics personals d’Ismael. El format 3DM i les mencions descriptives de compatibilitat no impliquen que Traça sigui Rhino o de McNeel. |
| macOS: ajuda de plànols de la candidata conjunta | No era present al DMG de la .3. El nou `TracaGeometry` és codi propi compilat amb els headers openNURBS fixats. `librhino3dm_native.dylib` parteix del binari [Rhino3dm 8.6.0 de NuGet](https://www.nuget.org/packages/Rhino3dm/8.6.0) per a arm64 (SHA-256 abans de signar: `f263890aff2bdbf92360ce980dc783d0322fa02af1836a72250698aa9b166101`). Exporta funcions de zlib enllaçades i no carrega un fitxer libz separat. El DMG porta el text d’openNURBS i els avisos exactes de Rhino3dm MIT i zlib; la prova comprova el contingut d’aquests dos últims dins del DMG. |
| Linux: ajuda de plànols | `TracaGeometry` és el nostre codi. `librhino3dm_native.so` és byte a byte el de [NuGet 8.6.0](https://www.nuget.org/packages/Rhino3dm/8.6.0), SHA-256 `a3883a9558ac7a2b22bba73634df7d05b40dc7dfabcfe08dd9952205f3022661`. El mateix NuGet fixa [font 8124dba](https://github.com/mcneel/rhino3dm/tree/8124dbaec6022814404d978f10953db541b0669f) i MIT; el build adjunta el text openNURBS dels headers fixats [fe7be5f](https://github.com/mcneel/opennurbs/tree/fe7be5f4dd51f0d1ff2e8a3cc6b02d3a3058f866). Afegeix l’avís MIT de la versió nativa exacta als nous candidats, no el substitueix per l’avís de les versions WASM. La [recepta CMake de Linux](https://github.com/mcneel/rhino3dm/blob/8124dbaec6022814404d978f10953db541b0669f/src/librhino3dm_native/CMakeLists.txt) afegeix zlib 1.2.3 i el codi BSD android_uuid d’aquest mateix submòdul; els nous candidats adjunten els seus avisos i copyrights. |
| Linux: OpenSSL del sistema | El camp ELF `DT_NEEDED` de `TracaGeometry` conté `libcrypto.so.3`; el de `librhino3dm_native.so`, no. Cap instal·lador no porta un fitxer `libcrypto.so.3`. És una dependència del sistema: [OpenSSL 3](https://openssl-library.org/source/license/) usa Apache-2.0; la versió concreta i l’actualització depenen de la distribució. Això és diferent de l’avís OpenSSL inclòs per [Node](https://github.com/nodejs/node/blob/main/LICENSE) a Chromium. |
| Linux: runtime AppImage | [Toolset appimage-12.0.1](https://github.com/electron-userland/electron-builder-binaries/releases/tag/appimage-12.0.1), arxiu SHA-256 `d12ff7eb8f1d1ec4652ca5237a7fbdca33acc0c758045636feca62dc6ecb8ec4`. El binari conté la versió `effcebc`, coherent amb [AppImageKit effcebc1d](https://github.com/AppImage/AppImageKit/tree/effcebc1d81c5e174a48b870cb420f490fb5fb4d), i `squashfuse 0.1.100`. La [recepta exacta](https://github.com/AppImage/AppImageKit/blob/effcebc1d81c5e174a48b870cb420f490fb5fb4d/src/build-runtime.cmake) i el seu [submòdul](https://github.com/AppImage/libappimage/blob/13f401a4a384ec59ec9a144e2a7006adf751571f/cmake/dependencies.cmake) identifiquen la font MIT de libappimage, squashfuse 1f98030 amb pedaços, XZ 5.2.3 (liblzma en domini públic) i codi MD5 en domini públic. Els nous candidats hi afegeixen els textos i els enllaços fixats. El runtime usa FUSE 2 i libz del sistema; es coneix la recepta i les fonts de referència, però no s’ha reproduït el binari del constructor a partir de zero. L’`AppRun` és un script del constructor, separat de l’executable inicial. |
| Linux: sis biblioteques addicionals | `usr/lib` conté `libXss.so.1`, `libXtst.so.6`, `libappindicator.so.1`, `libgconf-2.so.4`, `libindicator.so.7` i `libnotify.so.4`. Provenen de `lib/x64` del toolset; no són biblioteques merament instal·lades pel sistema. No hi ha correspondència exacta amb paquet, fonts i avisos. Actualitzar al toolset estàtic 1.0.3 no les resol: copia igualment sis famílies de biblioteques, canviant les dues d’indicadors a GTK3. No modificar l’arxiu publicat. La candidata de prova posterior les retira totes mitjançant una llista positiva, conservant els mateixos bytes del runtime FUSE 2; vegeu el resultat de la prova més avall. |
| Windows: ajuda de plànols | `TracaGeometry.exe` inclou openNURBS estàtic; el helper es refà amb [build-windows-x64.ps1](../tools/native-portability/build-windows-x64.ps1), a partir de [fe7be5f](https://github.com/mcneel/opennurbs/tree/fe7be5f4dd51f0d1ff2e8a3cc6b02d3a3058f866). Els textos d’openNURBS i de zlib són presents. |
| Windows: NSIS i complements | [NSIS 3.0.4.1](https://github.com/electron-userland/electron-builder-binaries/releases/tag/nsis-3.0.4.1) i [nsis-resources 3.4.1](https://github.com/electron-userland/electron-builder-binaries/releases/tag/nsis-resources-3.4.1). `System.dll`, `nsExec.dll` i `nsDialogs.dll` coincideixen amb el primer arxiu; `StdUtils.dll`, `UAC.dll` i `nsis7z.dll` amb el segon, tots comparats amb els binaris extrets. L’embolcall porta també el bitmap i un desinstal·lador generat. S’incorpora el `COPYING` del toolset als nous candidats; i els avisos dels tres DLL. Aquests coincideixen byte a byte amb les còpies x86-unicode incloses al [toolset 2.0.4](https://github.com/electron-userland/electron-builder-binaries/releases/tag/nsis%402.0.4), que sí en conserva els avisos; s’hi inclouen les [fonts i hashes fixats](https://github.com/electron-userland/electron-builder-binaries/blob/86fee8e23303809781a28d44d784dd9c24ddce25/packages/nsis/assets/nsis-windows.sh) de StdUtils 1.14 (LGPL 2.1 ja aplicable al DLL separat, amb aclariment de l’autor), UAC (zlib) i nsis7z (SDK en domini públic i avís propi). L’`elevate.exe` de la .3 coincideix amb el del toolset NSIS 3.0.4.1 i marca Copyright 2007; no coincideix amb la versió moderna de Kai Liu, amb avís BSD. No s’ha establert la font/llicència de l’helper antic de la .3; el nou paquet per usuari l’omet i s’ha tornat a provar. Adjunta els avisos també a la descàrrega si han d’acompanyar l’instal·lador abans de l’extracció. |
| Windows: codecs i gràfics | El payload Electron inclou, entre d’altres, `ffmpeg.dll`, `dxcompiler.dll` i `d3dcompiler_47.dll`. Els dos compiladors són byte a byte els del ZIP oficial Electron 45.6.2 Windows x64, verificat amb el seu SHA-256 `0aa6bf239dec143cff672ff7e86ff8c1d4ff27b6539f604758d0607403905290`. El `dxcompiler.dll` identifica `1.9.2609.0 — Google Dawn Custom Build`: el [DEPS d’Electron](https://github.com/electron/electron/blob/v45.6.2/DEPS) fixa Chromium 156.0.8078.129, que fixa [Dawn 7b7e6ba](https://dawn.googlesource.com/dawn/+/7b7e6ba30861edf1d646ec74f681661a74c659d1/DEPS) i aquest [DXC f869e9f](https://chromium.googlesource.com/external/github.com/microsoft/DirectXShaderCompiler/+/f869e9f3ec345874890bd724d6ecb518a8a522cb). Els candidats nous adjunten el text NCSA de la revisió exacta; el text Dawn ja hi és dins de l’inventari Chromium. És diferent del `d3dcompiler_47.dll`, que s’identifica com a Direct3D HLSL Compiler for Redistribution 10.0.28000.2270 de Microsoft. El [projecte ANGLE](https://chromium.googlesource.com/angle/angle.git/+/39939686b3731eaaf6c0b639ab64db0277c72475/BUILD.gn) mostra que aquesta peça es pren del directori Redist del SDK; això no prova els termes exactes de l’artefacte. La recepta nova l’omet i es comprova el fitxer de sistema carregat. El MIT d’Electron no és una llicència per al DLL que sí portava la .3. |

Els avisos addicionals d’aquest canvi acompanyen **les candidates noves**, no retroactivament la .3. Per a la estable, verifica l’accés a totes les fonts corresponents de la compilació final, adjunta els avisos necessaris a la descàrrega i revisa la nova llista de fitxers i signatures en els sistemes objectiu. Les incerteses identificades a la .3 no s’han resolt retroactivament. Signar i notaritzar és un altre requisit, separat dels drets de distribució.

## Candidata Linux sense les sis biblioteques antigues

La nova construcció Linux (no el binari publicat) prepara el mateix toolset
AppImage amb `linux-appimage-toolset.mjs`: verifica el SHA-256 de l’arxiu oficial,
copia només el runtime x64 i les dues eines d’empaquetament fixes, i manté
`lib/x64` buit. No n’hereta binaris ni llicències addicionals. Cal `curl` i
`7z` o `7zz` al constructor, no a l’ordinador que executa Traça; sense internet es
pot indicar el mateix arxiu amb `TRACA_APPIMAGE_TOOLS_ARCHIVE` i es verifica
igualment. Els binaris del sistema que el launcher utilitzi són independents.

La [prova inicial controlada](https://github.com/ismigar/TracaCAD/actions/runs/48400050495)
va crear un candidat SHA-256 `4ab2505fb6dee396a973db697280f80d7bc3998cdc4d34cf396a1cc55925c54f`
amb runtime byte-idèntic, sense les sis biblioteques. Tant Ubuntu 22.04 com
24.04 van llançar **aquest AppImage** normalment amb muntatge FUSE, editar una
peça, crear un plànol i desar amb l’historial natiu Loft intacte. La prova
no acredita totes les distribucions, les safates d’icones o assumptes de
signatura, ni canvia la preview.3 ja publicada.

## Candidata Windows amb D3DCompiler de sistema

La recepta nova conserva `dxcompiler.dll` (Dawn/DXC lliure) i exclou
`d3dcompiler_47.dll` (el redistribuïble de Microsoft) i `elevate.exe` (eina
d’elevació que no necessita la instal·lació per usuari). Una versió nova
d’Electron obliga a verificar i autoritzar el nou hash abans de substituir
el binari; no s’elimina de manera silenciosa qualsevol DLL que aparegui.

La [prova a Windows Server 2025 x64 10.0.26100](https://github.com/ismigar/TracaCAD/actions/runs/48401552644)
va instal·lar en un entorn net. ANGLE va executar WebGL2 amb D3D11
(Microsoft Basic Render Driver) i el procés va carregar exclusivament
`C:\Windows\System32\D3DCompiler_47.dll` versió 10.0.26100.33828.
Va obrir, editar i desar un 3DM v8 amb plànol, detall i historial Loft intacte.
La verificació ha quedat incorporada al flux de candidats en runners de
GitHub. No prova SmartScreen, GPU física, totes les versions de Windows 11,
la instal·lació gràfica ni una instal·lació per a tots els usuaris.

## Repetir la comprovació

Descarrega els tres instal·ladors oficials i comprova les sumes de la release. En una carpeta temporal i amb còpies de confiança, usa 7-Zip modern (`7zz`, la comprovació s’ha fet amb 25.01) i hdiutil. **No executis cap dels instal·ladors per inventariar-lo.**

```sh
work=$(mktemp -d)
mkdir "$work/mac"
hdiutil attach -readonly -nobrowse -mountpoint "$work/mac" "$DMG"
7zz x "-o$work/win-nsis" "$EXE"
7zz x "-o$work/win" "$work/win-nsis/\$PLUGINSDIR/app-64.7z"
7zz l "$APPIMAGE"  # Offset = 188392
7zz x "-o$work/linux" "$APPIMAGE"
python3 tools/desktop-packaging/inventory.py \
  --dmg "$DMG" --nsis "$EXE" --appimage "$APPIMAGE" \
  --mac "$work/mac" --win "$work/win" --win-outer "$work/win-nsis" \
  --linux "$work/linux" --appimage-offset 188392 > "$work/inventory.json"
diff -u docs/inventari-preview.3.json "$work/inventory.json"
```

Aquest recompte és una instantània de la .3, no una llista de fitxers permesa per a totes les versions. Un canvi legítim necessita un inventari nou, revisió de les diferències i una nova comprovació dels avisos. Les proves addicionals de qualsevol binari han de passar als sistemes objectiu.

## Substitució d’OpenCASCADE en els tres paquets

1. [La compilació C++ des de zero](https://github.com/ismigar/TracaCAD/actions/runs/48341175988) i l’enllaç posterior van reproduir els tres fitxers (JS, WASM i tipus), byte per byte, i van calcular el volum 24. L’artefacte públic només conserva logs i sumes, no aquests binaris; es poden tornar a generar amb [la recepta fixada](reconstruir-opencascade.md).
2. El test següent passa per **còpies dels recursos dels tres paquets reals**, i no per `npm start`: compara el carregador i WASM de la font reconstruïda (o d’un exemplar amb els mateixos bytes), hi afegeix una secció WASM sense efectes amb un hash nou, carrega la substitució amb el mateix camí de càrrega de l’editor, i calcula el volum 24 en cada cas. Els originals són de només lectura; Node emula l’API de càrrega de scripts del navegador, no reexecuta Electron ni reinstal·la l’app.
3. Per distribuir una substitució real, empaqueta els recursos nous, torna a signar si escau, genera sumes noves, i prova un sòlid al candidat final en cada plataforma. No s’ha reconstruït ni signat un instal·lador nou a partir de la .3 amb un WASM diferent.

```sh
node tools/desktop-packaging/verify-packaged-occ.mjs "$REBUILT_OCCT" \
  "$work/mac/traca-cad-desktop.app/Contents/Resources/traca-web" \
  "$work/win/resources/traca-web" "$work/linux/resources/traca-web"
hdiutil detach "$work/mac"
```
