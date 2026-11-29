"use strict";

const arrayBase = 0x1000;
const wordBytes = 4;
const lineBytes = 16;
const loadCount = 8;
const l1Slots = 2;
const addresses = Array.from({ length: loadCount }, (_, index) => arrayBase + wordBytes * index);
const lineBase = (address) => address - address % lineBytes;
const memoryBlocks = [...new Set(addresses.map(lineBase))];
const hex = (address) => `0x${address.toString(16).toUpperCase()}`;
const range = (start) => `${hex(start)}–${hex(start + lineBytes - 1)}`;

function simulateL1() {
  const resident = [];
  return addresses.map((address, index) => {
    const line = lineBase(address);
    const hit = resident.includes(line);
    // Both lines of this exercise fit in L1.
    if (!hit) resident.push(line);
    return { index, address, line, hit, resident: [...resident] };
  });
}

function loadLabel(index) {
  return `LOAD a[${index}]`;
}

function setupLineLesson() {
  const byId = (id) => document.getElementById(id);
  const key = "cache-lab:lines:v1";
  const bank = byId("line-cards");
  const form = byId("line-prediction");
  const predictions = byId("line-predictions");
  const fetchInput = byId("predicted-fetches");
  const next = byId("line-next");
  const play = byId("line-play");
  const steps = simulateL1();
  let draft = {};
  let drag;
  let position = 0;
  let timer;

  function reportStorageUnavailable() {
    byId("line-draft-note").textContent = "Your prediction is kept while this page is open.";
  }

  try {
    draft = JSON.parse(localStorage.getItem(key)) ?? {};
  } catch {
    reportStorageUnavailable();
  }

  const trace = addresses.map((_, row) => {
    const prediction = draft.trace?.[row];
    if (!Number.isInteger(prediction?.index) || !addresses[prediction.index]) return { index: null, outcome: "miss" };
    return {
      index: prediction.index,
      outcome: prediction.outcome === "hit" ? "hit" : "miss",
    };
  });
  fetchInput.value = draft.fetches ?? "";
  let locked = Boolean(draft.locked) && trace.every((row) => row.index !== null) && fetchInput.checkValidity();

  function stopPlaying() {
    window.clearInterval(timer);
    timer = undefined;
    play.textContent = "Play";
  }

  const flow = setupLessonSteps((step) => {
    if (step === "watch") byId("lesson-video").pause();
    if (step === "verify") stopPlaying();
  });

  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({ trace, fetches: fetchInput.value, locked }));
    } catch {
      reportStorageUnavailable();
    }
  }

  bank.innerHTML = addresses.map((address, index) =>
    `<button type="button" class="trace-card" data-load="${index}" draggable="true">a[${index}]<small>${hex(address)}</small></button>`
  ).join("");
  predictions.innerHTML = trace.map((_, index) => `
    <tr data-row="${index}">
      <th scope="row">${index + 1}</th>
      <td><button type="button" class="trace-slot" data-address-slot></button></td>
      <td>
        <div class="locality-choices line-outcome" role="group" aria-label="Predicted L1 result for load ${index + 1}">
          <label><input type="radio" name="line-outcome-${index}" value="hit"><span>Hit</span></label>
          <label><input type="radio" name="line-outcome-${index}" value="miss"><span>Miss</span></label>
        </div>
      </td>
    </tr>`
  ).join("");

  const rows = [...predictions.rows];
  const slotFor = (row) => row.querySelector("[data-address-slot]");
  const feedback = byId("line-feedback");

  function renderPrediction() {
    rows.forEach((row, i) => {
      const prediction = trace[i];
      const slot = slotFor(row);
      const filled = prediction.index !== null;
      slot.innerHTML = filled ? `${loadLabel(prediction.index)}<small>${hex(addresses[prediction.index])}</small>` : "Drop a load";
      slot.toggleAttribute("data-address", filled);
      slot.draggable = filled && !locked;
      slot.disabled = !filled || locked;
      slot.setAttribute("aria-label", filled && !locked ? `Clear load ${i + 1}` : `Load ${i + 1}: ${slot.textContent}`);
      for (const choice of row.querySelectorAll('input[type="radio"]')) {
        choice.checked = choice.value === prediction.outcome;
        choice.disabled = !filled || locked;
      }
    });
    bank.hidden = locked;
    fetchInput.readOnly = locked;
    if (locked) byId("line-draft-note").textContent = "Your original prediction is read-only.";
  }

  function updatePrediction() {
    feedback.hidden = true;
    renderPrediction();
    save();
  }

  bank.addEventListener("click", (event) => {
    const card = event.target.closest("[data-load]");
    const row = trace.findIndex((entry) => entry.index === null);
    if (locked || !card || row === -1) return;
    trace[row] = { index: Number(card.dataset.load), outcome: "miss" };
    updatePrediction();
  });

  predictions.addEventListener("click", (event) => {
    const slot = event.target.closest("[data-address-slot]");
    if (locked || !slot) return;
    trace[Number(slot.closest("tr").dataset.row)] = { index: null, outcome: "miss" };
    updatePrediction();
  });

  predictions.addEventListener("change", (event) => {
    if (locked || !event.target.matches('input[type="radio"]')) return;
    const row = Number(event.target.closest("tr").dataset.row);
    trace[row].outcome = event.target.value;
    feedback.hidden = true;
    save();
  });

  form.addEventListener("dragstart", (event) => {
    if (locked) return;
    const card = event.target.closest("[data-load]");
    const slot = event.target.closest("[data-address-slot]");
    if (!card && !slot) return;
    const row = card ? null : Number(slot.closest("tr").dataset.row);
    drag = { row, index: card ? Number(card.dataset.load) : trace[row].index };
    event.dataTransfer.setData("text/plain", loadLabel(drag.index));
    event.dataTransfer.effectAllowed = card ? "copy" : "move";
  });

  predictions.addEventListener("dragover", (event) => {
    const row = event.target.closest("[data-row]");
    if (!drag || locked || !row) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = drag.row === null ? "copy" : "move";
    row.dataset.drop = "";
  });
  predictions.addEventListener("dragleave", (event) => {
    const row = event.target.closest("[data-row]");
    if (row && !row.contains(event.relatedTarget)) delete row.dataset.drop;
  });
  predictions.addEventListener("drop", (event) => {
    const row = event.target.closest("[data-row]");
    if (!drag || locked || !row) return;
    event.preventDefault();
    const destination = Number(row.dataset.row);
    if (drag.row === null) trace[destination] = { index: drag.index, outcome: "miss" };
    else [trace[drag.row], trace[destination]] = [trace[destination], trace[drag.row]];
    delete row.dataset.drop;
    updatePrediction();
  });
  form.addEventListener("dragend", () => {
    drag = undefined;
    for (const row of rows) delete row.dataset.drop;
  });

  fetchInput.addEventListener("input", save);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const missing = trace.findIndex((row) => row.index === null);
    if (missing !== -1) {
      feedback.textContent = "Place a load in each row.";
      feedback.hidden = false;
      bank.querySelector("button").focus();
      return;
    }
    if (!fetchInput.checkValidity()) return;
    locked = true;
    drag = undefined;
    renderPrediction();
    save();
    flow.next("verify");
  });

  function renderLine(line, active, state) {
    if (line === undefined) return '<div class="lines-device-row"><p>Empty slot</p></div>';
    const first = (line - arrayBase) / wordBytes;
    const cells = addresses.slice(first, first + lineBytes / wordBytes).map((address, i) =>
      `<span${address === active?.address ? " data-requested" : ""}>a[${first + i}]</span>`
    ).join("");
    const highlight = state && line === active?.line ? ` data-state="${state}"` : "";
    return `<div class="lines-device-row"${highlight}><p>${range(line)}</p><div class="lines-device-cells">${cells}</div></div>`;
  }

  function traceCell(index, outcome) {
    return `${loadLabel(index)} · ${outcome}<small class="line-compare-address">${hex(addresses[index])}</small>`;
  }

  function renderSimulation() {
    const completed = steps.slice(0, position);
    const latest = completed.at(-1);
    const hits = completed.filter((step) => step.hit).length;
    const fetches = completed.length - hits;
    const finished = position === steps.length;
    byId("line-load-count").textContent = position;
    byId("line-hit-count").textContent = hits;
    byId("line-fetch-count").textContent = fetches;
    byId("line-progress").textContent = `${position} of ${steps.length} loads`;

    let status = "L1 is empty. Choose Next load to begin.";
    if (latest) {
      const label = `i = ${latest.index} · ${loadLabel(latest.index)} at ${hex(latest.address)}`;
      status = latest.hit
        ? `${label} hits in L1. No line is fetched from memory.`
        : `${label} misses in L1. Memory supplies the whole line ${range(latest.line)}.`;
    }
    byId("line-status").textContent = status;
    const cache = latest?.resident ?? [];
    byId("l1-lines").innerHTML = Array.from({ length: l1Slots }, (_, index) =>
      renderLine(cache[index], latest, latest?.hit ? "hit" : "fetch")
    ).join("");
    byId("memory-lines").innerHTML = memoryBlocks.map((line) =>
      renderLine(line, latest?.hit ? null : latest, "fetch")
    ).join("");
    byId("line-recorded").innerHTML = completed.map((step, index) => {
      const prediction = trace[index];
      const predicted = prediction.index === null ? "—" : traceCell(prediction.index, prediction.outcome);
      return `<tr><th scope="row">${index + 1}</th><td>${predicted}</td><td>${traceCell(step.index, step.hit ? "hit" : "miss")}</td></tr>`;
    }).join("");

    const result = byId("line-result");
    result.hidden = !finished;
    if (finished) {
      stopPlaying();
      result.textContent = `You predicted ${fetchInput.value} memory line fetches. The simulator made ${fetches} for ${steps.length} loads.`;
    }
    next.disabled = finished;
    play.disabled = finished;
  }

  function advance() {
    if (position >= steps.length) return;
    position++;
    renderSimulation();
  }

  byId("next-predict").addEventListener("click", () => flow.next("predict"));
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
  byId("line-reset").addEventListener("click", () => {
    stopPlaying();
    position = 0;
    renderSimulation();
  });

  renderPrediction();
  renderSimulation();
}

if (typeof document !== "undefined") setupLineLesson();
