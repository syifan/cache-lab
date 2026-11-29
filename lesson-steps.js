"use strict";

function setupLessonSteps(onLeave) {
  const breadcrumbs = [...document.querySelectorAll(".lesson-steps [data-step]")];
  const steps = breadcrumbs.map((link) => link.dataset.step);
  const heading = document.querySelector(".lesson-heading");
  const navigation = document.querySelector(".lesson-navigation");
  const layout = document.documentElement.style;
  let current = 0;
  let unlocked = 0;

  function measureHeader() {
    layout.setProperty("--lesson-heading-height", `${heading.offsetHeight}px`);
    layout.setProperty("--lesson-navigation-height", `${navigation.offsetHeight}px`);
  }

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
  render();
  measureHeader();
  if (typeof ResizeObserver === "function") {
    const headerObserver = new ResizeObserver(measureHeader);
    headerObserver.observe(heading);
    headerObserver.observe(navigation);
  } else {
    window.addEventListener("resize", measureHeader);
  }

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
