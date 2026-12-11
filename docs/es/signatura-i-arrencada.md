# Arranque y firmas de los instaladores

Esta comprobación no publica ningún release. Usa los archivos exactos del [preestreno 3](https://github.com/ismigar/TracaCAD/releases/tag/v2.160.3-preview.3) y verifica la huella antes de ejecutarlos.

## Linux

La prueba FUSE abre AppImage con un lanzador local `.desktop` mediante `gio launch` en una sesión gráfica Xvfb. Exige ver el montaje FUSE real, editar y reabrir un solo 3DM v8, comprobar un plano A4 y conservar el registro nativo del Loft. No utiliza la extracción como alternativa ni cambia las protecciones del sistema. Es una prueba del lanzador y de la ejecución, no de la interfaz concreta de un administrador de archivos.

Ubuntu 22.04 y 24.04 utilizan respectivamente los paquetes de compatibilidad `libfuse2` y `libfuse2t64`, tal y como explica la [documentación de AppImage](https://docs.appimage.org/user-guide/troubleshooting/fuse.html). La comprobación también requiere `/dev/fuse` accesible y, para el núcleo de planos, el `libcrypto.so.3` del sistema. Si la distribución no ofrece FUSE, extraer es un flujo distinto; no se cuenta como prueba de arranque con FUSE. Otras familias de Linux necesitan pruebas propias.

## macOS

El preestreno 3 está firmado **ad hoc** y pasa la verificación de integridad de `codesign`, pero no hay equipo Developer ID ni ticket de notarización adherido. El resultado de `spctl --assess` en Mac limpio es **rejected**. No es necesario ni desactivar Gatekeeper.

Para una edición notarizada de fuera de la App Store:
1. El titular debe obtener una [identidad Developer ID Application de Apple](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/). No se publican claves o certificados privados en el repositorio.
2. Generar el paquete en un entorno aislado, con el runtime reforzado y los permisos mínimos necesarios. Firmar el código interno y comprobar la cadena.
3. [Notarizar y adjuntar el ticket](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution). Verificar el DMG y la app, el ticket y Gatekeeper en un Mac limpio con el archivo descargado. Sólo se distribuyen los bytes comprobados.

## Windows

Con `Get-AuthenticodeSignature`, tanto el EXE del preestreno 3 como el ejecutable que instala dan **NotSigned**. No se ha modificado ni simulado SmartScreen. Una firma Authenticode de confianza acredita a quien publica y protege la integridad; no garantiza que desaparezca el aviso de repente. [Microsoft: reputación SmartScreen](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation).

La confianza pública de [Azure Artifact Signing](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart) no admite particulares radicados en la UE (sí organizaciones elegibles). [SignPath Foundation](https://signpath.org/terms) es una vía posible para proyectos libres y es quien figuraría como firmante. La admisión requiere que el proyecto y los componentes cumplan sus condiciones; no se da por hecha. La alternativa es un certificado de firma de código de una autoridad compatible con la identidad del titular.

En una candidata firmada se verificarían el instalador y el ejecutable instalado, la cadena y el sello de tiempo, la instalación y actualización en Windows limpio, y los avisos observados. La firma de Mac o Windows es una cuestión de distribución, no un cambio de licencia del código.

## Comprobación estricta de una futura candidata

Los verificadores no firman ni publican nada y no necesitan credenciales. En el Mac net, con el DMG final ya notarizado y con los tickets adjuntos a la app y al DMG, es necesario pasar el SHA-256 y el Team ID del titular:

```sh
tools/desktop-packaging/verify-mac-distribution.sh Fitxer.dmg SHA256 TEAM_ID
```

En un Windows limpio, primero se instala el paquete final que se quiere probar. El verificador comprueba ambos ejecutables sin ejecutarlos:

```powershell
./tools/desktop-packaging/verify-windows-distribution.ps1 -Installer Fitxer.exe -InstallerSha256 SHA256 -InstalledExe RutaAlPrograma.exe -PublisherCertSha256 SHA256_DEL_CERTIFICAT
```

El certificado es el del firmante, no el del sello de tiempo. Su huella, el Team ID y los hashes de los paquetes deben obtenerse independientemente de los archivos que se comprueben. Superar a los verificadores no sustituye la prueba de una instalación y actualización normales ni la observación de Gatekeeper y SmartScreen.
