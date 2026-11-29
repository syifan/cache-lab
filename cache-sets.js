"use strict";

const setCount = 2;
const waysPerSet = 2;
const lineBytes = 16;
const arrayBase = 0x1000;
const trace = [0, 8, 1, 16, 4, 8, 17].map((index, step) => ({
  index,
  number: step + 1,
  address: arrayBase + 4 * index,
}));
const setChoices = [["0", "0"], ["1", "1"]];
const resultChoices = [["hit", "Hit"], ["fill", "Fill"], ["evict", "Evict"]];
const outcomeLabel = { hit: "Hit", fill: "Miss, fill", evict: "Miss, evict" };
const hex = (value) => `0x${value.toString(16).toUpperCase()}`;
const lineRange = (start) => `${hex(start)}–${hex(start + lineBytes - 1)}`;

function decodeAddress(address) {
  const line = Math.floor(address / lineBytes);
  return {
    start: line * lineBytes,
    tag: Math.floor(line / setCount),
    set: line % setCount,
    offset: address % lineBytes,
  };
}

function binaryAddress(address) {
  return address.toString(2).padStart(16, "0");
}

function outlineBits(field, digits, label, range) {
  return `<span class="set-bit-group" data-address-field="${field}" data-label="${label}" data-range="${range}">${digits}</span>`;
}

function renderBinaryDiagram(digits, label, caption = "") {
  return `<figure class="set-binary-diagram">
    <div class="set-binary-line">
      <span class="set-binary-label" aria-hidden="true">Binary</span>
      <code class="set-binary-digits" role="img" aria-label="${label}">${digits}</code>
    </div>
    ${caption ? `<figcaption>${caption}</figcaption>` : ""}
  </figure>`;
}

function renderAddressFields(address, showValues = false) {
  if (address === undefined) return "";
  const mapping = decodeAddress(address);
  const [first, second, third, fourth] = binaryAddress(address).match(/.{4}/g);
  const tag = `${first} ${second} ${third.slice(0, 3)}`;
  const index = third.at(-1);
  const digits = outlineBits("tag", tag, "Tag", "15–5")
    + outlineBits("index", index, "Set", "4")
    + " " + outlineBits("offset", fourth, "Offset", "3–0");
  const label = `Binary ${first} ${second} ${third} ${fourth}. Tag bits 15 through 5 identify the line. Set index bit 4 is ${index}. Byte offset bits 3 through 0 are ${fourth}.`;
  const caption = showValues ? `Tag ${hex(mapping.tag)} · Set ${mapping.set} · Offset ${mapping.offset} B` : "";
  return renderBinaryDiagram(digits, label, caption);
}

function simulateSetTrace(loads) {
  const cache = Array.from({ length: setCount }, () => Array(waysPerSet).fill(null));
  return loads.map((load) => {
    const mapping = decodeAddress(load.address);
    const ways = cache[mapping.set];
    let way = ways.findIndex((line) => line?.tag === mapping.tag);
    let result = "hit";
    let evicted = null;
    if (way < 0) {
      way = ways.indexOf(null);
      result = "fill";
      if (way < 0) {
        way = ways.reduce((oldest, line, index) => line.usedAt < ways[oldest].usedAt ? index : oldest, 0);
        evicted = ways[way];
        result = "evict";
      }
    }
    ways[way] = { start: mapping.start, tag: mapping.tag, usedAt: load.number };
    return { ...load, ...mapping, way, result, evicted, contents: cache.map((slots) => slots.slice()) };
  });
}

function rowChoices(kind, number, options) {
  const label = kind === "set" ? "Predicted set" : "Predicted result";
  return `<div class="locality-choices set-options" data-options="${kind}" role="group" aria-label="${label} for load ${number}">
    ${options.map(([value, title], index) => `<label><input type="radio" name="${kind}-${number}" data-choice="${kind}" value="${value}"${index === 0 ? " required" : ""}><span>${title}</span></label>`).join("")}
  </div>`;
}

function loadCell(load) {
  return `<span class="set-load-number">${load.number}</span> <code>a[${load.index}]</code><small>${hex(load.address)}</small>`;
}

function renderCache(contents, latest) {
  return contents.map((ways, set) => `
    <article class="set-bank"${latest?.set === set ? ' data-selected="true"' : ""}>
      <h3>Set ${set}</h3>
      <div class="set-ways">
        ${ways.map((line, way) => `
          <div class="set-way"${latest?.set === set && latest.way === way ? ` data-outcome="${latest.result}"` : ""}>
            <strong>Way ${way}</strong>
            ${line ? `<code>${lineRange(line.start)}</code><small>Tag ${hex(line.tag)} · Last used on load ${line.usedAt}</small>` : "<small>Empty</small>"}
          </div>`).join("")}
      </div>
    </article>`).join("");
}

function accessExplanation(step) {
  if (step.result === "hit") return `Hit. Tag ${hex(step.tag)} matches Way ${step.way} in Set ${step.set}.`;
  if (step.result === "fill") return `Miss. Memory supplies ${lineRange(step.start)} to an empty way in Set ${step.set}.`;
  const otherSet = 1 - step.set;
  const empty = step.contents[otherSet].filter((line) => line === null).length;
  const remaining = empty ? ` Set ${otherSet} still has ${empty} empty ${empty === 1 ? "way" : "ways"}.` : "";
  return `Miss with eviction. Set ${step.set} is full. Way ${step.way} replaces ${lineRange(step.evicted.start)}, last used on load ${step.evicted.usedAt}.${remaining}`;
}

function setupMappingPractice(completed, onContinue) {
  const practice = document.getElementById("set-practice");
  const lineChoice = practice.elements.namedItem("practice-line");
  const setChoice = practice.elements.namedItem("practice-set");
  const setOptions = document.getElementById("practice-set-options");
  const lineFeedback = document.getElementById("practice-line-feedback");
  const setFeedback = document.getElementById("practice-set-feedback");
  const worked = document.getElementById("worked-binary");
  const binary = document.getElementById("practice-binary");
  const next = document.getElementById("next-predict");
  const address = Number(document.getElementById("practice-address").textContent);
  const mapping = decodeAddress(address);
  const line = hex(mapping.start / lineBytes);
  const parity = mapping.set === 0 ? "even" : "odd";
  const binaryNibbles = binaryAddress(address).match(/.{4}/g);
  const binaryPrefix = binaryNibbles.slice(0, -1).join(" ");
  const binaryOffset = binaryNibbles.at(-1);
  worked.innerHTML = renderAddressFields(Number(document.getElementById("worked-address").textContent));

  function update() {
    const lineCorrect = lineChoice.value === line;
    const setCorrect = setChoice.value === String(mapping.set);
    setOptions.hidden = !lineCorrect;
    setOptions.disabled = !lineCorrect;
    next.disabled = !lineCorrect || !setCorrect;
    const offset = lineCorrect ? outlineBits("offset", binaryOffset, "Offset", "3–0") : binaryOffset;
    const label = `Binary ${binaryPrefix} ${binaryOffset}.` + (lineCorrect ? " The last four bits are the byte offset." : "");
    binary.innerHTML = lineCorrect && setCorrect
      ? renderAddressFields(address)
      : renderBinaryDiagram(`${binaryPrefix} ${offset}`, label);
    lineFeedback.textContent = "";
    if (lineChoice.value) {
      lineFeedback.dataset.correct = lineCorrect;
      lineFeedback.textContent = lineCorrect
        ? `Yes. ${line} identifies the line. Now look at the bit just to the left of the highlighted offset.`
        : `The final digit ${hex(mapping.offset).slice(2)} is the byte offset. Drop it and try again.`;
    }
    setFeedback.textContent = "";
    if (setChoice.value) {
      setFeedback.dataset.correct = setCorrect;
      setFeedback.textContent = setCorrect
        ? `Bit 4 is ${mapping.set}. This line maps to Set ${mapping.set}.`
        : `The line number ends in ${line.at(-1)}, which is ${parity}. Which set takes ${parity} line numbers?`;
    }
  }

  if (completed) {
    lineChoice.value = line;
    setChoice.value = String(mapping.set);
  }
  practice.addEventListener("change", update);
  practice.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!next.disabled) onContinue();
  });
  update();
}

function setupSetLesson() {
  const byId = (id) => document.getElementById(id);
  const key = "cache-lab:sets:v1";
  const form = byId("set-prediction");
  const predictions = byId("set-predictions");
  const note = byId("set-prediction-note");
  const next = byId("set-next");
  const steps = simulateSetTrace(trace);
  const emptyCache = Array.from({ length: setCount }, () => Array(waysPerSet).fill(null));
  let draft;
  let canSave = true;
  let position = 0;

  try {
    draft = JSON.parse(localStorage.getItem(key));
  } catch {
    canSave = false;
  }
  const answers = trace.map((_, index) => {
    const saved = draft?.answers?.[index];
    return {
      set: setChoices.some(([value]) => value === saved?.set) ? saved.set : "",
      result: resultChoices.some(([value]) => value === saved?.result) ? saved.result : "",
    };
  });
  let locked = Boolean(draft?.locked) && answers.every(({ set, result }) => set && result);
  let practiceComplete = draft?.practiceComplete === true;

  function renderNote() {
    note.textContent = locked ? "Your first prediction is read-only." : "Your prediction becomes read-only when you continue.";
    if (!canSave) note.textContent += " Your choices are kept while this page is open.";
  }

  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({ answers, locked, practiceComplete }));
    } catch {
      canSave = false;
      renderNote();
    }
  }

  const flow = setupLessonSteps((step) => {
    if (step === "watch") byId("lesson-video").pause();
  });
  setupMappingPractice(practiceComplete, () => {
    practiceComplete = true;
    save();
    flow.next("predict");
  });
  byId("set-program").textContent = ["int sum = 0;", ...trace.map(({ index }) => `sum += a[${index}];`)].join("\n");
  predictions.innerHTML = trace.map((load, index) => `
    <tr data-row="${index}">
      <th scope="row">${loadCell(load)}</th>
      <td>${rowChoices("set", load.number, setChoices)}</td>
      <td>${rowChoices("result", load.number, resultChoices)}</td>
    </tr>`).join("");

  function renderPrediction() {
    for (const row of predictions.rows) {
      const answer = answers[Number(row.dataset.row)];
      for (const input of row.querySelectorAll("input")) {
        input.checked = answer[input.dataset.choice] === input.value;
        input.disabled = locked;
      }
    }
    renderNote();
  }

  predictions.addEventListener("change", (event) => {
    const input = event.target;
    if (locked || !input.matches("input:checked")) return;
    answers[Number(input.closest("tr").dataset.row)][input.dataset.choice] = input.value;
    save();
  });
  byId("next-practice").addEventListener("click", () => flow.next("practice"));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    locked = true;
    renderPrediction();
    save();
    flow.next("simulation");
  });

  function renderSimulation() {
    const completed = steps.slice(0, position);
    const latest = completed.at(-1);
    const finished = position === steps.length;
    byId("set-progress").textContent = `${position} of ${steps.length} loads`;
    byId("set-current-load").textContent = latest ? `Load ${latest.number} · a[${latest.index}] at ${hex(latest.address)}` : "";
    byId("set-current-binary").innerHTML = renderAddressFields(latest?.address, true);
    byId("set-status").textContent = latest ? accessExplanation(latest) : "L1 is empty. Choose Next load to begin.";
    byId("set-cache").innerHTML = renderCache(latest?.contents ?? emptyCache, latest);
    byId("set-recorded").innerHTML = completed.map((step, index) => {
      const answer = answers[index];
      return `<tr><th scope="row">${loadCell(step)}</th><td>Set ${answer.set}<small>${outcomeLabel[answer.result]}</small></td>
        <td>Set ${step.set}<small class="set-observed" data-outcome="${step.result}">${outcomeLabel[step.result]}</small></td></tr>`;
    }).join("");
    const summary = byId("set-result");
    summary.hidden = !finished;
    if (finished) {
      const hits = completed.filter(({ result }) => result === "hit").length;
      const evictions = completed.filter(({ result }) => result === "evict").length;
      const firstEviction = completed.find((step) => step.evicted);
      const reload = firstEviction && completed.find((step) => step.number > firstEviction.number && step.start === firstEviction.evicted.start);
      summary.textContent = `${hits} hits, ${completed.length - hits} misses, and ${evictions} evictions.`;
      if (reload) {
        summary.textContent += ` Load ${reload.number} is a conflict miss. It needs a line evicted by load ${firstEviction.number}, even though the cache still had space in the other set.`;
      }
    }
    next.disabled = finished;
  }

  next.addEventListener("click", () => {
    if (position < steps.length) position++;
    renderSimulation();
  });
  byId("set-reset").addEventListener("click", () => {
    position = 0;
    renderSimulation();
    next.focus();
  });

  renderPrediction();
  renderSimulation();
}

if (typeof document !== "undefined") {
  setupLessonVideos();
  setupSetLesson();
}
