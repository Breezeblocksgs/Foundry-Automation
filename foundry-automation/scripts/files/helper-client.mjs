import { hmac } from "./sha256.mjs";

export const CHANNEL = "foundry-automation-files";
const POLL_MS = 250;
const PING_TIMEOUT = 3000;
const ACTION_TIMEOUT = 120_000;

/** A failure with a code that has a text in the language files. */
export class HelperError extends Error {
  constructor(code) {
    super(`Files helper: ${code}`);
    this.code = code;
  }
}

const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");

/**
 * Talks to the helper program through files: requests go up with Foundry's upload and replies are read back.
 * @param {object} io
 * @param {() => string} io.getKey - pairing key saved in this browser
 * @param {(folder: string, file: File) => Promise<object>} io.upload
 * @param {(path: string) => Promise<object|null>} io.read - parsed JSON, or null if the file isn't there
 * @param {(ms: number) => Promise<void>} [io.wait]
 */
export function createHelperClient({ getKey, upload, read, wait = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  let session = null;

  async function send(action, args, timeout) {
    const id = randomId();
    const payload = JSON.stringify({ action, ...args });
    const body = JSON.stringify({ session, payload, mac: hmac(getKey(), `${id}\n${session}\n${payload}`) });
    const sent = await upload(`${CHANNEL}/requests`, new File([body], `${id}.json`, { type: "application/json" }));
    if (!sent?.path) throw new HelperError("upload");
    for (let waited = 0; waited < timeout; waited += POLL_MS) {
      await wait(POLL_MS);
      const reply = await read(`${CHANNEL}/replies/${id}.json`);
      if (reply) return reply;
    }
    throw new HelperError("offline");
  }

  async function request(action, args = {}, timeout = ACTION_TIMEOUT) {
    if (!getKey()) throw new HelperError("unpaired");
    for (let attempt = 0; ; attempt++) {
      if (!session) {
        session = (await read(`${CHANNEL}/status.json`))?.session ?? null;
        if (!session) throw new HelperError("absent");
      }
      const reply = await send(action, args, timeout);
      if (reply.ok) return reply;
      if (reply.error !== "session" || attempt) throw new HelperError(reply.error);
      session = null; // the helper was restarted
    }
  }

  return {
    request,
    /** @returns {Promise<string>} "ready", or the code of what is wrong */
    async check() {
      session = null;
      try {
        await request("ping", {}, PING_TIMEOUT);
        return "ready";
      } catch (error) {
        if (error instanceof HelperError) return error.code;
        throw error;
      }
    }
  };
}
