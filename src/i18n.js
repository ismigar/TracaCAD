export const LANGUAGES = [
  ['ca', 'Català'],
  ['es', 'Español'],
  ['en', 'English'],
  ['fr', 'Français'],
  ['de', 'Deutsch'],
  ['it', 'Italiano'],
]

const STORAGE_KEY = 'tracacad.lang'

export const DICT = {
  ca: {
    command: 'Ordre',
    commandPlaceholder: 'Escriu una ordre',
    historyTitle: 'Historial d’ordres',
    fourViews: 'Quatre vistes',
    maxViewport: 'Amplia la vista',
    namedViews: 'Vistes desades…',
    layouts: 'Dissenys…',
    modelOptions: 'Opcions del document',
    settingsTitle: 'Ajustos de modelatge',
    language: 'Idioma',
    sun: 'Sol',
    layers: 'Capes',
    objects: 'Objectes',
    properties: 'Propietats',
    help: 'Ajuda',
    displayModes: 'Modes de visualització',
    pageLayouts: 'Dissenys de pàgina',
    renderSettings: 'Configuració del renderitzat',
    morePanels: 'Més panells i dreceres',
    boxEdit: 'Edició de caixa',
    materials: 'Materials',
    previewMaterials: 'Previsualitza els materials',
    renderView: 'Renderitza la vista',
    savePng: 'Desa la vista en PNG',
    addLight: 'Afegeix un llum',
    search: 'Cerca',
    layerCol: 'Capa',
    materialCol: 'Material',
    cplane: 'Pla C',
    grid: 'Graella',
    gridSnap: 'Pas de graella',
    ortho: 'Orto',
    planar: 'Planar',
    osnap: 'Osnap',
    smartTrack: 'SmartTrack',
    gumball: 'Gumball (pla C)',
    autoCPlane: 'Pla C auto',
    recordHistory: 'Enregistra historial',
    filter: 'Filtre',
    close: 'Tanca',
    optGrid: 'Graella',
    optSnap: 'Ajust de graella',
    optOrtho: 'Ortogonal',
    optOsnap: 'Ajust a objectes',
    optTracking: 'Seguiment de punts',
    unit_mm: 'Mil·límetres',
    unit_cm: 'Centímetres',
    unit_m: 'Metres',
    unit_in: 'Polzades',
    langChanged: 'Idioma canviat a Català.',
    skipToCommand: 'Salta a la línia d’ordres',
    commandLineAria: 'Línia d’ordres',
    recentHistoryAria: 'Historial d’ordres recent',
    toolbarsAria: 'Barres d’eines',
    toolFamiliesAria: 'Famílies d’eines',
    toolbarPickerAria: 'Barres de Rhino i dels connectors',
    modelingToolsAria: 'Eines de modelatge',
    modelViewsAria: 'Vistes del model',
    savedViewsAria: 'Vistes desades',
    graphWorkbenchAria: 'Graf paramètric',
    documentPanelsAria: 'Panells del document',
    panelsNavAria: 'Panells',
    renderShortcutsAria: 'Vista i renderitzat',
    layerToolsAria: 'Eines de capes',
    layerNew: 'Crea una capa',
    layerChild: 'Crea una subcapa',
    layerDelete: 'Suprimeix la capa buida',
    layerPurge: 'Neteja les capes buides',
    layerMoveSel: 'Mou la selecció a la capa activa',
    layerPrev: 'Activa la capa anterior',
    layerNext: 'Activa la capa següent',
    layerBack: 'Torna a la capa activa anterior',
    layerSearchAria: 'Cerca capes',
    layerToggleMatCol: 'Mostra o amaga la columna de material',
    layerActionsMenu: 'Accions de la capa',
    closeBoxEdit: 'Tanca Edició de caixa',
    closeSun: 'Tanca el panell solar',
    osnapStripAria: 'Referències a objectes',
    currentLayerAria: 'Capa activa',
    uiScale: 'Escala de la interfície',
    uiDensity: 'Densitat de controls',
    densityCompact: 'Compacta',
    densityComfortable: 'Còmoda (≥24 px)',
    pickRadius: 'Radi d’ajust i grips',
    radiusNormal: 'Normal',
    radiusLarge: 'Gran (1,6×)',
    radiusXLarge: 'Extra gran (2,2×)',
    colorblindMode: 'Paleta per a daltonisme i etiquetes X/Y/Z',
    reducedMotion: 'Redueix el moviment',
    shortcutsTitle: 'Dreceres de teclat i accessibilitat',
    kbdCursorOn: 'Cursor 3D de teclat activat (Fletxes mouen, Retorn pica, Espai selecciona, F4 surt)',
    kbdCursorOff: 'Cursor 3D de teclat desactivat',
  },
  es: {
    command: 'Comando',
    commandPlaceholder: 'Escribe un comando',
    historyTitle: 'Historial de comandos',
    fourViews: 'Cuatro vistas',
    maxViewport: 'Maximizar vista',
    namedViews: 'Vistas guardadas…',
    layouts: 'Diseños…',
    modelOptions: 'Opciones del documento',
    settingsTitle: 'Ajustes de modelado',
    language: 'Idioma',
    sun: 'Sol',
    layers: 'Capas',
    objects: 'Objetos',
    properties: 'Propiedades',
    help: 'Ayuda',
    displayModes: 'Modos de visualización',
    pageLayouts: 'Diseños de página',
    renderSettings: 'Configuración de renderizado',
    morePanels: 'Más paneles y accesos',
    boxEdit: 'Edición de caja',
    materials: 'Materiales',
    previewMaterials: 'Previsualizar materiales',
    renderView: 'Renderizar vista',
    savePng: 'Guardar vista en PNG',
    addLight: 'Añadir luz',
    search: 'Buscar',
    layerCol: 'Capa',
    materialCol: 'Material',
    cplane: 'PlanoC',
    grid: 'Rejilla',
    gridSnap: 'Forzado',
    ortho: 'Orto',
    planar: 'Planar',
    osnap: 'RefObj',
    smartTrack: 'SmartTrack',
    gumball: 'Gumball (PlanoC)',
    autoCPlane: 'PlanoC auto',
    recordHistory: 'Grabar historial',
    filter: 'Filtro',
    close: 'Cerrar',
    optGrid: 'Rejilla',
    optSnap: 'Forzado a rejilla',
    optOrtho: 'Ortogonal',
    optOsnap: 'Referencia a objetos',
    optTracking: 'Seguimiento de puntos',
    unit_mm: 'Milímetros',
    unit_cm: 'Centímetros',
    unit_m: 'Metros',
    unit_in: 'Pulgadas',
    langChanged: 'Idioma cambiado a Español.',
    skipToCommand: 'Saltar a la línea de comandos',
    commandLineAria: 'Línea de comandos',
    recentHistoryAria: 'Historial de comandos reciente',
    toolbarsAria: 'Barras de herramientas',
    toolFamiliesAria: 'Familias de herramientas',
    toolbarPickerAria: 'Barras de Rhino y conectores',
    modelingToolsAria: 'Herramientas de modelado',
    modelViewsAria: 'Vistas del modelo',
    savedViewsAria: 'Vistas guardadas',
    graphWorkbenchAria: 'Grafo paramétrico',
    documentPanelsAria: 'Paneles del documento',
    panelsNavAria: 'Paneles',
    renderShortcutsAria: 'Vista y renderizado',
    layerToolsAria: 'Herramientas de capas',
    layerNew: 'Crear capa',
    layerChild: 'Crear subcapa',
    layerDelete: 'Eliminar capa vacía',
    layerPurge: 'Limpiar capas vacías',
    layerMoveSel: 'Mover selección a la capa activa',
    layerPrev: 'Activar capa anterior',
    layerNext: 'Activar capa siguiente',
    layerBack: 'Volver a la capa activa anterior',
    layerSearchAria: 'Buscar capas',
    layerToggleMatCol: 'Mostrar u ocultar columna de material',
    layerActionsMenu: 'Acciones de la capa',
    closeBoxEdit: 'Cerrar Edición de caja',
    closeSun: 'Cerrar panel solar',
    osnapStripAria: 'Referencias a objetos',
    currentLayerAria: 'Capa activa',
    uiScale: 'Escala de la interfaz',
    uiDensity: 'Densidad de controles',
    densityCompact: 'Compacta',
    densityComfortable: 'Cómoda (≥24 px)',
    pickRadius: 'Radio de ajuste y grips',
    radiusNormal: 'Normal',
    radiusLarge: 'Grande (1,6×)',
    radiusXLarge: 'Extra grande (2,2×)',
    colorblindMode: 'Paleta para daltonismo y etiquetas X/Y/Z',
    reducedMotion: 'Reducir movimiento',
    shortcutsTitle: 'Atajos de teclado y accesibilidad',
    kbdCursorOn: 'Cursor 3D de teclado activado (Flechas mueven, Intro marca, Espacio selecciona, F4 sale)',
    kbdCursorOff: 'Cursor 3D de teclado desactivado',
  },
  en: {
    command: 'Command',
    commandPlaceholder: 'Type a command',
    historyTitle: 'Command history',
    fourViews: 'Four viewports',
    maxViewport: 'Maximize viewport',
    namedViews: 'Named Views…',
    layouts: 'Layouts…',
    modelOptions: 'Document Options',
    settingsTitle: 'Modeling Settings',
    language: 'Language',
    sun: 'Sun',
    layers: 'Layers',
    objects: 'Objects',
    properties: 'Properties',
    help: 'Help',
    displayModes: 'Display modes',
    pageLayouts: 'Page layouts',
    renderSettings: 'Render settings',
    morePanels: 'More panels & shortcuts',
    boxEdit: 'BoxEdit',
    materials: 'Materials',
    previewMaterials: 'Preview materials',
    renderView: 'Render viewport',
    savePng: 'Save view as PNG',
    addLight: 'Add light',
    search: 'Search',
    layerCol: 'Layer',
    materialCol: 'Material',
    cplane: 'CPlane',
    grid: 'Grid',
    gridSnap: 'Grid Snap',
    ortho: 'Ortho',
    planar: 'Planar',
    osnap: 'Osnap',
    smartTrack: 'SmartTrack',
    gumball: 'Gumball (CPlane)',
    autoCPlane: 'Auto CPlane',
    recordHistory: 'Record History',
    filter: 'Filter',
    close: 'Close',
    optGrid: 'Grid',
    optSnap: 'Grid Snap',
    optOrtho: 'Ortho',
    optOsnap: 'Object Snap',
    optTracking: 'SmartTrack',
    unit_mm: 'Millimeters',
    unit_cm: 'Centimeters',
    unit_m: 'Meters',
    unit_in: 'Inches',
    langChanged: 'Language switched to English.',
    skipToCommand: 'Skip to command line',
    commandLineAria: 'Command line',
    recentHistoryAria: 'Recent command history',
    toolbarsAria: 'Toolbars',
    toolFamiliesAria: 'Tool families',
    toolbarPickerAria: 'Rhino and plug-in toolbars',
    modelingToolsAria: 'Modeling tools',
    modelViewsAria: 'Model viewports',
    savedViewsAria: 'Saved views',
    graphWorkbenchAria: 'Parametric graph',
    documentPanelsAria: 'Document panels',
    panelsNavAria: 'Panels',
    renderShortcutsAria: 'View and rendering',
    layerToolsAria: 'Layer tools',
    layerNew: 'New layer',
    layerChild: 'New sublayer',
    layerDelete: 'Delete empty layer',
    layerPurge: 'Purge empty layers',
    layerMoveSel: 'Move selection to active layer',
    layerPrev: 'Activate previous layer',
    layerNext: 'Activate next layer',
    layerBack: 'Return to previous active layer',
    layerSearchAria: 'Search layers',
    layerToggleMatCol: 'Toggle material column',
    layerActionsMenu: 'Layer actions',
    closeBoxEdit: 'Close BoxEdit',
    closeSun: 'Close sun panel',
    osnapStripAria: 'Object snaps',
    currentLayerAria: 'Active layer',
    uiScale: 'Interface scale',
    uiDensity: 'Control density',
    densityCompact: 'Compact',
    densityComfortable: 'Comfortable (≥24 px)',
    pickRadius: 'Snap & grip radius',
    radiusNormal: 'Normal',
    radiusLarge: 'Large (1.6×)',
    radiusXLarge: 'Extra large (2.2×)',
    colorblindMode: 'Colorblind palette & X/Y/Z labels',
    reducedMotion: 'Reduce motion',
    shortcutsTitle: 'Keyboard Shortcuts & Accessibility',
    kbdCursorOn: '3D keyboard cursor enabled (Arrows move, Enter picks, Space selects, F4 exits)',
    kbdCursorOff: '3D keyboard cursor disabled',
  },
  fr: {
    command: 'Commande',
    commandPlaceholder: 'Saisir une commande',
    historyTitle: 'Historique des commandes',
    fourViews: 'Quatre vues',
    maxViewport: 'Agrandir la vue',
    namedViews: 'Vues nommées…',
    layouts: 'Mises en page…',
    modelOptions: 'Options du document',
    settingsTitle: 'Paramètres de modélisation',
    language: 'Langue',
    sun: 'Soleil',
    layers: 'Calques',
    objects: 'Objets',
    properties: 'Propriétés',
    help: 'Aide',
    displayModes: 'Modes d’affichage',
    pageLayouts: 'Mises en page',
    renderSettings: 'Paramètres de rendu',
    morePanels: 'Plus de panneaux',
    boxEdit: 'Édition par boîte',
    materials: 'Matériaux',
    previewMaterials: 'Aperçu des matériaux',
    renderView: 'Rendu de la vue',
    savePng: 'Enregistrer la vue en PNG',
    addLight: 'Ajouter une lumière',
    search: 'Rechercher',
    layerCol: 'Calque',
    materialCol: 'Matériau',
    cplane: 'PlanC',
    grid: 'Grille',
    gridSnap: 'Grille magnétique',
    ortho: 'Ortho',
    planar: 'Planaire',
    osnap: 'Accrobj',
    smartTrack: 'SmartTrack',
    gumball: 'Gumball (PlanC)',
    autoCPlane: 'PlanC auto',
    recordHistory: 'Enregistrer l’historique',
    filter: 'Filtre',
    close: 'Fermer',
    optGrid: 'Grille',
    optSnap: 'Grille magnétique',
    optOrtho: 'Orthogonal',
    optOsnap: 'Accrochage aux objets',
    optTracking: 'Suivi de points',
    unit_mm: 'Millimètres',
    unit_cm: 'Centimètres',
    unit_m: 'Mètres',
    unit_in: 'Pouces',
    langChanged: 'Langue changée en Français.',
    skipToCommand: 'Aller à la ligne de commande',
    commandLineAria: 'Ligne de commande',
    recentHistoryAria: 'Historique récent des commandes',
    toolbarsAria: 'Barres d’outils',
    toolFamiliesAria: 'Familles d’outils',
    toolbarPickerAria: 'Barres Rhino et modules',
    modelingToolsAria: 'Outils de modélisation',
    modelViewsAria: 'Vues du modèle',
    savedViewsAria: 'Vues enregistrées',
    graphWorkbenchAria: 'Graphe paramétrique',
    documentPanelsAria: 'Panneaux du document',
    panelsNavAria: 'Panneaux',
    renderShortcutsAria: 'Vue et rendu',
    layerToolsAria: 'Outils de calques',
    layerNew: 'Nouveau calque',
    layerChild: 'Nouveau sous-calque',
    layerDelete: 'Supprimer le calque vide',
    layerPurge: 'Purger les calques vides',
    layerMoveSel: 'Déplacer la sélection vers le calque actif',
    layerPrev: 'Activer le calque précédent',
    layerNext: 'Activer le calque suivant',
    layerBack: 'Revenir au calque actif précédent',
    layerSearchAria: 'Rechercher des calques',
    layerToggleMatCol: 'Afficher/masquer la colonne matériau',
    layerActionsMenu: 'Actions du calque',
    closeBoxEdit: 'Fermer Édition par boîte',
    closeSun: 'Fermer le panneau solaire',
    osnapStripAria: 'Accrochages aux objets',
    currentLayerAria: 'Calque actif',
    uiScale: 'Échelle de l’interface',
    uiDensity: 'Densité des contrôles',
    densityCompact: 'Compacte',
    densityComfortable: 'Confortable (≥24 px)',
    pickRadius: 'Rayon d’accrochage et poignées',
    radiusNormal: 'Normal',
    radiusLarge: 'Grand (1,6×)',
    radiusXLarge: 'Très grand (2,2×)',
    colorblindMode: 'Palette daltonisme et repères X/Y/Z',
    reducedMotion: 'Réduire les animations',
    shortcutsTitle: 'Raccourcis clavier et accessibilité',
    kbdCursorOn: 'Curseur 3D clavier activé (Flèches déplacent, Entrée valide, Espace sélectionne, F4 quitte)',
    kbdCursorOff: 'Curseur 3D clavier désactivé',
  },
  de: {
    command: 'Befehl',
    commandPlaceholder: 'Befehl eingeben',
    historyTitle: 'Befehlsverlauf',
    fourViews: 'Vier Ansichtsfenster',
    maxViewport: 'Ansichtsfenster maximieren',
    namedViews: 'Benannte Ansichten…',
    layouts: 'Layouts…',
    modelOptions: 'Dokumentoptionen',
    settingsTitle: 'Modellierungseinstellungen',
    language: 'Sprache',
    sun: 'Sonne',
    layers: 'Ebenen',
    objects: 'Objekte',
    properties: 'Eigenschaften',
    help: 'Hilfe',
    displayModes: 'Anzeigemodi',
    pageLayouts: 'Seitenlayouts',
    renderSettings: 'Rendereinstellungen',
    morePanels: 'Weitere Panels',
    boxEdit: 'QuaderBearbeitung',
    materials: 'Materialien',
    previewMaterials: 'Materialvorschau',
    renderView: 'Ansicht rendern',
    savePng: 'Ansicht als PNG speichern',
    addLight: 'Licht hinzufügen',
    search: 'Suchen',
    layerCol: 'Ebene',
    materialCol: 'Material',
    cplane: 'KEbene',
    grid: 'Raster',
    gridSnap: 'Rasterfang',
    ortho: 'Ortho',
    planar: 'Planar',
    osnap: 'Objektfang',
    smartTrack: 'SmartTrack',
    gumball: 'Gumball (KEbene)',
    autoCPlane: 'Auto-KEbene',
    recordHistory: 'Historie aufnehmen',
    filter: 'Filter',
    close: 'Schließen',
    optGrid: 'Raster',
    optSnap: 'Rasterfang',
    optOrtho: 'Orthogonal',
    optOsnap: 'Objektfang',
    optTracking: 'SmartTrack',
    unit_mm: 'Millimeter',
    unit_cm: 'Zentimeter',
    unit_m: 'Meter',
    unit_in: 'Zoll',
    langChanged: 'Sprache auf Deutsch umgestellt.',
    skipToCommand: 'Zur Befehlszeile springen',
    commandLineAria: 'Befehlszeile',
    recentHistoryAria: 'Letzter Befehlsverlauf',
    toolbarsAria: 'Werkzeugleisten',
    toolFamiliesAria: 'Werkzeugfamilien',
    toolbarPickerAria: 'Rhino- und Plug-in-Leisten',
    modelingToolsAria: 'Modellierwerkzeuge',
    modelViewsAria: 'Modellansichten',
    savedViewsAria: 'Gespeicherte Ansichten',
    graphWorkbenchAria: 'Parametrischer Graph',
    documentPanelsAria: 'Dokumentpanels',
    panelsNavAria: 'Panels',
    renderShortcutsAria: 'Ansicht und Rendering',
    layerToolsAria: 'Ebenenwerkzeuge',
    layerNew: 'Neue Ebene',
    layerChild: 'Neue Unterebene',
    layerDelete: 'Leere Ebene löschen',
    layerPurge: 'Leere Ebenen bereinigen',
    layerMoveSel: 'Auswahl auf aktive Ebene verschieben',
    layerPrev: 'Vorherige Ebene aktivieren',
    layerNext: 'Nächste Ebene aktivieren',
    layerBack: 'Zur vorherigen aktiven Ebene',
    layerSearchAria: 'Ebenen durchsuchen',
    layerToggleMatCol: 'Materialspalte ein-/ausblenden',
    layerActionsMenu: 'Ebenenaktionen',
    closeBoxEdit: 'QuaderBearbeitung schließen',
    closeSun: 'Sonnenpanel schließen',
    osnapStripAria: 'Objektfänge',
    currentLayerAria: 'Aktive Ebene',
    uiScale: 'Oberflächenskalierung',
    uiDensity: 'Steuerelementdichte',
    densityCompact: 'Kompakt',
    densityComfortable: 'Komfortabel (≥24 px)',
    pickRadius: 'Fang- & Griffradius',
    radiusNormal: 'Normal',
    radiusLarge: 'Groß (1,6×)',
    radiusXLarge: 'Extragroß (2,2×)',
    colorblindMode: 'Farbenblind-Palette & X/Y/Z-Achsen',
    reducedMotion: 'Bewegung reduzieren',
    shortcutsTitle: 'Tastaturkürzel & Barrierefreiheit',
    kbdCursorOn: '3D-Tastaturcursor aktiv (Pfeile bewegen, Eingabe wählt Punkt, Leertaste wählt Objekt, F4 beendet)',
    kbdCursorOff: '3D-Tastaturcursor deaktiviert',
  },
  it: {
    command: 'Comando',
    commandPlaceholder: 'Digita un comando',
    historyTitle: 'Cronologia comandi',
    fourViews: 'Quattro viste',
    maxViewport: 'Ingrandisci vista',
    namedViews: 'Viste con nome…',
    layouts: 'Layout…',
    modelOptions: 'Opzioni documento',
    settingsTitle: 'Impostazioni di modellazione',
    language: 'Lingua',
    sun: 'Sole',
    layers: 'Livelli',
    objects: 'Oggetti',
    properties: 'Proprietà',
    help: 'Aiuto',
    displayModes: 'Modalità di visualizzazione',
    pageLayouts: 'Layout di pagina',
    renderSettings: 'Impostazioni di rendering',
    morePanels: 'Altri pannelli',
    boxEdit: 'Modifica riquadro',
    materials: 'Materiali',
    previewMaterials: 'Anteprima materiali',
    renderView: 'Renderizza vista',
    savePng: 'Salva vista in PNG',
    addLight: 'Aggiungi luce',
    search: 'Cerca',
    layerCol: 'Livello',
    materialCol: 'Materiale',
    cplane: 'PianoC',
    grid: 'Griglia',
    gridSnap: 'Snap griglia',
    ortho: 'Orto',
    planar: 'Planare',
    osnap: 'Osnap',
    smartTrack: 'SmartTrack',
    gumball: 'Gumball (PianoC)',
    autoCPlane: 'PianoC auto',
    recordHistory: 'Registra storia',
    filter: 'Filtro',
    close: 'Chiudi',
    optGrid: 'Griglia',
    optSnap: 'Snap alla griglia',
    optOrtho: 'Ortogonale',
    optOsnap: 'Snap agli oggetti',
    optTracking: 'SmartTrack',
    unit_mm: 'Millimetri',
    unit_cm: 'Centimetri',
    unit_m: 'Metri',
    unit_in: 'Pollici',
    langChanged: 'Lingua impostata su Italiano.',
    skipToCommand: 'Vai alla riga di comando',
    commandLineAria: 'Riga di comando',
    recentHistoryAria: 'Cronologia comandi recente',
    toolbarsAria: 'Barre degli strumenti',
    toolFamiliesAria: 'Famiglie di strumenti',
    toolbarPickerAria: 'Barre Rhino e plug-in',
    modelingToolsAria: 'Strumenti di modellazione',
    modelViewsAria: 'Viste del modello',
    savedViewsAria: 'Viste salvate',
    graphWorkbenchAria: 'Grafo parametrico',
    documentPanelsAria: 'Pannelli del documento',
    panelsNavAria: 'Pannelli',
    renderShortcutsAria: 'Vista e rendering',
    layerToolsAria: 'Strumenti livello',
    layerNew: 'Nuovo livello',
    layerChild: 'Nuovo sottolivello',
    layerDelete: 'Elimina livello vuoto',
    layerPurge: 'Pulisci livelli vuoti',
    layerMoveSel: 'Sposta selezione sul livello attivo',
    layerPrev: 'Attiva livello precedente',
    layerNext: 'Attiva livello successivo',
    layerBack: 'Torna al livello attivo precedente',
    layerSearchAria: 'Cerca livelli',
    layerToggleMatCol: 'Mostra/nascondi colonna materiale',
    layerActionsMenu: 'Azioni livello',
    closeBoxEdit: 'Chiudi Modifica riquadro',
    closeSun: 'Chiudi pannello solare',
    osnapStripAria: 'Snap agli oggetti',
    currentLayerAria: 'Livello attivo',
    uiScale: 'Scala interfaccia',
    uiDensity: 'Densità controlli',
    densityCompact: 'Compatta',
    densityComfortable: 'Comoda (≥24 px)',
    pickRadius: 'Raggio snap e grip',
    radiusNormal: 'Normale',
    radiusLarge: 'Grande (1,6×)',
    radiusXLarge: 'Extra grande (2,2×)',
    colorblindMode: 'Tavolozza daltonismo ed etichette X/Y/Z',
    reducedMotion: 'Riduci movimento',
    shortcutsTitle: 'Scorciatoie da tastiera e accessibilità',
    kbdCursorOn: 'Cursore 3D tastiera attivo (Frecce muovono, Invio fissa, Spazio seleziona, F4 esce)',
    kbdCursorOff: 'Cursore 3D tastiera disattivato',
  },
}

let currentLang = 'ca'
try {
  const saved = globalThis.localStorage?.getItem(STORAGE_KEY)
  if (saved && Object.hasOwn(DICT, saved)) currentLang = saved
} catch {}

export function getLanguage() {
  return currentLang
}

export function normalizeLanguage(input) {
  const code = String(input || '').trim().toLowerCase().slice(0, 2)
  return Object.hasOwn(DICT, code) ? code : null
}

export function t(key, lang = currentLang) {
  return DICT[lang]?.[key] ?? DICT.ca[key] ?? key
}

export function tUnit(unitCode, lang = currentLang) {
  return DICT[lang]?.['unit_' + unitCode] ?? DICT.ca['unit_' + unitCode] ?? unitCode
}

export function setLanguage(lang, doc = globalThis.document) {
  const code = normalizeLanguage(lang)
  if (!code) throw Error('Idioma no admès: ' + lang + ' (ca, es, en, fr, de, it).')
  currentLang = code
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, code)
  } catch {}
  if (doc) applyTranslations(doc, code)
  return code
}

export function applyTranslations(doc = globalThis.document, lang = currentLang) {
  if (!doc?.querySelector) return
  if (doc.documentElement) doc.documentElement.lang = lang
  const setText = (sel, key) => {
    const el = doc.querySelector(sel)
    if (el) el.textContent = t(key, lang)
  }
  const setAttr = (sel, attr, key) => {
    const el = doc.querySelector(sel)
    if (el) el.setAttribute(attr, t(key, lang))
  }
  const setTitleAndAria = (sel, key) => {
    setAttr(sel, 'title', key)
    setAttr(sel, 'aria-label', key)
  }

  setText('#skip-to-command', 'skipToCommand')
  setText('#command-label', 'command')
  setAttr('#command', 'placeholder', 'commandPlaceholder')
  setAttr('#command', 'aria-label', 'commandLineAria')
  setAttr('#command-transcript', 'aria-label', 'recentHistoryAria')
  setTitleAndAria('.history-arrow', 'historyTitle')

  setAttr('section.ribbon', 'aria-label', 'toolbarsAria')
  setAttr('#tool-tabs', 'aria-label', 'toolFamiliesAria')
  setAttr('#toolbar-picker', 'aria-label', 'toolbarPickerAria')
  setAttr('#tools', 'aria-label', 'modelingToolsAria')

  setTitleAndAria('[data-cmd="FourDefaultViews"]', 'fourViews')
  setTitleAndAria('[data-cmd="MaxViewport"]', 'maxViewport')
  setAttr('#view-tabs', 'aria-label', 'modelViewsAria')
  setAttr('#named-view-tabs', 'aria-label', 'savedViewsAria')
  // Keep accessible name matching visible text (WCAG 2.5.3 Label in Name)
  setText('#add-view', 'namedViews')
  setTitleAndAria('#add-view', 'namedViews')
  setText('.view-row [data-cmd="Layouts"]', 'layouts')
  setTitleAndAria('.view-row [data-cmd="Layouts"]', 'layouts')
  setAttr('#graph-workbench', 'aria-label', 'graphWorkbenchAria')

  setAttr('main > aside', 'aria-label', 'documentPanelsAria')
  setAttr('#panel-tabs', 'aria-label', 'panelsNavAria')
  setAttr('#render-shortcuts', 'aria-label', 'renderShortcutsAria')
  setTitleAndAria('#panel-settings', 'modelOptions')
  setTitleAndAria('#sun-tab', 'sun')
  setTitleAndAria('#panel-tabs [data-panel="layers"]', 'layers')
  setTitleAndAria('#panel-tabs [data-panel="properties"]', 'properties')
  setTitleAndAria('#panel-tabs [data-cmd="Help"]', 'help')
  setTitleAndAria('#panel-display', 'displayModes')
  setTitleAndAria('#panel-tabs [data-cmd="Layouts"]', 'pageLayouts')
  setTitleAndAria('#panel-tabs [data-cmd="Render"]', 'renderSettings')
  setTitleAndAria('#panel-more', 'morePanels')

  setText('#panel-extras [data-panel="objects"]', 'objects')
  setText('#panel-extras [data-panel="box-edit"]', 'boxEdit')
  setText('#panel-extras [data-panel="materials"]', 'materials')
  setText('#panel-extras [data-panel="sun"]', 'sun')
  setText('#render-shortcuts [data-cmd="PreviewMaterials"]', 'previewMaterials')
  setText('#render-shortcuts [data-cmd="Render"]', 'renderView')
  setText('#render-shortcuts [data-cmd="ViewCaptureToFile"]', 'savePng')
  setText('#render-shortcuts [data-cmd="SceneLight"]', 'addLight')

  setText('section.panel.layers h2', 'layers')
  setAttr('#layer-tools', 'aria-label', 'layerToolsAria')
  setTitleAndAria('#addlayer', 'layerNew')
  setTitleAndAria('#layer-tools [data-layer-action="child"]', 'layerChild')
  setTitleAndAria('#layer-tools [data-layer-action="delete"]', 'layerDelete')
  setTitleAndAria('#layer-tools [data-layer-action="purge"]', 'layerPurge')
  setTitleAndAria('#layer-tools [data-cmd="ChangeToCurrentLayer"]', 'layerMoveSel')
  setTitleAndAria('#layer-tools [data-layer-action="previous"]', 'layerPrev')
  setTitleAndAria('#layer-tools [data-layer-action="next"]', 'layerNext')
  setTitleAndAria('#layer-tools [data-layer-action="back"]', 'layerBack')
  setTitleAndAria('#layer-tools [data-layer-action="filter"]', 'layerSearchAria')
  setTitleAndAria('#layer-tools [data-layer-action="columns"]', 'layerToggleMatCol')
  setTitleAndAria('#layer-tools [data-layer-action="options"]', 'layerActionsMenu')
  setTitleAndAria('#layer-tools [data-cmd="Help"]', 'help')
  setAttr('#layer-search', 'placeholder', 'search')
  setAttr('#layer-search', 'aria-label', 'layerSearchAria')

  const cols = doc.querySelectorAll('.layer-columns span')
  if (cols.length >= 5) {
    cols[0].textContent = t('layerCol', lang)
    cols[4].textContent = t('materialCol', lang)
  }
  setText('section.panel.objects h2', 'objects')
  setText('section.panel.properties h2', 'properties')
  setText('section.panel.box-edit h2', 'boxEdit')
  setAttr('[data-cmd="BoxEditHide"]', 'aria-label', 'closeBoxEdit')
  setText('section.panel.sun h2', 'sun')
  setTitleAndAria('#close-sun', 'closeSun')
  setText('section.panel.materials h2', 'materials')

  setAttr('#snap-strip', 'aria-label', 'osnapStripAria')
  setAttr('#current-layer', 'aria-label', 'currentLayerAria')
  setText('#coord-frame', 'cplane')
  setText('[data-toggle="grid"]', 'grid')
  setText('[data-toggle="snap"]', 'gridSnap')
  setText('[data-toggle="ortho"]', 'ortho')
  setText('[data-toggle="planar"]', 'planar')
  setText('[data-toggle="osnap"]', 'osnap')
  setText('[data-toggle="tracking"]', 'smartTrack')
  setText('[data-toggle="gumball"]', 'gumball')
  setText('[data-toggle="autoPlane"]', 'autoCPlane')
  setText('[data-toggle="record"]', 'recordHistory')
  setText('#selection-filter', 'filter')
  setAttr('#close-dialog', 'aria-label', 'close')
}
