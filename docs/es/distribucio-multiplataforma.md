# Candidata de escritorio multiplataforma

La candidata de Electron reutiliza el mismo editor local que Traca web y la app AppKit del Mac. **No sustituye ni actualiza la app de macOS existente.** Los paquetes no necesitan Node, Python ni Rhino en el ordenador del usuario. Esto no implica paridad con las funciones de los ayudantes AppKit ni con Rhino. Las candidatas Linux y Windows añaden [planos nativos 3DM v8](nucli-portable.md). Para empaquetar localmente en Linux, prepara primero el helper como en el paso `Compila i prova el nucli de plànols Linux` del workflow y ponlo en `dist-native-linux/traca-native`. Necesita el `libcrypto.so.3` del sistema.

| Plataforma inicial | Paquete de prueba | Prueba automatizada |
| --- | --- | --- |
| macOS Apple Silicon | DMG | Montar en sólo lectura y probar el ejecutable empaquetado. No certifica una primera apertura por Finder ni la notarización. |
| Windows x64 | Instalador NSIS | Instalación silenciosa y prueba del ejecutable con plano A4 y detalle en un entorno temporal de GitHub; no certifica el asistente gráfico ni SmartScreen. |
| Linux x64 | AppImage | Extraer la imagen y probar AppRun en Xvfb en Ubuntu 22.04. No certifica FUSE, Ubuntu 24.04 ni todas las distribuciones. |

Cada resultado debe abrir, editar y guardar un Loft sintético en un solo .3dm v8; el archivo resultante debe conservar el registro nativo. Una prueba del lector o paquete que sólo arranca no acreditan todo el flujo. Rhino 8 real y los demás flujos de fabricación se validan por separado.

## Construir y probar en un entorno aislado

Con Node 22 y las herramientas de compilación de la plataforma, desde la raíz:

```sh
npm ci
npm --prefix desktop ci --ignore-scripts
npm --prefix tools/desktop-packaging ci --ignore-scripts
npm run build
node tools/desktop-packaging/build.mjs ./dist-desktop
node tools/desktop-packaging/verify.mjs ./dist-desktop
```

La ruta de salida debe ser nueva y el código seguido por Git debe estar limpio. El programa de pruebas no instala la app ni cambia el gestor predeterminado de archivos. En Linux sin pantalla, pone `xvfb-run -a` delante de la última orden.

GitHub Actions conserva temporalmente cada candidato superado con `SHA256SUMS.txt` y `acceptance.json`. Este flujo no crea etiquetas, releases ni actualizaciones automáticas. El código y el manifiesto del repositorio identifican las fuentes, y la [receta de OpenCascade](reconstruir-opencascade.md) explica cómo verificar y sustituir el núcleo. Los avisos del editor y las bibliotecas acompañan a cada paquete. Para publicar una release, es necesario probarla en usuarios nuevos e identificar qué funciones y plataformas se garantizan.
