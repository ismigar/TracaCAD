# Prova nativa d'OpenNURBS en Linux x64

El helper TracaGeometry v8 s'ha compilat com a executable ELF a Linux
x86-64. La prova crida les ordres reals layout-read, layout-write i
layout-signatures: crea un plànol A4 amb un títol en català, reobre el 3DM
v8 i comprova que el punt de control original continua al seu lloc.
No usa Rhino instal·lat, cap compte ni cap disseny personal. No és una
prova de totes les ordres ni un paquet per distribuir.

## Repetir-la

En un Linux x64 amb GNU GCC/G++ (provat amb GCC 14), Python 3, OpenSSL 3
amb capçaleres (libssl-dev en Debian/Ubuntu), curl, GNU tar, unzip i sha256sum:

    tools/native-portability/build-linux-x64.sh /camí/a/una/carpeta-nova

La carpeta no s'ha d'haver creat abans. El constructor comprova els
arxius oficials amb SHA-256 i també el fitxer Linux que n'extreu.
Es poden passar els fitxers prèviament descarregats amb l'entorn
TRACA_OPENNURBS_8_ARCHIVE i TRACA_RHINO3DM_8_NUPKG; l'empremta és
obligatòria igualment. El resultat de prova és geometry-proof.json.
No toca ni la instal·lació de l'usuari ni els fitxers de macOS.

- [Capçaleres OpenNURBS fixades][headers] i
  [Rhino3dm 8.6.0 oficial de NuGet][nuget], les mateixes fonts base que
  el constructor macOS de Traça; el .so correspon a l'entrada
  runtimes/linux-x64/native. Es conserva la llicència OpenNURBS.
  No s'incorpora el binari al repositori.
- CommonCrypto només s'usa per calcular SHA-256 en signatures de
  plànol. Aquest build ho resol amb la biblioteca OpenSSL del sistema.
- Les declaracions manuals de símbols C++ en quatre fitxers tenen un
  guió baix de més en ELF, propi de Mach-O. La prova ajusta còpies
  temporals. Això permet enllaçar en Linux x64; no certifica que totes les
  operacions amb convencions binàries manuals tinguin el mateix comportament.

## Què queda per fer

La interfície Swift/AppKit i la comunicació amb WKWebView són de macOS i
no intervenen. La candidata Electron de Linux x64 integra només
`layout-read`, `layout-signatures` i `layout-write` per al 3DM v8. El
pont no accepta arguments de terminal ni rutes; tracta l’entrada i la
sortida com a bytes i les limita, amb un temps màxim. Si no es poden
llegir els plànols d’un document, Traça bloqueja el desament per no
perdre’ls. El suport no inclou estils avançats, canvi d’espai,
importació de plantilles, seccions, ni el nucli v9.
L'abast de la prova és el helper v8 en un Linux de desenvolupament:
no certifica compatibilitat de glibc amb distribucions antigues,
paritat SubD/STEP/IGES, helper v9 ni paquets d'instal·lació.

El paquet NuGet ja ofereix DLL Windows x64, però Windows no usa l'ABI
Itanium de Linux. Abans d'enllaçar, cal substituir les declaracions
asm particulars per adaptadors C++ compilats amb les capçaleres
del SDK (o exports C oficials), verificar la runtime i els exports en
MSVC, posar stdin/stdout en mode binari i portar la lectura POSIX de
textures de layout_import.cpp amb validació equivalent. Cal provar
el mateix plànol i després operacions de geometria en un Windows real.
El binari Windows no s'ha compilat ni provat.

[headers]: https://github.com/mcneel/opennurbs/tree/fe7be5f4dd51f0d1ff2e8a3cc6b02d3a3058f866
[nuget]: https://www.nuget.org/packages/Rhino3dm/8.6.0

## Extensió Windows x64 (3DM v8)

El paquet Windows compila OpenNURBS amb MSVC des de la mateixa font pública
fixada per SHA-256, enllaçada estàticament. L’ajudant només exposa
`layout-read`, `layout-signatures` i `layout-write`; no carrega Rhino, ni
importa la DLL del seu SDK, ni demana una xarxa en obrir fitxers. La signatura
de cada registre empra CNG del sistema. El paquet inclou els avisos
d’OpenNURBS i del zlib que OpenNURBS porta incorporat.

En PowerShell a Windows x64, amb Visual Studio C++/MSVC, CMake i Python:

```powershell
./tools/native-portability/build-windows-x64.ps1 -Output dist-native-windows/traca-native
```

La ruta de sortida no ha d’existir. La recepta del CI només incorpora
l’executable i els dos avisos al paquet, no els fitxers de prova, les
fonts de compilació ni l’arxiu descarregat. Una lectura fallida o un
plànol no interpretable impedeixen desar el model sobre l’original.
No s’ofereixen importació de plantilles, canvi d’espai o plànols natius v9.
