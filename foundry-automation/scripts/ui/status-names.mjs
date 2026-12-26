const MARGIN = 8;
const BOTTOM_BAR = 112; // the hotbar and the chat box, drawn above the token's menu

/** Shift, and shrink if needed, that keeps a box whole inside the free part of the screen. */
export function fitBox({ left, top, width, height }, screen) {
  const scale = Math.min(1, (screen.width - 2 * MARGIN) / width, (screen.height - 2 * MARGIN) / height);
  const shift = (start, size, room) => Math.max(MARGIN, Math.min(start, room - MARGIN - size * scale)) - start;
  return { x: shift(left, width, screen.width), y: shift(top, height, screen.height), scale };
}

/** The menu grows with the canvas zoom, so what fits depends on the token's place and the zoom when it opens. */
function keepOnScreen(palette) {
  palette.style.transform = "";
  const box = palette.getBoundingClientRect();
  if (!box.width) return;
  const zoom = box.width / palette.offsetWidth;
  const sidebar = document.getElementById("sidebar")?.getBoundingClientRect();
  const free = { width: sidebar?.width ? sidebar.left : window.innerWidth, height: window.innerHeight - BOTTOM_BAR };
  const { x, y, scale } = fitBox(box, free);
  palette.style.transform = `translate(${x / zoom}px, ${y / zoom}px) scale(${scale})`;
}

/** Writes each status effect's name next to its icon. The name works like the icon: click to toggle, right-click to overlay. */
function onRenderHUD(_hud, element) {
  const palette = element.querySelector(".status-effects");
  if (!palette) return;
  for (const icon of palette.querySelectorAll(":scope > img.effect-control")) {
    const { tooltipText, statusId } = icon.dataset;
    if (!tooltipText) continue;
    const entry = document.createElement("div");
    // Core reads the action, the id and the "active" class from whichever of the two is clicked.
    Object.assign(entry.dataset, { action: "effect", statusId });
    entry.className = "foundry-automation-status";
    entry.classList.toggle("active", icon.classList.contains("active"));
    const name = document.createElement("span");
    name.textContent = tooltipText;
    icon.replaceWith(entry);
    entry.append(icon, name);
  }
  keepOnScreen(palette); // toggling a status renders the menu again while it is open
  element.querySelector('[data-palette="effects"]:not(.palette)')?.addEventListener("click", () => keepOnScreen(palette));
}

export function registerStatusNames() {
  Hooks.on("renderTokenHUD", onRenderHUD);
}
