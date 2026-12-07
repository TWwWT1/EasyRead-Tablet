/* PDF.js executes field scripts inside QuickJS. Keep the interpreter off the reader's UI thread. */
import { QuickJSSandbox } from "/web/vendor/pdfjs-6.5.438/pdf.sandbox.min.mjs";
const events = new EventTarget();
events.addEventListener("updatefromsandbox", (event) => postMessage({ update: event.detail }));
self.window = {
  URL,
  CustomEvent,
  console,
  dispatchEvent: events.dispatchEvent.bind(events),
  alert: (message) => postMessage({ alert: String(message).slice(0, 800) }),
  confirm: () => false,
  prompt: () => null,
  // Form validation and formatting complete as part of the committing event.
  setTimeout: () => 0,
  clearTimeout() {},
  setInterval: () => 0,
  clearInterval() {},
};
let sandbox;
self.onmessage = async ({ data }) => {
  try {
    if (data.init) {
      sandbox = await QuickJSSandbox("/web/vendor/pdfjs-6.5.438/wasm/");
      sandbox.create(data.init);
    } else sandbox.dispatchEvent(data.event);
    postMessage({ done: data.serial });
  } catch (e) {
    postMessage({ error: String(e.message || e) });
  }
};
