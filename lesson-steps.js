"use strict";

function setupLessonSteps(onLeave) {
  const breadcrumbs = [...document.querySelectorAll(".lesson-steps [data-step]")];
  const steps = breadcrumbs.map((link) => link.dataset.step);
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
