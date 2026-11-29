"use strict";

const sourceValues = [7, 11, 5, 9];
const sourceIndices = { a: [0, 1, 2, 3], b: [0, 0, 0, 0] };

function getMemoryOperations(program) {
  return sourceIndices[program].flatMap((sourceIndex, iteration) => {
    const value = sourceValues[sourceIndex];
    return [
      { kind: "load", array: "a", index: sourceIndex, iteration, value },
      { kind: "store", array: "b", index: iteration, iteration, value },
    ];
  });
}

const baseAddresses = { a: 0x1000, b: 0x2000 };
const traceSize = 2 * sourceValues.length;

function memoryAddress(array, index) {
  return `0x${(baseAddresses[array] + 4 * index).toString(16).toUpperCase()}`;
}

const traceCards = Object.fromEntries(["load", "store"].flatMap((kind) =>
  ["a", "b"].flatMap((array) => sourceValues.map((_, index) => {
    const element = `${array}[${index}]`;
    return [`${kind} ${element}`, { kind, element, address: memoryAddress(array, index) }];
  }))
));

function normaliseTrace(saved) {
  const cards = Array.isArray(saved) ? saved : [];
  return Array.from({ length: traceSize }, (_, index) => {
    const card = cards[index];
    return typeof card === "string" && Object.hasOwn(traceCards, card) ? card : null;
  });
}

function buildTraceEditor(editor, trace, onChange) {
  editor.innerHTML = ["load", "store"].map((kind) => {
    const buttons = Object.entries(traceCards)
      .filter(([, card]) => card.kind === kind)
      .map(([key, { element, address }]) => `
        <button type="button" class="trace-card" draggable="true" data-operation="${key}" aria-label="Add ${kind} ${element} at ${address}">${element}<small>${address}</small></button>
      `).join("");
    return `<p class="trace-kind">${kind === "load" ? "Load" : "Store"}</p><div class="trace-palette">${buttons}</div>`;
  }).join("") + `
    <p class="trace-prediction" role="status"></p>
    <div class="trace-slots">${trace.map((_, index) => `<button type="button" class="trace-slot" data-slot="${index}"></button>`).join("")}</div>`;

  const slots = [...editor.querySelectorAll(".trace-slot")];
  const status = editor.querySelector(".trace-prediction");
  let drag;

  function render() {
    status.textContent = `Predicted trace · ${trace.filter(Boolean).length} of ${traceSize}`;
    slots.forEach((slot, index) => {
      const card = traceCards[trace[index]];
      const label = card ? `${card.kind.toUpperCase()} ${card.element}` : "Empty";
      slot.innerHTML = `<span>${index + 1}</span>${label}`;
      slot.setAttribute("aria-label", card ? `Step ${index + 1}: ${label}. Clear slot` : `Step ${index + 1}: empty`);
      slot.draggable = Boolean(card);
      if (card) slot.dataset.kind = card.kind;
      else delete slot.dataset.kind;
    });
  }

  function update() {
    render();
    onChange();
  }

  editor.addEventListener("click", (event) => {
    const card = event.target.closest("[data-operation]");
    const slot = event.target.closest("[data-slot]");
    if (card) {
      const open = trace.indexOf(null);
      if (open === -1) {
        status.textContent = "Trace is full. Clear a slot to add another card.";
        return;
      }
      trace[open] = card.dataset.operation;
    } else if (slot && trace[Number(slot.dataset.slot)]) {
      trace[Number(slot.dataset.slot)] = null;
    } else {
      return;
    }
    update();
  });

  editor.addEventListener("dragstart", (event) => {
    const card = event.target.closest("[data-operation]");
    const slot = event.target.closest("[data-slot]");
    const source = slot ? Number(slot.dataset.slot) : null;
    const operation = card?.dataset.operation ?? trace[source];
    if (!operation) return;
    drag = { source, operation };
    event.dataTransfer.effectAllowed = source === null ? "copy" : "move";
    event.dataTransfer.setData("text/plain", operation);
  });

  editor.addEventListener("dragover", (event) => {
    const slot = event.target.closest("[data-slot]");
    if (!drag || !slot) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = drag.source === null ? "copy" : "move";
    slot.dataset.over = "";
  });

  editor.addEventListener("dragleave", (event) => {
    const slot = event.target.closest("[data-slot]");
    if (slot && !slot.contains(event.relatedTarget)) delete slot.dataset.over;
  });

  editor.addEventListener("drop", (event) => {
    const slot = event.target.closest("[data-slot]");
    if (!drag || !slot) return;
    event.preventDefault();
    const target = Number(slot.dataset.slot);
    if (drag.source !== null) trace[drag.source] = trace[target];
    trace[target] = drag.operation;
    delete slot.dataset.over;
    update();
  });

  editor.addEventListener("dragend", () => {
    drag = undefined;
    for (const slot of slots) delete slot.dataset.over;
  });

  render();
  return slots;
}

function setupDrafts() {
  const form = document.getElementById("trace-form");
  const simulator = document.getElementById("access-sim");
  const locked = document.getElementById("sim-locked");
  const answer = document.getElementById("locality-answer");
  const feedback = document.getElementById("trace-feedback");
  const key = "cache-lab:accesses:v2";
  const traces = {};
  let opened = false;
  let draft;

  function showSimulator() {
    simulator.hidden = false;
    locked.hidden = true;
    opened = true;
  }

  function reportStorageUnavailable() {
    document.getElementById("draft-note").textContent = "Drafts are kept while this page is open.";
  }

  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({ traces, explanation: answer.value, opened }));
    } catch {
      reportStorageUnavailable();
    }
  }

  try {
    draft = JSON.parse(localStorage.getItem(key));
    if (!draft) {
      const previous = JSON.parse(localStorage.getItem("cache-lab:accesses:v1"));
      if (Array.isArray(previous?.answers)) {
        const parse = (text) => [...String(text ?? "").matchAll(/\b(load\s+[ab]\[\d\]|store\s+[ab]\[\d\])/gi)]
          .map(([card]) => card.toLowerCase().replace(/\s+/, " "));
        const [oldA, oldB, explanation] = previous.answers;
        draft = { traces: { a: parse(oldA), b: parse(oldB) }, explanation, opened: previous.opened };
      }
    }
  } catch {
    reportStorageUnavailable();
  }

  answer.value = draft?.explanation ?? "";
  const slots = {};
  for (const program of ["a", "b"]) {
    traces[program] = normaliseTrace(draft?.traces?.[program]);
    slots[program] = buildTraceEditor(document.getElementById(`trace-${program}`), traces[program], () => {
      feedback.hidden = true;
      save();
    });
  }
  const firstIncomplete = () => ["a", "b"].find((program) => traces[program].includes(null));
  if (draft?.opened && !firstIncomplete()) showSimulator();

  answer.addEventListener("input", save);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const incomplete = firstIncomplete();
    if (incomplete) {
      feedback.hidden = false;
      feedback.textContent = `Fill all eight trace slots for Program ${incomplete.toUpperCase()} first.`;
      slots[incomplete][traces[incomplete].indexOf(null)].focus();
      return;
    }
    feedback.hidden = true;
    showSimulator();
    save();
    document.getElementById("verify").scrollIntoView({ block: "start" });
    document.getElementById("verify-title").focus({ preventScroll: true });
  });
}

function setupStepper() {
  const byId = (id) => document.getElementById(id);
  const program = byId("program-select");
  const play = byId("access-play");
  const next = byId("access-next");
  const history = byId("access-events");
  const loadExpression = byId("read-expression");
  const storeExpression = byId("write-expression");
  const positions = { a: 0, b: 0 };
  let timer;

  function stopPlaying() {
    window.clearInterval(timer);
    timer = undefined;
    play.textContent = "Play";
  }

  function renderCells(target, name, values, current) {
    const activeIndex = current?.array === name ? current.index : -1;
    target.innerHTML = values.map((value, index) => {
      const active = index === activeIndex ? ` data-active="${current.kind}"` : "";
      return `<li${active}><span class="cell-name">${name}[${index}]</span><span class="cell-value">${value ?? "–"}</span></li>`;
    }).join("");
  }

  function render() {
    const selected = program.value;
    const operations = getMemoryOperations(selected);
    const completed = operations.slice(0, positions[selected]);
    const current = completed.at(-1);
    const output = Array(4).fill(null);
    for (const op of completed) {
      if (op.kind === "store") output[op.index] = op.value;
    }

    loadExpression.textContent = selected === "a" ? "a[i]" : "a[0]";
    loadExpression.dataset.active = current?.kind === "load" ? "load" : "";
    storeExpression.dataset.active = current?.kind === "store" ? "store" : "";
    renderCells(byId("source-cells"), "a", sourceValues, current);
    renderCells(byId("target-cells"), "b", output, current);

    let status = "Ready. Choose Next access to begin.";
    if (current) {
      const element = `${current.array}[${current.index}]`;
      status = current.kind === "load"
        ? `i = ${current.iteration}. Load ${element} and read the value ${current.value}.`
        : `i = ${current.iteration}. Store the value ${current.value} in ${element}.`;
    }
    byId("access-status").textContent = status;
    byId("access-progress").textContent = `${completed.length} of ${operations.length} accesses`;
    history.innerHTML = completed.map((op, index) =>
      `<tr><td>${index + 1}</td><td>${op.iteration}</td><td>${op.kind.toUpperCase()}</td><td><code>${op.array}[${op.index}]</code></td><td><code>${memoryAddress(op.array, op.index)}</code></td><td>${op.value}</td></tr>`
    ).join("");

    const finished = completed.length === operations.length;
    if (finished) stopPlaying();
    next.disabled = finished;
    play.disabled = finished;
  }

  function advance() {
    positions[program.value]++;
    render();
  }

  program.addEventListener("change", () => {
    stopPlaying();
    render();
  });
  next.addEventListener("click", () => {
    stopPlaying();
    advance();
  });
  play.addEventListener("click", () => {
    if (timer !== undefined) {
      stopPlaying();
      return;
    }
    play.textContent = "Pause";
    timer = window.setInterval(advance, 850);
    advance();
  });
  byId("access-reset").addEventListener("click", () => {
    stopPlaying();
    positions[program.value] = 0;
    render();
  });
  render();
}

if (typeof document !== "undefined") {
  setupDrafts();
  setupStepper();
}
