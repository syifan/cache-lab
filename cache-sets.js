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

function binaryGroups(address) {
  const [first, second, third, fourth] = binaryAddress(address).match(/.{4}/g);
  return [`${first} ${second} ${third.slice(0, 3)}`, third.at(-1), fourth];
}

function outlineBits(digits, field, label, range) {
  const annotation = label ? ` data-address-field="${field}" data-label="${label}" data-range="${range}"` : "";
  return `<span class="set-bit-group"${annotation}>${digits}</span>`;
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
  const [tag, index, offset] = binaryGroups(address);
  const digits = outlineBits(tag, "tag", "Tag", "15–5")
    + outlineBits(index, "index", "Set", "4")
    + " " + outlineBits(offset, "offset", "Offset", "3–0");
  const label = `Binary ${tag}${index} ${offset}. Tag bits 15 through 5 identify the line. Set index bit 4 is ${index}. Byte offset bits 3 through 0 are ${offset}.`;
  const caption = showValues ? `Tag ${hex(mapping.tag)} · Set ${mapping.set} · Offset ${mapping.offset} B` : "";
  return renderBinaryDiagram(digits, label, caption);
}

function renderPredictionAddress(address) {
  const [first, second, third] = binaryGroups(address);
  const digits = outlineBits(first) + outlineBits(second) + " " + outlineBits(third);
  const label = `Binary address. First group ${first}. Second group ${second}. Third group ${third}.`;
  return `<code class="set-prediction-binary" role="img" aria-label="${label}">${digits}</code>`;
}

function createEmptySetCache() {
  return Array.from({ length: setCount }, () => Array(waysPerSet).fill(null));
}

function planCacheAccess(ways, start) {
  const hit = ways.findIndex((line) => line?.start === start);
  if (hit >= 0) return { way: hit, result: "hit", evicted: null };
  const empty = ways.indexOf(null);
  if (empty >= 0) return { way: empty, result: "fill", evicted: null };
  const oldest = ways.reduce((way, line, index) => line.usedAt < ways[way].usedAt ? index : way, 0);
  return { way: oldest, result: "evict", evicted: ways[oldest] };
}

function simulateSetTrace(loads) {
  const cache = createEmptySetCache();
  return loads.map((load) => {
    const mapping = decodeAddress(load.address);
    const ways = cache[mapping.set];
    const { way, result, evicted } = planCacheAccess(ways, mapping.start);
    ways[way] = { start: mapping.start, tag: mapping.tag, usedAt: load.number };
    return { ...load, ...mapping, way, result, evicted, contents: cache.map((slots) => slots.slice()) };
  });
}

const lineChoices = [...new Set(trace.map((load) => decodeAddress(load.address).start))]
  .sort((a, b) => a - b)
  .map(String);

function restoreCacheMoves(savedMoves, cache) {
  if (!Array.isArray(savedMoves)) {
    return cache.flatMap((ways, set) => ways.flatMap((line, way) => line ? [{ line, set, way }] : []));
  }
  return savedMoves.filter((move) => lineChoices.includes(move?.line) && (
    move.set === null || (Number.isInteger(move.set) && move.set >= 0 && move.set < setCount
      && Number.isInteger(move.way) && move.way >= 0 && move.way < waysPerSet)
  ));
}

function applyCacheMove(cache, { line, set, way }) {
  for (const ways of cache) {
    ways.forEach((stored, position) => {
      if (stored === line) ways[position] = "";
    });
  }
  if (set !== null) cache[set][way] = line;
}

function updateCacheEndings(answers, firstRow) {
  let previous = answers[firstRow - 1]?.cache ?? createEmptySetCache().map((ways) => ways.map(() => ""));
  for (let index = firstRow; index < answers.length; index++) {
    const answer = answers[index];
    const cache = previous.map((ways) => ways.slice());
    for (const move of answer.cacheMoves) applyCacheMove(cache, move);
    answer.cache = cache;
    previous = cache;
  }
}

function renderCacheChoices(loadNumber) {
  return `<div class="set-cache-board" role="group" aria-label="Predicted cache after load ${loadNumber}">
    <div class="set-snapshot-contents">
      <strong class="set-cache-board-label">L1 cache</strong>
      ${createEmptySetCache().map((ways, set) => `
        <div class="set-snapshot-set">
          <span>Set ${set}</span>
          ${ways.map((_, way) => `<button type="button" class="set-cache-slot" data-cache-set="${set}" data-cache-way="${way}">Empty</button>`).join("")}
        </div>`).join("")}
    </div>
    <div class="set-cache-outside" data-cache-outside>
      <button type="button" class="set-cache-board-label set-cache-return" data-cache-return disabled>Outside L1 cache</button>
      <div class="set-cache-palette">${lineChoices.map((line) => `
        <span><button type="button" class="set-cache-token" data-cache-line="${line}" aria-label="${hex(Number(line))}, outside L1">${hex(Number(line))}</button></span>
      `).join("")}</div>
    </div>
  </div>`;
}

function setupCacheBoard(board, cache, locked, onMove) {
  const slots = [...board.querySelectorAll("[data-cache-way]")];
  const cards = [...board.querySelectorAll(".set-cache-token")];
  const returnButton = board.querySelector("[data-cache-return]");
  const dropTargets = [...slots, board.querySelector("[data-cache-outside]")];
  let selectedLine = "";
  let draggedLine = "";

  function render() {
    for (const slot of slots) {
      const { cacheSet, cacheWay } = slot.dataset;
      const line = cache[cacheSet][cacheWay];
      slot.textContent = line ? hex(Number(line)) : "Empty";
      slot.setAttribute("aria-label", `Set ${cacheSet}, way ${cacheWay}. ${slot.textContent}.`);
      slot.dataset.cacheLine = line;
      if (line) slot.setAttribute("aria-pressed", String(line === selectedLine));
      else slot.removeAttribute("aria-pressed");
      slot.disabled = locked;
      slot.draggable = Boolean(line) && !locked;
    }
    for (const card of cards) {
      const line = card.dataset.cacheLine;
      card.hidden = cache.some((ways) => ways.includes(line));
      card.disabled = locked;
      card.draggable = !locked;
      card.setAttribute("aria-pressed", String(line === selectedLine));
    }
    returnButton.disabled = locked || !selectedLine || !cache.some((ways) => ways.includes(selectedLine));
  }

  function moveLine(line, destination) {
    selectedLine = "";
    const { cacheSet, cacheWay } = destination.dataset;
    if (cacheSet === undefined) {
      if (cache.some((ways) => ways.includes(line))) onMove({ line, set: null });
      else render();
      return;
    }
    const set = Number(cacheSet);
    const way = Number(cacheWay);
    if (cache[set][way] !== line) onMove({ line, set, way });
    else render();
  }

  board.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || locked) return;
    if (button === returnButton && selectedLine) {
      const line = selectedLine;
      moveLine(line, button);
      cards.find((card) => card.dataset.cacheLine === line)?.focus();
      return;
    }
    const line = button.dataset.cacheLine;
    if (selectedLine && selectedLine !== line && button.matches("[data-cache-way]")) {
      moveLine(selectedLine, button);
      return;
    }
    selectedLine = line === selectedLine ? "" : (line ?? "");
    render();
  });

  board.addEventListener("focusout", (event) => {
    if (!selectedLine || board.contains(event.relatedTarget)) return;
    selectedLine = "";
    render();
  });
  board.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !selectedLine) return;
    selectedLine = "";
    render();
  });
  board.addEventListener("dragstart", (event) => {
    const line = event.target.closest("[data-cache-line]")?.dataset.cacheLine;
    if (!line || locked) return;
    draggedLine = line;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", hex(Number(line)));
  });
  board.addEventListener("dragover", (event) => {
    const target = event.target.closest("[data-cache-way], [data-cache-outside]");
    if (!draggedLine || locked || !target) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    target.dataset.dragOver = "";
  });
  board.addEventListener("dragleave", (event) => {
    const target = event.target.closest("[data-cache-way], [data-cache-outside]");
    if (target && !target.contains(event.relatedTarget)) delete target.dataset.dragOver;
  });
  board.addEventListener("drop", (event) => {
    const target = event.target.closest("[data-cache-way], [data-cache-outside]");
    if (!draggedLine || locked || !target) return;
    event.preventDefault();
    moveLine(draggedLine, target);
    clearDrag();
  });

  function clearDrag() {
    draggedLine = "";
    for (const target of dropTargets) delete target.dataset.dragOver;
  }
  board.addEventListener("dragend", clearDrag);
  render();

  return {
    update(nextCache) {
      cache = nextCache;
      render();
    },
    lock() {
      locked = true;
      selectedLine = "";
      clearDrag();
      render();
    },
  };
}

function renderCacheComparison(contents) {
  return `<div class="set-comparison-cache">${contents.map((ways, set) => {
    const lines = ways.filter((line) => line !== "").map((line) => hex(Number(line)));
    return `<small>Set ${set} <code>${lines.join(", ") || "Empty"}</code></small>`;
  }).join("")}</div>`;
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
      <h4>Set ${set}</h4>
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

function setupMappingPractice(progress, saveProgress, onContinue) {
  const byId = (id) => document.getElementById(id);
  const practice = byId("set-practice");
  const start = byId("start-try-it");
  const picker = byId("practice-bit-picker");
  const bitStep = byId("practice-bit-step");
  const bitTitle = byId("practice-bit-title");
  const bitPrompt = byId("practice-bit-prompt");
  const bitFeedback = byId("practice-bit-feedback");
  const check = byId("practice-check-bits");
  const binary = byId("practice-binary");
  const setOptions = byId("practice-set-options");
  const setChoice = practice.elements.namedItem("practice-set-id");
  const setFeedback = byId("practice-set-feedback");
  const continueActions = byId("practice-continue");
  const next = byId("next-predict");
  const address = Number(byId("practice-address").textContent);
  const { set } = decodeAddress(address);
  const stages = [
    {
      field: "offset",
      title: "Select the byte offset bits",
      prompt: "Select each bit that chooses a byte within a 16 B line. Select a bit again to deselect it.",
      high: 3,
      low: 0,
      hint: "A 16 B line needs four offset bits. Look for the four least significant bits.",
    },
    {
      field: "index",
      title: "Select the set index bit",
      prompt: "Choose the single bit that selects one of the two cache sets.",
      high: 4,
      low: 4,
      hint: "The set index is next to the offset on its higher-bit side.",
    },
    {
      field: "tag",
      title: "Select the tag bits",
      prompt: "Select each bit that identifies the line inside the selected set.",
      high: 15,
      low: 5,
      hint: "The tag contains all the bits above the set index.",
    },
  ];
  const selectedBits = new Set();

  start.addEventListener("click", () => {
    practice.hidden = false;
    start.setAttribute("aria-expanded", "true");
    practice.scrollIntoView({ block: "start" });
    byId("try-it-title").focus({ preventScroll: true });
  });
  byId("worked-binary").innerHTML = renderAddressFields(Number(byId("worked-address").textContent));
  binary.innerHTML = renderAddressFields(address);
  picker.innerHTML = binaryAddress(address).match(/.{4}/g).map((nibble, group) =>
    `<div class="set-bit-nibble">${[...nibble].map((digit, index) => {
      const position = 15 - group * 4 - index;
      return `<button type="button" class="set-pick-bit" data-bit="${position}" aria-label="Bit ${position}, value ${digit}" aria-pressed="false">
        <small aria-hidden="true">${position}</small><code aria-hidden="true">${digit}</code>
      </button>`;
    }).join("")}</div>`
  ).join("");
  const buttons = [...picker.querySelectorAll("button")];

  function renderStep() {
    const stage = stages[progress];
    bitStep.hidden = !stage;
    binary.hidden = Boolean(stage);
    setOptions.hidden = Boolean(stage);
    continueActions.hidden = Boolean(stage);
    next.disabled = Boolean(stage) || setChoice.value !== String(set);
    if (!stage) return;

    bitTitle.textContent = `${progress + 1}. ${stage.title}`;
    bitPrompt.textContent = stage.prompt;
    check.disabled = selectedBits.size === 0;
    for (const button of buttons) {
      const bit = Number(button.dataset.bit);
      const mappedField = stages.slice(0, progress).find(({ high, low }) => low <= bit && bit <= high);
      button.disabled = Boolean(mappedField);
      if (mappedField) button.dataset.addressField = mappedField.field;
      button.setAttribute("aria-pressed", selectedBits.has(bit));
    }
  }

  picker.addEventListener("click", (event) => {
    const button = event.target.closest("[data-bit]");
    if (!button || button.disabled || !stages[progress]) return;
    const bit = Number(button.dataset.bit);
    if (!selectedBits.delete(bit)) selectedBits.add(bit);
    delete bitFeedback.dataset.correct;
    const count = selectedBits.size;
    bitFeedback.textContent = `${count} ${count === 1 ? "bit" : "bits"} selected.`;
    renderStep();
  });

  picker.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    const enabled = buttons.filter((button) => !button.disabled);
    const position = enabled.indexOf(event.target);
    const direction = event.key === "ArrowLeft" ? -1 : 1;
    event.preventDefault();
    enabled[position + direction]?.focus();
  });

  check.addEventListener("click", () => {
    const stage = stages[progress];
    if (!stage || check.disabled) return;
    const expectedCount = stage.high - stage.low + 1;
    if (selectedBits.size !== expectedCount || [...selectedBits].some((bit) => bit < stage.low || bit > stage.high)) {
      bitFeedback.dataset.correct = "false";
      bitFeedback.textContent = stage.hint;
      return;
    }
    progress++;
    selectedBits.clear();
    bitFeedback.textContent = "";
    delete bitFeedback.dataset.correct;
    saveProgress(progress);
    renderStep();
    (stages[progress] ? bitTitle : setChoice[0]).focus({ preventScroll: true });
  });

  function checkSetId() {
    const correct = setChoice.value === String(set);
    setFeedback.dataset.correct = String(correct);
    setFeedback.textContent = "";
    if (setChoice.value) {
      setFeedback.textContent = correct
        ? `Bit 4 is ${set}, so this address maps to Set ${set}.`
        : "Read the single bit outlined as Set. Use its binary value as the set ID.";
    }
    next.disabled = !correct;
    return correct;
  }

  setOptions.addEventListener("change", () => {
    if (progress < stages.length) return;
    progress = stages.length + Number(checkSetId());
    saveProgress(progress);
  });
  practice.addEventListener("submit", (event) => {
    event.preventDefault();
    if (progress >= stages.length && !next.disabled) onContinue();
  });
  if (progress > stages.length) {
    setChoice.value = String(set);
    checkSetId();
  }
  renderStep();
}

function restorePredictionAnswers(savedAnswers) {
  return trace.map((_, index) => {
    const saved = savedAnswers?.[index];
    const cache = createEmptySetCache().map((ways, set) => ways.map((_, way) => {
      const line = saved?.cache?.[set]?.[way];
      return lineChoices.includes(line) ? line : "";
    }));
    return {
      set: setChoices.some(([value]) => value === saved?.set) ? saved.set : "",
      result: resultChoices.some(([value]) => value === saved?.result) ? saved.result : "",
      cache,
      cacheMoves: restoreCacheMoves(saved?.cacheMoves, cache),
    };
  });
}

function copyPredictionAnswers(answers) {
  const copy = restorePredictionAnswers(answers);
  let previous = createEmptySetCache().map((ways) => ways.map(() => ""));
  for (const answer of copy) {
    const present = new Set(answer.cache.flat());
    const removals = previous.flat().filter((line) => line && !present.has(line))
      .map((line) => ({ line, set: null }));
    const placements = answer.cache.flatMap((ways, set) => ways.flatMap((line, way) =>
      line && line !== previous[set][way] ? [{ line, set, way }] : []
    ));
    answer.cacheMoves = [...removals, ...placements];
    previous = answer.cache;
  }
  updateCacheEndings(copy, 0);
  return copy;
}

function setupPredictionTable(rows, answers, { onChange, locked = false, cacheLocked = false }) {
  rows.innerHTML = trace.map((load, index) => `
    <tr role="row" data-row="${index}">
      <th scope="row" role="rowheader">${loadCell(load)}${renderPredictionAddress(load.address)}</th>
      <td role="cell">${rowChoices("set", load.number, setChoices)}</td>
      <td role="cell">${rowChoices("result", load.number, resultChoices)}</td>
      <td role="cell" class="set-snapshot-cell">
        <strong class="set-snapshot-mobile-label">Cache after load</strong>
        ${renderCacheChoices(load.number)}
      </td>
    </tr>`).join("");
  const boards = [...rows.querySelectorAll(".set-cache-board")].map((board, index) =>
    setupCacheBoard(board, answers[index].cache, cacheLocked, (move) => {
      answers[index].cacheMoves.push(move);
      updateCacheEndings(answers, index);
      for (let next = index; next < boards.length; next++) boards[next].update(answers[next].cache);
      onChange();
    })
  );

  function renderChoices() {
    for (const row of rows.rows) {
      const answer = answers[Number(row.dataset.row)];
      for (const input of row.querySelectorAll("input")) {
        input.checked = answer[input.dataset.choice] === input.value;
        input.disabled = locked;
      }
    }
  }
  rows.addEventListener("change", (event) => {
    const input = event.target;
    if (locked || !input.matches("input:checked")) return;
    const answer = answers[Number(input.closest("tr").dataset.row)];
    answer[input.dataset.choice] = input.value;
    onChange();
  });
  renderChoices();

  return {
    lock() {
      locked = true;
      for (const board of boards) board.lock();
      renderChoices();
    },
  };
}

function setupSetLesson() {
  const byId = (id) => document.getElementById(id);
  const key = "cache-lab:sets:v1";
  const form = byId("set-prediction");
  const predictions = byId("set-predictions");
  const note = byId("set-prediction-note");
  const next = byId("set-next");
  const nextRevise = byId("next-revise");
  const nextExplain = byId("next-explain");
  const playback = byId("set-playback-trace");
  const explanation = byId("set-explanation");
  const steps = simulateSetTrace(trace);
  const emptyCache = createEmptySetCache();
  let draft;
  let canSave = true;
  let position = 0;

  try {
    draft = JSON.parse(localStorage.getItem(key));
  } catch {
    canSave = false;
  }
  explanation.value = typeof draft?.explanation === "string" ? draft.explanation : "";
  const answers = restorePredictionAnswers(draft?.answers);
  let locked = Boolean(draft?.locked) && answers.every(({ set, result }) => set && result);
  let cacheLocked = locked && draft?.cacheLocked === true;
  if (!cacheLocked) updateCacheEndings(answers, 0);
  const savedRevision = draft?.revision;
  let revisionChoice = savedRevision?.choice === "yes" || savedRevision?.choice === "no" ? savedRevision.choice : "";
  let revisedAnswers = Array.isArray(savedRevision?.answers) ? restorePredictionAnswers(savedRevision.answers) : null;
  if (revisedAnswers) updateCacheEndings(revisedAnswers, 0);
  const savedPracticeStep = draft?.bitPracticeStep;
  let bitPracticeStep = Number.isInteger(savedPracticeStep) && savedPracticeStep >= 0 && savedPracticeStep <= 4
    ? savedPracticeStep
    : 0;

  function renderNote() {
    note.textContent = cacheLocked ? "Your first prediction is read-only." : "Your prediction becomes read-only when you continue.";
    if (!canSave) {
      note.textContent += " Your choices are kept while this page is open.";
      byId("set-revision-note").textContent = "Revised answers are kept while this page is open.";
      byId("set-explanation-note").textContent = "Include your answer in your PDF submission before closing this page.";
    }
  }

  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({
        answers, locked, cacheLocked, bitPracticeStep,
        revision: { choice: revisionChoice, answers: revisedAnswers },
        explanation: explanation.value,
      }));
    } catch {
      canSave = false;
      renderNote();
    }
  }

  const flow = setupLessonSteps((step) => {
    if (step === "watch") byId("lesson-video").pause();
  });
  setupMappingPractice(bitPracticeStep, (step) => {
    bitPracticeStep = step;
    save();
  }, () => flow.next("predict"));
  byId("set-program").textContent = ["int sum = 0;", ...trace.map(({ index }) => `sum += a[${index}];`)].join("\n");
  const predictionEditor = setupPredictionTable(predictions, answers, { onChange: save, locked, cacheLocked });
  const revisionForm = byId("set-revision");
  const revisionChoices = revisionForm.elements.namedItem("set-revision-choice");
  const revisionEditor = byId("set-revision-editor");
  let revisionInitialized = false;

  function renderRevision() {
    const editing = revisionChoice === "yes";
    revisionEditor.hidden = !editing;
    nextExplain.disabled = !revisionChoice;
    if (!editing || revisionInitialized) return;
    revisedAnswers ??= copyPredictionAnswers(answers);
    setupPredictionTable(byId("set-revised-predictions"), revisedAnswers, { onChange: save });
    revisionInitialized = true;
  }

  revisionChoices.value = revisionChoice;
  revisionForm.addEventListener("change", (event) => {
    if (event.target.name !== "set-revision-choice") return;
    revisionChoice = revisionChoices.value;
    renderRevision();
    save();
  });
  revisionForm.addEventListener("submit", (event) => event.preventDefault());
  nextExplain.addEventListener("click", () => flow.next("explain"));
  explanation.addEventListener("input", save);
  renderRevision();
  byId("next-practice").addEventListener("click", () => flow.next("practice"));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    locked = true;
    cacheLocked = true;
    predictionEditor.lock();
    renderNote();
    save();
    flow.next("simulation");
  });

  playback.innerHTML = trace.map(({ number, index, address }) => `
    <li class="set-playback-load">
      <span class="set-playback-number">${number}</span>
      <code>a[${index}]</code>
      <small>${hex(address)}</small>
    </li>`).join("");
  const playbackLoads = [...playback.children];

  function renderPlayback() {
    playbackLoads.forEach((item, index) => {
      const { number, index: arrayIndex, address } = trace[index];
      const state = number < position ? "executed" : number === position ? "latest" : "pending";
      item.dataset.playbackState = state;
      item.setAttribute("aria-label", `Load ${number}, a[${arrayIndex}], ${hex(address)}, ${state}`);
      if (state === "latest") item.setAttribute("aria-current", "step");
      else item.removeAttribute("aria-current");
    });
    if (!position) {
      playback.scrollLeft = 0;
      return;
    }
    const strip = playback.getBoundingClientRect();
    const latest = playbackLoads[position - 1].getBoundingClientRect();
    if (latest.right > strip.right) playback.scrollLeft += latest.right - strip.right;
    else if (latest.left < strip.left) playback.scrollLeft -= strip.left - latest.left;
  }

  function renderSimulation() {
    const completed = steps.slice(0, position);
    const latest = completed.at(-1);
    const finished = position === steps.length;
    renderPlayback();
    byId("set-progress").textContent = `${position} of ${steps.length} loads`;
    byId("set-current-load").hidden = !latest;
    if (latest) {
      byId("set-current-statement").textContent = `sum += a[${latest.index}];`;
      byId("set-current-address").textContent = hex(latest.address);
    }
    byId("set-cache-progress").textContent = latest ? `After load ${latest.number}` : "Initially empty";
    byId("set-current-binary").innerHTML = renderAddressFields(latest?.address, true);
    byId("set-status").textContent = latest ? accessExplanation(latest) : "L1 is empty. Choose Next load to begin.";
    byId("set-cache").innerHTML = renderCache(latest?.contents ?? emptyCache, latest);
    byId("set-trace-empty").hidden = Boolean(latest);
    byId("set-trace-table").hidden = !latest;
    byId("set-recorded").innerHTML = completed.map((step, index) => {
      const answer = answers[index];
      const actualCache = step.contents.map((ways) => ways.map((line) => line ? String(line.start) : ""));
      return `<tr><th scope="row">${loadCell(step)}</th>
        <td>Set ${answer.set}<small>${outcomeLabel[answer.result]}</small>${renderCacheComparison(answer.cache)}</td>
        <td>Set ${step.set}<small class="set-observed" data-outcome="${step.result}">${outcomeLabel[step.result]}</small>${renderCacheComparison(actualCache)}</td></tr>`;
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
    nextRevise.disabled = !finished;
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

  nextRevise.addEventListener("click", () => flow.next("revise"));
  renderNote();
  renderSimulation();
}

if (typeof document !== "undefined") {
  setupLessonVideos();
  setupSetLesson();
}
