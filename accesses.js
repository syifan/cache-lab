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

function setupDrafts() {
  const form = document.getElementById("trace-form");
  const simulator = document.getElementById("access-sim");
  const locked = document.getElementById("sim-locked");
  const fields = ["trace-a", "trace-b", "locality-answer"].map((id) => document.getElementById(id));
  const [traceA, traceB] = fields;
  const key = "cache-lab:accesses:v1";
  let opened = false;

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
      const answers = fields.map((field) => field.value);
      localStorage.setItem(key, JSON.stringify({ answers, opened }));
    } catch {
      reportStorageUnavailable();
    }
  }

  try {
    const draft = JSON.parse(localStorage.getItem(key));
    if (draft?.answers && Array.isArray(draft.answers)) {
      fields.forEach((field, index) => { field.value = draft.answers[index] ?? ""; });
      if (draft.opened && traceA.value.trim() && traceB.value.trim()) showSimulator();
    }
  } catch {
    reportStorageUnavailable();
  }

  for (const field of fields) {
    field.addEventListener("input", () => {
      field.setCustomValidity("");
      save();
    });
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const blank = [traceA, traceB].find((field) => !field.value.trim());
    if (blank) {
      blank.setCustomValidity("Write your predicted trace first.");
      blank.reportValidity();
      return;
    }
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
      `<tr><td>${index + 1}</td><td>${op.iteration}</td><td>${op.kind.toUpperCase()}</td><td><code>${op.array}[${op.index}]</code></td><td>${op.value}</td></tr>`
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
