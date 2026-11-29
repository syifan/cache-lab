"use strict";

const sourceValues = [7, 11, 5, 9];
const memoryOperations = sourceValues.flatMap((value, iteration) => [
  { kind: "load", array: "a", index: iteration, iteration, value },
  { kind: "store", array: "b", index: iteration, iteration, value },
]);

const baseAddresses = { a: 0x1000, b: 0x2000 };
const traceSize = 12;
const endCard = "end";

function memoryAddress(array, index) {
  return `0x${(baseAddresses[array] + 4 * index).toString(16).toUpperCase()}`;
}

const traceCards = Object.fromEntries(["load", "store"].flatMap((kind) =>
  ["a", "b"].flatMap((array) => sourceValues.map((_, index) => {
    const element = `${array}[${index}]`;
    return [`${kind} ${element}`, { kind, element, address: memoryAddress(array, index), label: `${kind.toUpperCase()} ${element}` }];
  }))
));

traceCards[endCard] = { kind: "end", label: "End of program" };

function normaliseTrace(saved) {
  const cards = Array.isArray(saved) ? saved : [];
  return Array.from({ length: traceSize }, (_, index) => {
    const card = cards[index];
    return typeof card === "string" && Object.hasOwn(traceCards, card) ? card : null;
  });
}

function buildTraceEditor(editor, trace, onChange) {
  const operations = ["load", "store"].map((kind) => {
    const buttons = Object.entries(traceCards)
      .filter(([, card]) => card.kind === kind)
      .map(([key, { element, address }]) => `
        <button type="button" class="trace-card" draggable="true" data-operation="${key}" aria-label="Add ${kind} ${element} at ${address}">${element}<small>${address}</small></button>
      `).join("");
    return `<p class="trace-kind">${kind === "load" ? "Load" : "Store"}</p><div class="trace-palette">${buttons}</div>`;
  }).join("");
  editor.innerHTML = `
    <div class="trace-tools">
      ${operations}
      <button type="button" class="trace-card trace-end" draggable="true" data-operation="end">End of program</button>
    </div>
    <p class="trace-prediction" role="status"></p>
    <div class="trace-slots">${trace.map((_, index) => `<button type="button" class="trace-slot" data-slot="${index}"></button>`).join("")}</div>`;

  const slots = [...editor.querySelectorAll(".trace-slot")];
  const status = editor.querySelector(".trace-prediction");
  let drag;
  let locked = false;

  function render() {
    const accesses = trace.filter((card) => card && card !== endCard).length;
    status.textContent = `Predicted trace · ${accesses} ${accesses === 1 ? "access" : "accesses"}`;
    slots.forEach((slot, index) => {
      const card = traceCards[trace[index]];
      const label = card?.label ?? "Empty";
      slot.innerHTML = `<span>${index + 1}</span>${label}`;
      const action = card && !locked ? ". Clear slot" : "";
      slot.setAttribute("aria-label", `Step ${index + 1}: ${label}${action}`);
      slot.draggable = Boolean(card) && !locked;
      slot.disabled = locked;
      if (card) slot.dataset.kind = card.kind;
      else delete slot.dataset.kind;
    });
  }

  function update() {
    render();
    onChange();
  }

  editor.addEventListener("click", (event) => {
    if (locked) return;
    const card = event.target.closest("[data-operation]");
    const slot = event.target.closest("[data-slot]");
    if (card) {
      const operation = card.dataset.operation;
      const existingEnd = trace.indexOf(endCard);
      if (operation === endCard && existingEnd !== -1) {
        slots[existingEnd].focus();
        return;
      }
      const open = trace.indexOf(null);
      if (open === -1) {
        status.textContent = "Trace is full. Clear a slot to add another card.";
        return;
      }
      trace[open] = operation;
    } else if (slot && trace[Number(slot.dataset.slot)]) {
      trace[Number(slot.dataset.slot)] = null;
    } else {
      return;
    }
    update();
  });

  editor.addEventListener("dragstart", (event) => {
    if (locked) return;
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
    if (drag.source !== null) {
      trace[drag.source] = trace[target];
    } else if (drag.operation === endCard) {
      const existingEnd = trace.indexOf(endCard);
      if (existingEnd !== -1) trace[existingEnd] = trace[target];
    }
    trace[target] = drag.operation;
    delete slot.dataset.over;
    update();
  });

  editor.addEventListener("dragend", () => {
    drag = undefined;
    for (const slot of slots) delete slot.dataset.over;
  });

  render();
  return {
    slots,
    lock() {
      if (locked) return;
      locked = true;
      drag = undefined;
      editor.dataset.locked = "";
      editor.querySelector(".trace-tools").hidden = true;
      render();
    },
  };
}

function traceProblem(trace) {
  const end = trace.indexOf(endCard);
  if (end === -1) return { message: "Place End of program after the last predicted access." };
  const gap = trace.slice(0, end).indexOf(null);
  if (gap !== -1) return { message: "Fill the empty slots before End of program.", slot: gap };
  const extra = trace.findIndex((card, index) => index > end && card);
  if (extra !== -1) return { message: "Clear any cards after End of program.", slot: extra };
  return null;
}

function validateTrace(trace, editor, slots, feedback) {
  const problem = traceProblem(trace);
  feedback.hidden = !problem;
  if (!problem) return true;
  feedback.textContent = problem.message;
  const control = problem.slot === undefined ? editor.querySelector(".trace-end") : slots[problem.slot];
  control.focus();
  return false;
}

function readLessonDraft(key) {
  const current = JSON.parse(localStorage.getItem(key));
  if (current) return current;

  const previous = JSON.parse(localStorage.getItem("cache-lab:accesses:v2"));
  if (previous) return { trace: previous.traces?.a, explanation: previous.explanation };

  const oldest = JSON.parse(localStorage.getItem("cache-lab:accesses:v1"));
  if (!Array.isArray(oldest?.answers)) return {};
  const [text, , explanation] = oldest.answers;
  const trace = [...String(text ?? "").matchAll(/\b(?:load|store)\s+[ab]\[\d\]/gi)]
    .map(([card]) => card.toLowerCase().replace(/\s+/, " "));
  return { trace, explanation };
}

function setupLesson(pauseSimulator) {
  const byId = (id) => document.getElementById(id);
  const steps = ["watch", "predict", "verify", "revise", "explain"];
  const breadcrumbs = [...document.querySelectorAll(".lesson-steps [data-step]")];
  const key = "cache-lab:accesses:v3";
  const predictionEditor = byId("predicted-trace");
  const predictionFeedback = byId("trace-feedback");
  const revisionForm = byId("revised-trace-form");
  const revisedEditor = byId("revised-trace");
  const revisionFeedback = byId("revision-feedback");
  const explain = byId("explain");
  const questions = [...explain.querySelectorAll(".locality-question")];
  let draft = {};

  function reportStorageUnavailable() {
    byId("draft-note").textContent = "Drafts are kept while this page is open.";
  }

  try {
    draft = readLessonDraft(key);
  } catch {
    reportStorageUnavailable();
  }

  const trace = normaliseTrace(draft.trace);
  const revisedTrace = normaliseTrace(draft.revision?.trace);
  let simulationFinished = Boolean(draft.simulationFinished);
  const previouslySubmitted = draft.predictionLocked || draft.opened || steps.indexOf(draft.step) >= 2;
  let predictionLocked = Boolean(previouslySubmitted) && !traceProblem(trace);
  let activeStep = "watch";
  let unlockedThrough = 0;

  const revisionChoice = () => revisionForm.querySelector('input[name="revise-trace"]:checked')?.value ?? "";

  function save() {
    try {
      const responses = Object.fromEntries(questions.map((question) => [
        question.dataset.locality,
        {
          choice: question.querySelector("input:checked")?.value ?? "",
          explanation: question.querySelector("textarea").value,
        },
      ]));
      const revision = { choice: revisionChoice(), trace: revisedTrace };
      localStorage.setItem(key, JSON.stringify({
        predictionLocked, trace, responses, explanation: draft.explanation, simulationFinished, revision,
      }));
    } catch {
      reportStorageUnavailable();
    }
  }

  for (const question of questions) {
    const response = draft.responses?.[question.dataset.locality];
    if (!response) continue;
    for (const choice of question.querySelectorAll("input")) choice.checked = choice.value === response.choice;
    question.querySelector("textarea").value = response.explanation ?? "";
  }
  if (draft.explanation) {
    const previous = byId("previous-locality");
    previous.querySelector("p").textContent = draft.explanation;
    previous.hidden = false;
  }

  const prediction = buildTraceEditor(predictionEditor, trace, () => {
    predictionFeedback.hidden = true;
    save();
  });
  const revision = buildTraceEditor(revisedEditor, revisedTrace, () => {
    revisionFeedback.hidden = true;
    save();
  });

  function renderStep() {
    steps.forEach((step, index) => {
      const isCurrent = step === activeStep;
      byId(step).hidden = !isCurrent;
      const crumb = breadcrumbs[index];
      if (index <= unlockedThrough) crumb.setAttribute("href", `#${step}`);
      else crumb.removeAttribute("href");
      if (isCurrent) crumb.setAttribute("aria-current", "step");
      else crumb.removeAttribute("aria-current");
    });
  }

  function showPrediction() {
    if (!predictionLocked) return;
    prediction.lock();
    byId("prediction-tip").hidden = true;
    byId("prediction-locked").hidden = false;
    const lines = trace.filter(Boolean).map((id, index) => {
      const card = traceCards[id];
      const address = card.address ? ` · ${card.address}` : "";
      return `${index + 1}. ${card.label}${address}`;
    });
    for (const reference of document.querySelectorAll('[data-trace-reference="prediction"]')) {
      reference.textContent = lines.join("\n");
    }
  }

  const recorded = memoryOperations.map((op, index) =>
    `${index + 1}. ${op.kind.toUpperCase()} ${op.array}[${op.index}] · ${memoryAddress(op.array, op.index)}`
  ).join("\n");
  for (const reference of document.querySelectorAll('[data-trace-reference="simulation"]')) {
    reference.textContent = recorded;
  }

  function showStep(step) {
    if (step === activeStep) return;
    if (activeStep === "watch") byId("lesson-video").pause();
    if (activeStep === "verify") pauseSimulator();
    activeStep = step;
    renderStep();
    byId(step).scrollIntoView({ block: "start" });
    byId(`${step}-title`).focus({ preventScroll: true });
  }

  function continueTo(step) {
    const index = steps.indexOf(step);
    if (index !== steps.indexOf(activeStep) + 1) return;
    unlockedThrough = Math.max(unlockedThrough, index);
    showStep(step);
    save();
  }

  function updateRevisionEditor() {
    const choice = revisionChoice();
    byId("revision-editor").hidden = choice !== "yes";
    byId("next-explain").disabled = !choice;
    revisionFeedback.hidden = true;
  }

  function enableRevision() {
    byId("next-revise").disabled = false;
    byId("verify-next-note").hidden = true;
  }

  for (const input of revisionForm.querySelectorAll('input[name="revise-trace"]')) {
    input.checked = input.value === draft.revision?.choice;
    input.addEventListener("change", () => {
      updateRevisionEditor();
      save();
    });
  }
  updateRevisionEditor();
  renderStep();
  showPrediction();
  if (simulationFinished) enableRevision();

  for (const [index, crumb] of breadcrumbs.entries()) {
    crumb.addEventListener("click", (event) => {
      if (index > unlockedThrough) return;
      event.preventDefault();
      showStep(crumb.dataset.step);
    });
  }
  byId("next-predict").addEventListener("click", () => continueTo("predict"));
  byId("trace-form").addEventListener("submit", (event) => {
    event.preventDefault();
    if (activeStep !== "predict") return;
    if (!predictionLocked && !validateTrace(trace, predictionEditor, prediction.slots, predictionFeedback)) return;
    predictionLocked = true;
    showPrediction();
    continueTo("verify");
  });
  byId("next-revise").addEventListener("click", () => {
    if (simulationFinished) continueTo("revise");
  });
  revisionForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const choice = revisionChoice();
    if (activeStep !== "revise" || !choice) return;
    if (choice === "yes" && !validateTrace(revisedTrace, revisedEditor, revision.slots, revisionFeedback)) return;
    continueTo("explain");
  });
  explain.addEventListener("input", save);

  return () => {
    if (simulationFinished) return;
    simulationFinished = true;
    enableRevision();
    save();
  };
}

function setupStepper(onComplete) {
  const byId = (id) => document.getElementById(id);
  const play = byId("access-play");
  const next = byId("access-next");
  const history = byId("access-events");
  const loadExpression = byId("read-expression");
  const storeExpression = byId("write-expression");
  let position = 0;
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
    const completed = memoryOperations.slice(0, position);
    const finished = completed.length === memoryOperations.length;
    const current = completed.at(-1);
    const output = Array(4).fill(null);
    for (const op of completed) {
      if (op.kind === "store") output[op.index] = op.value;
    }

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
    byId("access-status").textContent = finished ? `${status} End of program.` : status;
    byId("access-progress").textContent = `${completed.length} of ${memoryOperations.length} accesses`;
    history.innerHTML = completed.map((op, index) =>
      `<tr><td>${index + 1}</td><td>${op.iteration}</td><td>${op.kind.toUpperCase()}</td><td><code>${op.array}[${op.index}]</code></td><td><code>${memoryAddress(op.array, op.index)}</code></td><td>${op.value}</td></tr>`
    ).join("");

    if (finished) {
      stopPlaying();
      onComplete();
    }
    next.disabled = finished;
    play.disabled = finished;
  }

  function advance() {
    position++;
    render();
  }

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
    position = 0;
    render();
  });
  render();
  return stopPlaying;
}

function setupLessonVideos() {
  const video = document.getElementById("lesson-video");
  const playlist = document.getElementById("lesson-playlist");
  const youtube = document.getElementById("lesson-youtube");

  playlist.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-clip]");
    if (!button) return;

    if (button.getAttribute("aria-pressed") !== "true") {
      playlist.querySelector('[aria-pressed="true"]').setAttribute("aria-pressed", "false");
      button.setAttribute("aria-pressed", "true");
      const clip = button.dataset.clip;
      video.poster = `./videos/${clip}.jpg`;
      video.src = `./videos/${clip}.mp4`;
      video.setAttribute("aria-label", button.querySelector(".lesson-video-title").textContent);
      youtube.href = `https://www.youtube.com/shorts/${button.dataset.youtube}`;
    }

    const bounds = video.getBoundingClientRect();
    if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
      video.scrollIntoView({ block: "start" });
    }
    video.play().catch(() => {
      // Native controls remain available when the browser blocks playback.
    });
  });
}

if (typeof document !== "undefined") {
  setupLessonVideos();
  const simulationComplete = setupLesson(() => pauseSimulator());
  const pauseSimulator = setupStepper(simulationComplete);
}
