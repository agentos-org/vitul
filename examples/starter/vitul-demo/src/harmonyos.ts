// The ArkWeb host transfers a private MessagePort to the bundled top-level page.
type Frame = { event: string; data: unknown };
type Reply = { value?: unknown; error?: string; frame?: Frame };
type Pending = { receive: (reply: Reply) => void; reject: (error: Error) => void };

export const isHarmonyOS = window.top === window && location.origin === "https://vitul.invalid";

let port: MessagePort | undefined;
let closed = false;
let nextId = 0;
const calls = new Map<number, Pending>();
let connect: (value: MessagePort | null) => void;
const ready = new Promise<MessagePort | null>((resolve) => { connect = resolve; });

function disconnect() {
  closed = true;
  connect(null);
  port?.close();
  for (const call of calls.values()) call.reject(new Error("HarmonyOS bridge closed."));
  calls.clear();
}

if (isHarmonyOS) {
  window.addEventListener("message", (event) => {
    if (closed || (event.source && event.source !== window)) return;
    if (port || event.data !== "vitul:harmonyos" || !event.ports[0]) return;
    port = event.ports[0];
    port.onmessage = ({ data }) => {
      try {
        const { id, response } = JSON.parse(data) as { id: number; response: Reply };
        calls.get(id)?.receive(response);
      } catch {
        disconnect();
      }
    };
    port.onmessageerror = disconnect;
    connect(port);
  });
  window.addEventListener("pagehide", disconnect);
}

export async function invokeHarmonyOS<T>(
  method: string,
  payload: Record<string, unknown> = {},
  onFrame?: (frame: Frame) => boolean,
): Promise<T> {
  if (!isHarmonyOS) throw new Error("HarmonyOS host unavailable.");
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const channel = await Promise.race([
    ready,
    new Promise<never>((_, reject) => {
      timeout = setTimeout(() => reject(new Error("HarmonyOS bridge did not connect.")), 10000);
    }),
  ]).finally(() => clearTimeout(timeout));
  if (!channel || closed) throw new Error("HarmonyOS bridge closed.");
  const id = ++nextId;
  return new Promise<T>((resolve, reject) => {
    calls.set(id, {
      reject,
      receive(response) {
        try {
          if (response.error !== undefined) throw new Error(response.error);
          if (response.frame) {
            if (!onFrame) throw new Error("Unexpected OpenTool stream frame.");
            if (!onFrame(response.frame)) return;
          } else if (!("value" in response)) {
            throw new Error("Invalid HarmonyOS response.");
          } else if (onFrame) {
            throw new Error("OpenTool stream ended before a terminal event.");
          }
          resolve(response.value as T);
        } catch (error) {
          reject(error);
        }
        calls.delete(id);
      },
    });
    try {
      channel.postMessage(JSON.stringify({ id, method, payload }));
    } catch (error) {
      calls.delete(id);
      reject(error);
    }
  });
}
