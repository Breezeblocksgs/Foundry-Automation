import { I18N } from "../constants.mjs";

const L = (key, data) => game.i18n.format(`${I18N}.AreaTargets.${key}`, data);

/** Lists the valid tokens to tick, up to the activity's amount. Resolves to the chosen ones; closing it chooses none. */
export async function chooseTargets(activity, { limit, special }, targets) {
  const esc = foundry.utils.escapeHTML;
  // With more creatures than allowed the user picks from scratch; otherwise they only leave some out.
  const preselect = targets.filter(target => !target.isOrigin).length <= limit;
  const rows = targets.map(({ token, isOrigin }) => `
    <label class="checkbox" data-token="${token.id}">
      <input type="checkbox" value="${token.id}" ${preselect && !isOrigin ? "checked" : ""}>
      <img src="${esc(token.texture.src ?? "")}" alt="">
      <span>${esc(token.name)}</span>
    </label>`).join("");
  const hint = Number.isFinite(limit) ? L("ChooseUpTo", { count: limit }) : L("Choose");
  const checked = form => [...form.querySelectorAll("input:checked")].map(input => input.value);
  let highlighted = null;
  const highlight = (event, id) => {
    highlighted?._onHoverOut(event);
    highlighted = id ? canvas.tokens.get(id) : null;
    highlighted?._onHoverIn(event, { hoverOutOthers: true });
  };

  const ids = await foundry.applications.api.DialogV2.prompt({
    window: { title: activity.item.name, icon: "fa-solid fa-bullseye" },
    classes: ["foundry-automation-targets"],
    content: `<p>${esc(hint)}</p>${special ? `<p><strong>${esc(special)}</strong></p>` : ""}<div class="targets">${rows}</div>`,
    ok: { label: L("Confirm"), callback: (_event, button) => checked(button.form) },
    render: (_event, dialog) => {
      const list = dialog.element.querySelector(".targets");
      const sync = () => {
        const full = checked(list).length >= limit;
        for (const input of list.querySelectorAll("input")) input.disabled = full && !input.checked;
      };
      list.addEventListener("change", sync);
      // Tells apart creatures with the same name, by mouse and by keyboard.
      for (const row of list.children) {
        for (const type of ["pointerenter", "focusin"]) row.addEventListener(type, event => highlight(event, row.dataset.token));
        for (const type of ["pointerleave", "focusout"]) row.addEventListener(type, event => highlight(event, null));
      }
      sync();
    }
  });
  highlight(new PointerEvent("pointerleave"), null);
  return targets.map(({ token }) => token).filter(token => ids?.includes(token.id));
}
