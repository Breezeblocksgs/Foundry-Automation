/** Writes each status effect's name next to its icon. The name works like the icon: click to toggle, right-click to overlay. */
function onRenderHUD(_hud, element) {
  for (const icon of element.querySelectorAll(".status-effects > img.effect-control")) {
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
}

export function registerStatusNames() {
  Hooks.on("renderTokenHUD", onRenderHUD);
}
