// Lint for the classic browser scripts (they share one global scope: a misspelt or missing
// name only shows at run time), the worker, the Node tests and the scripts. `npm run lint`;
// `npm test` runs it first.
import js from "@eslint/js";
import globals from "globals";

// what each script puts on window / globalThis for the others
const APP = ["Board3D", "BoardThermal", "Designators", "BoardBrep", "BoardMcad", "BoardCore", "BoardFab", "BoardMaker", "BoardPathfinder", "BoardPlace", "BoardRoute", "BoardShove", "BoardHs", "BoardPanel", "BoardPanelUI", "CadHier", "BomLib", "BomFind", "CadAnalysis", "CadAnim", "CadBoardLink", "CadBom", "CadDock", "CadExport", "CadLib", "CadProbe", "CadSettings",
  "BoardOutline", "BoardSketch", "AiCircuit", "AiClient", "CadAi", "CadAiTools", "CadTune", "AiDesign", "CadDesign", "KorenFit", "AiDatasheet", "CadDatasheet", "McuBoards", "McuSketch", "TubeLcd", "McuLibs", "McuPins", "McuModules", "CadModules", "McuSkeleton", "LogicDecode", "SerialPlot", "McuTest", "McuBuild", "McuAvr", "AVR8js", "McuFlash", "McuLibList", "McuComplete", "McuAi", "McuState", "CadMcu", "Faults", "CadFaults", "CadReview", "CadPicture", "SemiFit", "CadSemiFit", "CadVoicing", "CadBuild", "CadSubs", "CadEdit", "CadResults", "CadKicad", "KicadExport", "PartLib", "CadLibrary", "SymbolEditor", "FootprintEditor", "CadAddPart", "SpiceFind", "KicadOnline", "KicadImport", "LtspiceImport", "CadTolerance", "CadPower", "CadTransient", "WaveMath", "CadNoise", "CadRf", "RfMath", "CadListen", "CadSweep", "CadShare", "CadBlocks", "CadRevisions", "CadVault", "CadRevDialog", "CadAutosave", "CadRecent", "CadPalette", "BoardAutoroute", "BoardPanels", "BoardDraw", "BoardMeasure", "BoardConstruct", "BoardCons", "BoardDims", "BoardDimUI", "Hints", "Icons", "MarkerPicker", "Panels", "PartNo", "PartSearch", "MouserSearch", "PdfExport", "PlotZoom", "ScopeMath", "SimPool", "SpiceImport", "SpiceModel", "SpiceNet", "SpicePart", "CadErc", "ToolWindows",
  "Bsim3", "Bsim4", "TubeDigital", "TubeBias", "TubeAbout", "TubeSimEngine", "RfLarge", "UiKit", "Viewer3D", "TUBE_CAPS", "TUBE_CAPS_LIKE", "TUBE_BULBS", "TUBE_BULBS_LIKE", "TUBE_DATABASE", "TUBE_SOCKETS", "TUBE_SOCKET_URL", "tubeSocketBase", "tubeSocketName", "TUBE_RATINGS", "BoardApp", "FreeroutingStatus", "Instrument", "TubeCAD", "TubeTracer", "Bode", "Scope", "Spectrum", "CadCmdSearch", "CadFind", "CadReport", "CadTouch"];
const appGlobals = Object.fromEntries(APP.map(n => [n, "readonly"]));

export default [
  { ignores: ["dist/**", "node_modules/**", "wasm/**", ".mpn-cache/**", "bsim3.js", "bsim4.js", "scripts/bsim/**", "avr/**", "avr8js.js"] },
  js.configs.recommended,
  {
    files: ["*.js"],
    languageOptions: { ecmaVersion: "latest", sourceType: "script", globals: { ...globals.browser, ...appGlobals } }
  },
  {
    files: ["sim-worker.js", "board-worker.js", "sch-worker.js"],
    languageOptions: { globals: { ...globals.worker } }
  },
  {
    files: ["mcu-build-worker.js"],   // a module worker
    languageOptions: { ecmaVersion: "latest", sourceType: "module", globals: { ...globals.worker } }
  },
  {
    files: ["tests/**/*.mjs", "scripts/**/*.mjs", "eslint.config.mjs"],
    // browser code inside page.evaluate() callbacks runs in the page
    languageOptions: { ecmaVersion: "latest", sourceType: "module", globals: { ...globals.node, ...globals.browser, ...appGlobals } }
  },
  {
    files: ["server/**/*.mjs"],
    languageOptions: { ecmaVersion: "latest", sourceType: "module", globals: { ...globals.node } }
  },
  {
    rules: {
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-unused-vars": ["error", { args: "none", caughtErrors: "none" }],
      // tube-db.js declares the globals it shares with `var`
      "no-redeclare": ["error", { builtinGlobals: false }]
    }
  },
  {
    // circuits built in the tests keep a name for each part they place, used or not
    files: ["tests/**/*.mjs"],
    rules: { "no-unused-vars": "off" }
  }
];
