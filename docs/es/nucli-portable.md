# Prueba nativa de OpenNURBS en Linux x64

El helper TracaGeometry v8 se ha compilado como ejecutable ELF en Linux x86-64. La prueba llama las órdenes reales layout-read, layout-write y layout-firmas: crea un plano A4 con un título en catalán, reabre el 3DM v8 y comprueba que el punto de control original continúa en su sitio. No usa Rhino instalado, ninguna cuenta ni diseño personal. No es una prueba de todas las órdenes ni un paquete a distribuir.

## Repetirla

En un Linux x64 con GNU GCC/G++ (probado con GCC 14), Python 3, OpenSSL 3 con cabeceras (libssl-dev en Debian/Ubuntu), curl, GNU tar, unzip y sha256sum:

    tools/native-portability/build-linux-x64.sh /camí/a/una/carpeta-nova

La carpeta no debe haberse creado antes. El constructor comprueba los archivos oficiales con SHA-256 y también el archivo Linux que extrae. Se pueden pasar los archivos previamente descargados con el entorno TRACA_OPENNURBS_8_ARCHIVE y TRACA_RHINO3DM_8_NUPKG; la huella es obligatoria igualmente. El resultado de la prueba es geometry-proof.json. No toca ni la instalación del usuario ni los archivos de macOS.

- [Cabeceras OpenNURBS fijadas][headers] y [Rhino3dm 8.6.0 oficial de NuGet][nuget], las mismas fuentes base que el constructor macOS de Traca; el .so corresponde a la entrada runtimes/linux-x64/native. Se conserva la licencia OpenNURBS. No se incorpora el binario en el repositorio.
- CommonCrypto sólo se usa para calcular SHA-256 en firmas de plano. Este build lo resuelve con la biblioteca OpenSSL del sistema.
- Las declaraciones manuales de símbolos C++ en cuatro archivos tienen un guión bajo de más en ELF, propio de Mach-O. La prueba ajusta copias temporales. Esto permite enlazar en Linux x64; no certifica que todas las operaciones con convenciones binarias manuales tengan el mismo comportamiento.

## Qué queda por hacer

La interfaz Swift/AppKit y la comunicación con WKWebView son de macOS y no intervienen. La candidata Electron de Linux x64 integra sólo `layout-read`, `layout-signatures` y `layout-write` para el 3DM v8. El puente no acepta argumentos de terminal ni rutas; trata la entrada y la salida como bytes y las limita, con un tiempo máximo. Si no se pueden leer los planos de un documento, Traca bloquea el guardado para no perderlos. El soporte no incluye estilos avanzados, cambio de espacio, importación de plantillas, secciones, ni el núcleo v9. El alcance de la prueba es helper v8 en un Linux de desarrollo: no certifica compatibilidad de glibc con distribuciones antiguas, paridad SubD/STEP/IGES, helper v9 ni paquetes de instalación.

El paquete NuGet ya ofrece DLL Windows x64, pero Windows no usa el ABI Itanium de Linux. Antes de enlazar, es necesario sustituir las declaraciones asm particulares por adaptadores C++ compilados con las cabeceras del SDK (o exports C oficiales), verificar la runtime y los exportes en MSVC, poner stdin/stdout en modo binario y llevar la lectura POSIX de texturas de layout_import.cpp con validación equivalente. Es necesario probar el mismo plano y luego operaciones de geometría en un Windows real. El binario Windows no se ha compilado ni probado.

[headers]: https://github.com/mcneel/opennurbs/tree/fe7be5f4dd51f0d1ff2e8a3cc6b02d3a3058f866
[nuget]: https://www.nuget.org/packages/Rhino3dm/8.6.0

## Extensión Windows x64 (3DM v8)

El paquete Windows compila OpenNURBS con MSVC desde la misma fuente pública fijada por SHA-256, enlazada estáticamente. El ayudante sólo expone `layout-read`, `layout-signatures` y `layout-write`; no carga Rhino, ni importa la DLL de su SDK, ni pide una red al abrir archivos. La firma de cada registro utiliza CNG del sistema. El paquete incluye los avisos de OpenNURBS y del zlib que OpenNURBS lleva incorporado.

En PowerShell en Windows x64, con Visual Studio C++/MSVC, CMake y Python:

```powershell
./tools/native-portability/build-windows-x64.ps1 -Output dist-native-windows/traca-native
```

La ruta de salida no debe existir. La receta del CI sólo incorpora el ejecutable y los dos avisos en el paquete, no los archivos de prueba, las fuentes de compilación ni el archivo descargado. Una lectura fallida o un plano no interpretable impiden guardar el modelo sobre el original. No se ofrecen importación de plantillas, cambio de espacio o planos nativos v9.
