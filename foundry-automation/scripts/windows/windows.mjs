import { STANDALONE, isStandaloneActive } from "../standalone.mjs";
import { checkDoorControlClassOwnership, refreshWindowDoorControls, registerDoorControlClass } from "./door-control.mjs";
import { registerConvertControlButton } from "./converter.mjs";
import { onRenderSceneControls, onRenderWallPalette, registerDrawTool, registerWallsLayerClass } from "./draw-tool.mjs";
import { loadWindowIconTextures } from "./icon-assets.mjs";
import { onPreMoveToken } from "./vault-guard.mjs";
import { registerWallDocumentClass } from "./wall-document.mjs";
import BetterWindowConfig from "./window-config.mjs";
import { areWindowsEnabled } from "./settings.mjs";

/** Call on init, before the canvas builds its walls. */
export function registerWindows() {
  if (!areWindowsEnabled() || isStandaloneActive(STANDALONE.windows)) return;
  registerDoorControlClass();
  registerWallDocumentClass(BetterWindowConfig);
  registerWallsLayerClass();

  Hooks.on("getSceneControlButtons", (controls) => {
    registerDrawTool(controls);
    registerConvertControlButton(controls);
  });

  Hooks.on("preMoveToken", onPreMoveToken);
  Hooks.on("renderWallPalette", onRenderWallPalette);
  Hooks.on("renderSceneControls", onRenderSceneControls);

  Hooks.on("canvasInit", () => {
    checkDoorControlClassOwnership();
    loadWindowIconTextures(); // start early, alongside the scene's own textures
  });

  Hooks.on("canvasReady", () => {
    // Door controls may have drawn with the fallback core icon before this resolves.
    loadWindowIconTextures().then(refreshWindowDoorControls);
  });
}
