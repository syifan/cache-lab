"use strict";

(() => {
  const missing = "Not answered";
  const feedbackKey = "cache-lab:feedback:v1";
  const warning = document.getElementById("review-storage-warning");
  const feedbackForm = document.getElementById("feedback-form");
  const feedbackText = document.getElementById("feedback-text");
  const download = document.getElementById("download-pdf");
  const status = document.getElementById("download-status");
  const feedbackRatings = document.getElementById("feedback-ratings");
  const yesNo = { yes: "Yes", no: "No" };
  const outcomes = { hit: "Hit", miss: "Miss", fill: "Miss, fill", evict: "Miss, evict" };

  const answer = (value) => typeof value === "string" && value.trim() ? value : missing;
  const choice = (value, labels) => Object.hasOwn(labels, value) ? labels[value] : missing;
  const hex = (value) => `0x${value.toString(16).toUpperCase()}`;
  const address = (index, base = 0x1000) => hex(base + index * 4);
  const count = (value) => Number.isInteger(value) && value >= 0 && value <= 8 ? String(value) : missing;
  const fetches = (value) => value === "" || value == null ? missing : count(Number(value));
  const note = (text) => ({ text });
  const response = (question, value) => ({ question, text: value });
  const table = (headers, rows) => ({ headers, rows });
  const original = (blocks) => ({ title: "Original prediction", blocks });
  const revised = (revision, blocks) => ({
    title: "Revision",
    blocks: revision?.choice === "yes" ? blocks : [
      note(revision?.choice === "no" ? "Kept the original prediction." : "Revision choice not answered."),
    ],
  });

  function read(key) {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch {
      warning.hidden = false;
      return null;
    }
  }

  function localityDraft() {
    const current = read("cache-lab:accesses:v3");
    if (current) return current;
    const prior = read("cache-lab:accesses:v2");
    if (prior) return { trace: prior.traces?.a, explanation: prior.explanation };
    const oldest = read("cache-lab:accesses:v1");
    if (!Array.isArray(oldest?.answers)) return {};
    const [text, , explanation] = oldest.answers;
    const trace = [...String(text ?? "").matchAll(/\b(?:load|store)\s+[ab]\[\d\]/gi)]
      .map(([card]) => card.toLowerCase().replace(/\s+/, " "));
    return { trace, explanation };
  }

  function localityTrace(trace) {
    const cards = Array.isArray(trace) ? trace.slice(0, 12) : [];
    while (cards.length && !cards.at(-1)) cards.pop();
    if (!cards.length) return [note(missing)];
    const rows = cards.map((card, index) => {
      if (card === "end") return [String(index + 1), "End of program", "-"];
      const match = typeof card === "string" && /^(load|store) ([ab])\[([0-3])\]$/.exec(card);
      if (!match) return [String(index + 1), missing, "-"];
      const [, operation, array, element] = match;
      return [String(index + 1), `${operation.toUpperCase()} ${array}[${element}]`,
        address(Number(element), array === "a" ? 0x1000 : 0x2000)];
    });
    return [table(["Step", "Load or store", "Address"], rows)];
  }

  function localitySection(draft) {
    const reflections = ["spatial", "temporal"].map((kind) => {
      const entry = draft.responses?.[kind];
      return response(`Do you see ${kind} locality in this trace?`,
        `${choice(entry?.choice, yesNo)}\nExplanation: ${answer(entry?.explanation)}`);
    });
    if (answer(draft.explanation) !== missing) {
      reflections.push(response("Previous combined answer", draft.explanation));
    }
    return {
      id: "section-1", title: "Section 1 · Locality", lesson: "accesses.html",
      predictions: [
        original(localityTrace(draft.trace)),
        revised(draft.revision, localityTrace(draft.revision?.trace)),
      ],
      reflections: { title: "Locality explanations", blocks: reflections },
    };
  }

  function lineTrace(trace, revision) {
    const rows = Array.from({ length: 8 }, (_, step) => {
      const entry = trace?.[step];
      const index = entry?.index;
      const placed = Number.isInteger(index) && index >= 0 && index < 8;
      return [String(step + 1), placed ? `a[${index}] · ${address(index)}` : missing,
        placed ? choice(revision?.outcomes?.[step] ?? entry.outcome, outcomes) : "-"];
    });
    return table(["Step", "Load and address", "L1 result"], rows);
  }

  function lineSection(draft) {
    const revision = draft.revision;
    const hits = draft.tradeoff?.hits;
    const reflections = [
      response("Predicted results with 32 B lines", count(hits) === missing ? missing :
        `${hits} ${hits === 1 ? "hit" : "hits"}, ${8 - hits} ${hits === 7 ? "miss" : "misses"}`),
      response("An advantage of 32 B lines at the same L1 capacity", answer(draft.tradeoff?.benefit)),
      response("A disadvantage of 32 B lines at the same L1 capacity", answer(draft.tradeoff?.drawback)),
    ];
    if (answer(draft.explanation) !== missing) {
      reflections.push(response("Answer to the previous version of this question", draft.explanation));
    }
    return {
      id: "section-2", title: "Section 2 · Cache lines", lesson: "cache-lines.html",
      predictions: [
        original([
          lineTrace(draft.trace),
          response("16 B lines fetched from memory", fetches(draft.fetches)),
        ]),
        revised(revision, [
          lineTrace(draft.trace, revision),
          response("16 B lines fetched from memory", fetches(revision?.fetches ?? draft.fetches)),
        ]),
      ],
      reflections: { title: "Line size tradeoffs", blocks: reflections },
    };
  }

  function setTrace(answers) {
    const rows = [0, 8, 1, 16, 4, 8, 17].map((index, step) => {
      const entry = answers?.[step];
      const ways = (set) => {
        const saved = entry?.cache?.[set];
        if (!Array.isArray(saved) || saved.length !== 2) return "-";
        return saved.map((line) => typeof line === "string" && /^\d+$/.test(line) ? hex(Number(line)) : "Empty").join("\n");
      };
      return [String(step + 1), `a[${index}] · ${address(index)}`, choice(entry?.set, { 0: "0", 1: "1" }),
        choice(entry?.result, outcomes), ways(0), ways(1)];
    });
    return table(["Step", "Load", "Set", "L1 result", "Set 0 ways", "Set 1 ways"], rows);
  }

  function setSection(draft) {
    const revision = draft.revision;
    const prompt = "Two caches have the same capacity and line size but different associativity. When would you choose more ways or fewer ways?";
    return {
      id: "section-3", title: "Section 3 · Cache sets", lesson: "cache-sets.html",
      predictions: [
        original([setTrace(draft.answers)]),
        revised(revision, [setTrace(revision?.answers ?? draft.answers)]),
      ],
      reflections: { title: "Associativity tradeoffs", blocks: [response(prompt, answer(draft.explanation))] },
    };
  }

  function getSections() {
    return [
      localitySection(localityDraft()),
      lineSection(read("cache-lab:lines:v1") ?? {}),
      setSection(read("cache-lab:sets:v1") ?? {}),
    ];
  }

  function element(tag, className = "", text = "") {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  }

  function renderTable(block, title) {
    const wrapper = element("div", "review-table trace-scroll");
    const tableNode = element("table");
    tableNode.setAttribute("aria-label", title);
    const header = tableNode.createTHead().insertRow();
    for (const text of block.headers) {
      const cell = element("th", "", text);
      cell.scope = "col";
      header.append(cell);
    }
    const body = tableNode.createTBody();
    for (const row of block.rows) {
      const rowNode = body.insertRow();
      row.forEach((text, index) => {
        const cell = element(index === 0 ? "th" : "td", text === missing ? "review-empty" : "", text);
        if (index === 0) cell.scope = "row";
        rowNode.append(cell);
      });
    }
    wrapper.append(tableNode);
    return wrapper;
  }

  function renderCard(card, className, section) {
    const node = element("div", `review-card ${className}`);
    node.append(element("h3", "", card.title));
    let responses;
    for (const block of card.blocks) {
      if (block.headers) {
        node.append(renderTable(block, `${section} · ${card.title}`));
        responses = null;
      } else if (block.question) {
        if (!responses) {
          responses = element("dl");
          node.append(responses);
        }
        responses.append(element("dt", "", block.question), element("dd",
          `review-answer${block.text === missing ? " review-empty" : ""}`, block.text));
      } else {
        node.append(element("p", "review-answer review-empty", block.text));
        responses = null;
      }
    }
    return node;
  }

  function renderSections() {
    const nodes = getSections().map((section) => {
      const node = element("section", "review-section");
      node.id = section.id;
      const heading = element("h2", "", section.title);
      heading.id = `${section.id}-title`;
      node.setAttribute("aria-labelledby", heading.id);
      const link = element("a", "", "Return to lesson →");
      link.href = section.lesson;
      link.setAttribute("aria-label", `Return to ${section.title}`);
      const headingRow = element("div", "review-section-heading");
      headingRow.append(heading, link);
      const predictions = element("div", "review-predictions");
      predictions.append(...section.predictions.map((card) => renderCard(card, "", section.title)));
      node.append(headingRow, predictions, renderCard(section.reflections, "review-reflection", section.title));
      return node;
    });
    document.getElementById("review-answers").replaceChildren(...nodes);
  }

  for (let rating = 1; rating <= 10; rating++) {
    const input = element("input");
    input.type = "radio";
    input.name = "rating";
    input.value = String(rating);
    const label = element("label");
    label.append(input, element("span", "", String(rating)));
    feedbackRatings.append(label);
  }

  const rating = feedbackForm.elements.namedItem("rating");
  function restoreFeedback() {
    const feedback = read(feedbackKey);
    for (const input of rating) input.checked = input.value === feedback?.rating;
    feedbackText.value = feedback?.text ?? "";
  }
  feedbackForm.addEventListener("submit", (event) => event.preventDefault());
  feedbackForm.addEventListener("input", () => {
    try {
      localStorage.setItem(feedbackKey, JSON.stringify({ rating: rating.value, text: feedbackText.value }));
    } catch {
      status.textContent = "Feedback is kept on this page until you download or leave.";
    }
  });

  window.addEventListener("storage", (event) => {
    if (event.key === feedbackKey || event.key === null) restoreFeedback();
    if (event.key !== feedbackKey) renderSections();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
      restoreFeedback();
      renderSections();
    }
  });

  download.addEventListener("click", () => {
    download.disabled = true;
    try {
      const feedback = {
        title: "Assignment feedback",
        blocks: [
          response(document.getElementById("rating-question").textContent, rating.value ? `${rating.value} / 10` : missing),
          response(feedbackForm.querySelector('label[for="feedback-text"]').textContent, answer(feedbackText.value)),
        ],
      };
      const file = createReviewPdf(getSections(), feedback);
      const url = URL.createObjectURL(file);
      const link = element("a");
      link.href = url;
      link.download = "cache-lab-submission.pdf";
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 45000);
      status.textContent = "PDF download started.";
    } catch (error) {
      console.error(error);
      status.textContent = "Could not create the PDF. Please try downloading again.";
    } finally {
      download.disabled = false;
    }
  });

  restoreFeedback();
  renderSections();
  document.getElementById("feedback").hidden = false;
  setupLessonHeader();
})();
