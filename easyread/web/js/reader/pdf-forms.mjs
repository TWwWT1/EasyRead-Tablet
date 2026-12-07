const fieldActions = new Set(["Keystroke", "Validate", "Format", "Calculate"]);
// Date.parse normalizes e.g. February 31 into March. Respect the PDF's declared
// field order and leave non-numeric/custom formats to the document's own rules.
function impossibleCalendarDate(format, value) {
  if (!format || typeof value !== "string") return false;
  const order = format.toLowerCase().split(/[/ .-]+/);
  const match = /^(\d{1,4})([/ .-])(\d{1,4})\2(\d{1,4})$/.exec(value.trim());
  if (!match || order.length !== 3 || !order.every((t) => /^(?:dd?|mm?|yyyy|yy)$/.test(t))) return false;
  const values = [match[1], match[3], match[4]].map(Number);
  const parts = Object.fromEntries(order.map((token, i) => [token[0], values[i]]));
  if (parts.d == null || parts.m == null || parts.y == null) return false;
  const year = parts.y < 100 ? 2000 + parts.y : parts.y;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return parts.m < 1 || parts.m > 12 || parts.d < 1 || parts.d > days[parts.m - 1];
}

export async function formEvents(pdf, fields, notify, onFailure) {
  if (!fields?.size) return null;
  const objects = new Map(),
    ids = new Set();
  const dateFormats = new Map(),
    acceptedDates = new Map();
  let hasRules = false;
  for (const [name, widgets] of fields) {
    objects.set(
      name,
      widgets.map((widget) => {
        ids.add(widget.id);
        const actions = new Map([...(widget.actions || [])].filter(([key]) => fieldActions.has(key)));
        // PDF.js folds simple date/time Keystroke actions into Format for an HTML picker.
        // This reader uses the document's text field, so validation must run at commit again.
        if (widget.hasDatetimeHTML && actions.has("Format")) {
          if (widget.datetimeFormat) {
            dateFormats.set(widget.id, widget.datetimeFormat);
            const initial = widget.value;
            if (
              typeof initial === "string" &&
              /^\d{1,4}[/ .-]\d{1,4}[/ .-]\d{1,4}$/.test(initial) &&
              !impossibleCalendarDate(widget.datetimeFormat, initial)
            )
              acceptedDates.set(widget.id, initial);
          }
          const steps = actions.get("Format");
          const keys = steps.filter((s) => /^AF(?:Date|Time)_Keystroke(?:Ex)?\(/.test(s));
          if (keys.length) {
            actions.set("Keystroke", keys);
            actions.set(
              "Format",
              steps.filter((s) => !keys.includes(s)),
            );
          }
        }
        if (actions.size) hasRules = true;
        return { ...widget, hasDatetimeHTML: false, actions };
      }),
    );
  }
  if (!hasRules) return null;
  const calculationOrder = await pdf.getCalculationOrderIds();
  const worker = new Worker(new URL("./pdf-sandbox-worker.mjs", import.meta.url), { type: "module" });
  let serial = 0,
    timer,
    closed = false,
    busy = false;
  const queue = [];
  const stop = () => {
    closed = true;
    clearTimeout(timer);
    queue.length = 0;
    worker.terminate();
  };
  window.addEventListener("pagehide", stop, { once: true });
  let ready, failed;
  const initialized = new Promise((resolve, reject) => {
    ready = resolve;
    failed = reject;
  });
  function fail(message) {
    if (closed) return;
    stop();
    failed(new Error(message));
    notify(message);
    onFailure();
  }
  function run(message) {
    busy = true;
    const id = ++serial;
    clearTimeout(timer);
    timer = setTimeout(() => fail("PDF form validation timed out"), message.init ? 12000 : 3000);
    worker.postMessage({ ...message, serial: id });
  }
  worker.onerror = (event) => fail(event.message || "PDF form validation failed");
  worker.onmessage = ({ data }) => {
    if (closed) return;
    if (data.error) {
      fail(data.error);
      return;
    }
    if (data.alert) notify(data.alert);
    if (data.update) {
      const { id, siblings, ...detail } = data.update;
      if (ids.has(id))
        for (const key of [id, ...(Array.isArray(siblings) ? siblings : [])]) {
          if (!ids.has(key)) continue;
          const change = {};
          for (const prop of ["value", "formattedValue", "selRange", "indices", "focus"])
            if (Object.hasOwn(detail, prop)) change[prop] = detail[prop];
          if (dateFormats.has(key) && typeof change.formattedValue === "string")
            acceptedDates.set(key, change.formattedValue);
          const elements = document.querySelectorAll('[data-element-id="' + CSS.escape(key) + '"]');
          for (const el of elements)
            el.dispatchEvent(new CustomEvent("updatefromsandbox", { detail: change }));
          if (!elements.length) {
            const stored = {};
            for (const prop of ["value", "formattedValue", "indices"])
              if (Object.hasOwn(change, prop)) stored[prop] = change[prop];
            if (Object.keys(stored).length) pdf.annotationStorage.setValue(key, stored);
          }
        }
    }
    if (data.done === serial) {
      clearTimeout(timer);
      busy = false;
      ready();
      if (queue.length) run(queue.shift());
    }
  };
  run({
    init: {
      objects,
      calculationOrder,
      appInfo: { platform: navigator.platform, language: navigator.language },
      docInfo: { numPages: pdf.numPages, actions: null },
    },
  });
  await initialized;
  return {
    dispatch(type, { detail }) {
      if (
        closed ||
        type !== "dispatcheventinsandbox" ||
        !detail ||
        !ids.has(detail.id) ||
        !fieldActions.has(detail.name)
      )
        return;
      let event = detail;
      const format = dateFormats.get(detail.id);
      if (detail.name === "Keystroke" && detail.willCommit && impossibleCalendarDate(format, detail.value)) {
        notify("Invalid date (" + format + ")");
        event = { ...detail, value: acceptedDates.get(detail.id) || "" };
      }
      const message = { event };
      if (queue.length >= 512) {
        fail("PDF form validation queue is full");
        return;
      }
      if (busy) queue.push(message);
      else run(message);
    },
  };
}
