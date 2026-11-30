"use strict";

function setupProgressReset() {
  const resetButton = document.querySelector(".lesson-reset-progress");
  if (!resetButton) return;

  const progressKeys = [
    "cache-lab:accesses:v1", "cache-lab:accesses:v2", "cache-lab:accesses:v3",
    "cache-lab:lines:v1", "cache-lab:sets:v1", "cache-lab:feedback:v1",
  ];
  const resetKey = "cache-lab:last-reset";
  const warning = "This clears your saved answers, feedback, and progress in this browser.";
  const dialog = document.createElement("dialog");
  dialog.className = "lesson-reset-dialog";
  dialog.setAttribute("aria-labelledby", "lesson-reset-title");
  dialog.setAttribute("aria-describedby", "lesson-reset-warning");
  dialog.innerHTML = `<form method="dialog">
    <h2 id="lesson-reset-title">Reset your progress?</h2>
    <p id="lesson-reset-warning">${warning}</p>
    <div class="lesson-reset-actions">
      <button type="submit" value="cancel" autofocus>Cancel</button>
      <button type="submit" class="lesson-reset-confirm" value="reset">Reset progress</button>
    </div>
  </form>`;
  document.body.append(dialog);
  resetButton.hidden = false;

  function lastReset() {
    try {
      return localStorage.getItem(resetKey);
    } catch {
      return null;
    }
  }

  const openedAfterReset = lastReset();

  function restartLesson() {
    const url = new URL(window.location.href);
    url.hash = "";
    window.history.replaceState(null, "", url);
    window.scrollTo(0, 0);
    window.location.reload();
  }

  function clearProgress() {
    try {
      for (const key of progressKeys) localStorage.removeItem(key);
      localStorage.setItem(resetKey, String(Date.now()));
    } catch {
      // Reloading also clears progress held in memory when storage is unavailable.
    }
    restartLesson();
  }

  resetButton.addEventListener("click", () => {
    if (typeof dialog.showModal === "function") dialog.showModal();
    else if (window.confirm(`Reset your progress? ${warning}`)) clearProgress();
  });
  dialog.addEventListener("close", () => {
    if (dialog.returnValue === "reset") clearProgress();
  });
  window.addEventListener("storage", (event) => {
    if (event.key === resetKey && event.newValue) restartLesson();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && lastReset() !== openedAfterReset) restartLesson();
  });
}

function setupLessonHeader() {
  const heading = document.querySelector(".lesson-heading");
  const navigation = document.querySelector(".lesson-navigation");
  const layout = document.documentElement.style;

  function measureHeader() {
    layout.setProperty("--lesson-heading-height", `${heading.offsetHeight}px`);
    layout.setProperty("--lesson-navigation-height", `${navigation.offsetHeight}px`);
  }

  measureHeader();
  if (typeof ResizeObserver === "function") {
    const headerObserver = new ResizeObserver(measureHeader);
    headerObserver.observe(heading);
    headerObserver.observe(navigation);
  } else {
    window.addEventListener("resize", measureHeader);
  }
  return measureHeader;
}

function setupLessonSteps(onLeave) {
  const breadcrumbs = [...document.querySelectorAll(".lesson-steps [data-step]")];
  const steps = breadcrumbs.map((link) => link.dataset.step);
  const measureHeader = setupLessonHeader();
  let current = 0;
  let unlocked = 0;

  function render() {
    steps.forEach((step, index) => {
      document.getElementById(step).hidden = index !== current;
      const crumb = breadcrumbs[index];
      if (index <= unlocked) crumb.setAttribute("href", `#${step}`);
      else crumb.removeAttribute("href");
      if (index === current) crumb.setAttribute("aria-current", "step");
      else crumb.removeAttribute("aria-current");
    });
  }

  function show(index) {
    if (index === current) return;
    onLeave(steps[current]);
    current = index;
    render();
    measureHeader();
    const step = steps[current];
    document.getElementById(step).scrollIntoView({ block: "start" });
    document.getElementById(`${step}-title`).focus({ preventScroll: true });
  }

  breadcrumbs.forEach((crumb, index) => {
    crumb.addEventListener("click", (event) => {
      if (index > unlocked) return;
      event.preventDefault();
      show(index);
    });
  });
  setupProgressReset();
  render();
  measureHeader();

  return {
    get current() { return steps[current]; },
    next(step) {
      const index = steps.indexOf(step);
      if (index !== current + 1) return;
      unlocked = Math.max(unlocked, index);
      show(index);
    },
  };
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
