"use strict";

class Cache {
  constructor({ capacity, line, ways }) {
    this.lineBytes = line;
    this.ways = ways;
    this.sets = Array.from({ length: capacity * 1024 / (line * ways) }, () => []);
  }

  load(address) {
    const line = Math.floor(address / this.lineBytes);
    const set = this.sets[line % this.sets.length];
    const index = set.indexOf(line);
    if (index >= 0) set.splice(index, 1);
    else if (set.length === this.ways) set.shift();
    set.push(line);
    return index >= 0;
  }
}

function* addresses(size, padding, columnFirst) {
  const stride = size + padding;
  for (let outer = 0; outer < size; outer++) {
    for (let inner = 0; inner < size; inner++) {
      const row = columnFirst ? inner : outer;
      const column = columnFirst ? outer : inner;
      yield { row, column, address: (row * stride + column) * 4 };
    }
  }
}

function compare(config, traversal) {
  const cache = new Cache(config);
  let misses = 0;
  for (const { address } of addresses(config.size, traversal.padding, traversal.columnFirst)) {
    if (!cache.load(address)) misses++;
  }
  return misses;
}

function setup() {
  const byId = (id) => document.getElementById(id);
  const form = byId("settings");
  const settings = () => Object.fromEntries(
    Array.from(new FormData(form), ([key, value]) => [key, Number(value)]),
  );
  const paths = (config) => ({
    row: { title: "Row first", padding: 0, columnFirst: false },
    column: { title: "Column first", padding: 0, columnFirst: true },
    padded: { title: "Column first + padding", padding: config.padding, columnFirst: true },
  });

  const grid = byId("matrix");
  const cells = Array.from({ length: 256 }, () => {
    const cell = document.createElement("span");
    cell.className = "cell";
    grid.append(cell);
    return cell;
  });
  const next = byId("next");
  const load = byId("load");
  let cache, stream, previous, count, total;

  function resetTrace() {
    const config = settings();
    const traversal = paths(config)[byId("trace").value];
    cache = new Cache(config);
    stream = addresses(config.size, traversal.padding, traversal.columnFirst);
    previous = null;
    count = 0;
    total = config.size ** 2;
    for (const cell of cells) cell.className = "cell";
    next.disabled = false;
    load.textContent = "Cold cache. Select Next load to start.";
  }

  function updateSettings() {
    const { capacity, line, ways, size, padding } = settings();
    const sets = capacity * 1024 / (line * ways);
    byId("geometry").textContent =
      `${sets} sets × ${ways} ways. Row stride: ${size * 4} B without padding, ${(size + padding) * 4} B with padding.`;
    byId("results").hidden = true;
    resetTrace();
  }

  next.addEventListener("click", () => {
    const { row, column, address } = stream.next().value;
    const hit = cache.load(address);
    const line = Math.floor(address / cache.lineBytes);
    if (previous) previous.className = "cell visited";
    previous = row < 16 && column < 16 ? cells[16 * row + column] : null;
    if (previous) previous.className = `cell current-${hit ? "hit" : "miss"}`;
    count++;
    load.textContent =
      `Load ${count.toLocaleString()} of ${total.toLocaleString()}: a[${row}][${column}] · byte ${address} · line ${line} · set ${line % cache.sets.length} · ${hit ? "HIT" : "MISS"}`;
    next.disabled = count === total;
  });

  byId("reset").addEventListener("click", resetTrace);
  byId("trace").addEventListener("change", resetTrace);
  for (const select of form.querySelectorAll("select")) {
    select.addEventListener("change", updateSettings);
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const config = settings();
    const loads = config.size ** 2;
    const cards = Object.values(paths(config)).map((traversal) => {
      const misses = compare(config, traversal);
      const percentage = (100 * misses / loads).toFixed(1);
      const card = document.createElement("article");
      card.className = "metric";
      card.innerHTML = `<h4>${traversal.title}</h4>
        <strong>${misses.toLocaleString()} misses</strong>
        <div class="track" aria-hidden="true"><span class="fill" style="width:${percentage}%"></span></div>
        <p>${(loads - misses).toLocaleString()} hits · ${percentage}% miss rate</p>`;
      return card;
    });
    byId("metrics").replaceChildren(...cards);
    byId("results").hidden = false;
    byId("run-summary").textContent = `Each case reads ${loads.toLocaleString()} integers.`;
  });
  updateSettings();
}

function setupShorts() {
  const list = document.querySelector(".shorts");
  const player = document.getElementById("short-player");
  const frame = player.querySelector("iframe");
  const youtube = document.getElementById("short-youtube");

  list.addEventListener("click", (event) => {
    const link = event.target.closest("a[data-video]");
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    event.preventDefault();
    if (!link.hasAttribute("aria-current")) {
      list.querySelector("[aria-current]").removeAttribute("aria-current");
      link.setAttribute("aria-current", "true");
      frame.title = link.querySelector(".short-title").textContent;
      frame.src = `https://www.youtube-nocookie.com/embed/${link.dataset.video}?autoplay=1&controls=0&playsinline=1`;
      youtube.href = link.href;
    }

    const bounds = frame.getBoundingClientRect();
    if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
      player.scrollIntoView({ block: "start" });
    }
  });
}

if (typeof document !== "undefined") {
  if (document.getElementById("settings")) setup();
  setupShorts();
}
