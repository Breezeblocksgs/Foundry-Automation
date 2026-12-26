import { MODULE_ID, I18N } from "../constants.mjs";
import { MOUNT_FLAG, canMount, dismount, mountUp, pairOf, readMount } from "../mount/mount.mjs";
import { addTokenTab } from "./token-tab.mjs";

const BUTTON = `${MODULE_ID}-ride`;
const L = (key, data) => game.i18n.format(`${I18N}.Mount.${key}`, data ?? {});

/** The Mount tab's fields; their flag path names let the token's own form save them. */
function createFields(token, disabled) {
  const { createFormGroup, createCheckboxInput, createNumberInput, createSelectInput } = foundry.applications.fields;
  const mount = readMount(token);
  const field = (create, name, key, config) => createFormGroup({
    label: L(`${key}Label`),
    hint: L(`${key}Hint`),
    input: create({ name: `flags.${MODULE_ID}.${MOUNT_FLAG}.${name}`, value: mount[name], disabled, ...config })
  });
  return [
    field(createCheckboxInput, "enabled", "Enabled"),
    field(createCheckboxInput, "approval", "Approval"),
    field(createNumberInput, "distance", "Distance", { min: 1, step: 1 }),
    field(createNumberInput, "elevation", "Elevation", { step: "any" }),
    field(createSelectInput, "control", "Control", {
      options: [{ value: "rider", label: L("ControlRider") }, { value: "mount", label: L("ControlMount") }]
    })
  ];
}

const addTab = (app, element) => addTokenTab(app, element, {
  tab: `${MODULE_ID}-mount`, icon: "fa-solid fa-horse", label: L("Tab"), fields: createFields(app.token, app.isEditable === false)
});

/* ---------------------------------------- Right-click menu ---------------------------------------- */

/** Of the user's tokens in range: the only one, their own character's, or the one they pick. */
async function chooseRider(riders) {
  const own = riders.find(t => game.user.character && t.actor === game.user.character);
  if (own || riders.length === 1) return own ?? riders[0];
  const select = foundry.applications.fields.createSelectInput({
    name: "rider", options: riders.map(t => ({ value: t.id, label: t.name }))
  });
  const id = await foundry.applications.api.DialogV2.prompt({
    window: { title: L("Mount"), icon: "fa-solid fa-horse" },
    content: foundry.applications.fields.createFormGroup({ label: L("Rider"), input: select }).outerHTML,
    ok: { callback: (_event, button) => button.form.elements.rider.value },
    rejectClose: false
  });
  return riders.find(t => t.id === id);
}

const warnFailed = target => ui.notifications.warn(L("Failed", { target }));

/** A GM mounts at once; a player asks in chat, unless the mount needs no approval. */
async function onMount(mount, riders) {
  const rider = await chooseRider(riders);
  if (!rider) return;
  if (game.user.isGM || !readMount(mount).approval) {
    if (!canMount(rider, mount) || !await mountUp(rider, mount)) warnFailed(rider.name);
    return;
  }
  if (!game.users.activeGM) return void ui.notifications.warn(L("NoGM"));
  await ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker({ token: rider }),
    whisper: game.users.filter(u => u.isGM).map(u => u.id),
    content: `<p>${foundry.utils.escapeHTML(L("Request", { rider: rider.name, mount: mount.name }))}</p>`,
    flags: { [MODULE_ID]: { mountRequest: { rider: rider.uuid, mount: mount.uuid } } }
  });
}

function onRenderHUD(app, element) {
  element.querySelector(`.${BUTTON}`)?.remove();
  const token = app.object?.document;
  if (!token?.isOwner) return;
  const pair = pairOf(token);
  const riders = pair ? [] : token.parent.tokens.filter(t => t.isOwner && canMount(t, token));
  if (!(pair ? pair.rider.isOwner : riders.length)) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = `control-icon ${BUTTON}`;
  button.dataset.tooltip = "";
  button.setAttribute("aria-label", L(pair ? "Dismount" : "Mount"));
  button.innerHTML = `<i class="fa-solid ${pair ? "fa-person-walking" : "fa-horse"}" inert></i>`;
  button.addEventListener("click", async event => {
    event.stopPropagation();
    app.close();
    try {
      await (pair ? dismount(pair.rider, pair.mount) : onMount(token, riders));
    } catch (err) {
      console.error(`${MODULE_ID} |`, err);
      warnFailed((pair?.rider ?? token).name);
    }
  });
  element.querySelector("div.right")?.append(button);
}

/* ---------------------------------------- GM approval ---------------------------------------- */

/** The tokens of a request, if it can still be granted: whoever posted it must own both. */
export function resolveRequest(message, resolveUuid) {
  const { rider: riderUuid, mount: mountUuid } = message.flags[MODULE_ID].mountRequest;
  const [rider, mount] = [riderUuid, mountUuid].map(uuid => typeof uuid === "string" ? resolveUuid(uuid) : null);
  const owned = [rider, mount].every(t => t?.documentName === "Token" && message.author
    && t.testUserPermission(message.author, "OWNER"));
  return owned && canMount(rider, mount) ? { rider, mount } : null;
}

async function answer(message, allow) {
  if (allow) {
    const request = resolveRequest(message, uuid => fromUuidSync(uuid, { strict: false }));
    // Not marked as answered: the GM can allow it again once the tokens are back in range.
    if (!request || !await mountUp(request.rider, request.mount)) return void warnFailed(message.alias);
  }
  await message.setFlag(MODULE_ID, "mountRequest.answer", allow ? "Allowed" : "Denied");
}

function onRenderMessage(message, html) {
  const request = message.flags[MODULE_ID]?.mountRequest;
  const content = request && html.querySelector(".message-content");
  if (!content) return;
  const footer = document.createElement("div");
  footer.className = "foundry-automation-mastery";
  if (["Allowed", "Denied"].includes(request.answer)) footer.textContent = L(request.answer);
  else if (!game.user.isGM) footer.textContent = L("Waiting");
  else {
    for (const [key, allow] of [["Allow", true], ["Deny", false]]) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = L(key);
      button.addEventListener("click", async () => {
        const buttons = footer.querySelectorAll("button");
        buttons.forEach(b => b.disabled = true);
        try {
          await answer(message, allow);
        } catch (err) {
          console.error(`${MODULE_ID} |`, err);
          warnFailed(message.alias);
        } finally {
          buttons.forEach(b => b.disabled = false);
        }
      });
      footer.append(button);
    }
  }
  content.append(footer);
}

export function registerMountUI() {
  Hooks.on("renderTokenConfig", addTab);
  Hooks.on("renderPrototypeTokenConfig", addTab);
  Hooks.on("renderTokenHUD", onRenderHUD);
  Hooks.on("renderChatMessageHTML", onRenderMessage);
}
