const app = document.getElementById("app");
const sheet = document.getElementById("sheet");
const strip = document.getElementById("strip");
const dots = document.getElementById("dots");
const dotButtons = [...dots.querySelectorAll("button")];
const fab = document.getElementById("fab");
const menu = document.getElementById("menu");
const cards = document.getElementById("cards");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

let open = false;
let sheetHeight = menu.offsetHeight;
let current = 0;
let settleTimer = 0;
let suppressClickUntil = 0;

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

const measure = () => {
  sheetHeight = menu.offsetHeight;
  app.style.setProperty("--sheet", `${sheetHeight}px`);
};

new ResizeObserver(measure).observe(menu);
measure();

const setOpen = (next, settleMs) => {
  clearTimeout(settleTimer);
  if (settleMs && !reduceMotion.matches) {
    app.style.setProperty("--settle", `${Math.round(settleMs)}ms`);
    settleTimer = setTimeout(() => app.style.removeProperty("--settle"), settleMs + 50);
  } else {
    app.style.removeProperty("--settle");
  }
  if (!next && menu.contains(document.activeElement)) fab.focus({ preventScroll: true });
  open = next;
  app.dataset.nav = next ? "open" : "closed";
  fab.setAttribute("aria-expanded", String(next));
  fab.setAttribute("aria-label", next ? "Close menu" : "Open menu");
  menu.inert = !next;
  dots.inert = next;
};

setOpen(false);

fab.addEventListener("click", () => {
  if (performance.now() < suppressClickUntil) return;
  setOpen(!open);
});

sheet.addEventListener("click", (e) => {
  if (!open || performance.now() < suppressClickUntil || e.target.closest("button, a")) return;
  setOpen(false);
});

const scenes = strip.children;
const sceneIndex = () => Math.round(strip.scrollLeft / strip.clientWidth);

const goTo = (index) => {
  const i = clamp(index, 0, scenes.length - 1);
  strip.scrollTo({ left: i * strip.clientWidth, behavior: reduceMotion.matches ? "auto" : "smooth" });
};

let activeIndex = 0;
let scrollFrame = 0;
strip.addEventListener(
  "scroll",
  () => {
    if (scrollFrame) return;
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0;
      const i = sceneIndex();
      if (i === activeIndex) return;
      dotButtons[activeIndex]?.removeAttribute("aria-current");
      dotButtons[i]?.setAttribute("aria-current", "true");
      activeIndex = i;
    });
  },
  { passive: true },
);

dotButtons.forEach((button, i) => button.addEventListener("click", () => goTo(i)));

new ResizeObserver(() => {
  strip.scrollTo({ left: activeIndex * strip.clientWidth, behavior: "auto" });
}).observe(strip);

document.addEventListener("keydown", (e) => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === "Escape" && open) {
    setOpen(false);
    fab.focus();
  } else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && !menu.contains(document.activeElement)) {
    e.preventDefault();
    goTo(activeIndex + (e.key === "ArrowRight" ? 1 : -1));
  }
});

const rubber = (d) => 90 * (1 - Math.exp(-d / 180));

const render = (y) => {
  const p = clamp(-y / sheetHeight, 0, 1);
  sheet.style.transform = `translate3d(0, ${y}px, 0)`;
  cards.style.transform = `translate3d(0, ${(1 - p) * 32}px, 0) scale(${0.96 + 0.04 * p})`;
  cards.style.opacity = String(p);
  dots.style.opacity = String(1 - p);
};

const clearInline = () => {
  sheet.style.removeProperty("transform");
  cards.style.removeProperty("transform");
  cards.style.removeProperty("opacity");
  dots.style.removeProperty("opacity");
};

let drag = null;
let frame = 0;

const offsetFor = (dy) => {
  const y = drag.base + dy;
  if (y > 0) return rubber(y);
  if (y < -sheetHeight) return -sheetHeight - rubber(-sheetHeight - y);
  return y;
};

app.addEventListener(
  "pointerdown",
  (e) => {
    if (e.pointerType === "mouse" || !e.isPrimary || drag) return;
    const live = new DOMMatrixReadOnly(getComputedStyle(sheet).transform).m42;
    const caught = !e.target.closest(".fab") && Math.abs(live - (open ? -sheetHeight : 0)) > 1;
    if (caught) {
      clearTimeout(settleTimer);
      app.classList.add("dragging");
      current = live;
      render(live);
    }
    drag = {
      id: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      axis: null,
      caught,
      base: live,
      samples: [[e.timeStamp, e.clientY]],
    };
  },
  { passive: true },
);

app.addEventListener(
  "pointermove",
  (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x0;
    const dy = e.clientY - drag.y0;
    if (!drag.axis) {
      if (Math.hypot(dx, dy) < 8) return;
      drag.axis = Math.abs(dy) > Math.abs(dx) ? "y" : "x";
      if (drag.axis !== "y") return;
      clearTimeout(settleTimer);
      app.classList.add("dragging");
      try {
        app.setPointerCapture(e.pointerId);
      } catch {}
    }
    if (drag.axis !== "y") return;
    drag.samples.push([e.timeStamp, e.clientY]);
    while (drag.samples.length > 2 && e.timeStamp - drag.samples[0][0] > 100) drag.samples.shift();
    current = offsetFor(e.clientY - drag.y0);
    if (!frame) {
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (drag) render(current);
      });
    }
  },
  { passive: true },
);

const endDrag = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag;
  drag = null;
  if (d.axis !== "y" && !d.caught) return;
  cancelAnimationFrame(frame);
  frame = 0;
  suppressClickUntil = performance.now() + 120;

  const [t0, y0] = d.samples[0];
  const [t1, y1] = d.samples[d.samples.length - 1];
  const velocity = t1 > t0 ? (y1 - y0) / (t1 - t0) : 0;
  const cancelled = e.type === "pointercancel";

  let next;
  if (cancelled || d.axis !== "y") next = open;
  else if (Math.abs(velocity) > 0.35) next = velocity < 0;
  else next = -current > sheetHeight / 2;

  const target = next ? -sheetHeight : 0;
  const distance = Math.abs(target - current);
  const speed = Math.abs(velocity);
  const ms = speed > 0.35 ? (4.5 * distance) / speed : (distance / sheetHeight) * 560;

  render(current);
  app.classList.remove("dragging");
  clearInline();
  setOpen(next, clamp(ms, 200, 560));
};

app.addEventListener("pointerup", endDrag);
app.addEventListener("pointercancel", endDrag);
app.addEventListener("lostpointercapture", (e) => e.target === app && drag?.axis === "y" && endDrag(e));

let wheelSum = 0;
let wheelLockUntil = 0;
let wheelReset = 0;

app.addEventListener(
  "wheel",
  (e) => {
    if (e.ctrlKey || e.shiftKey) return;
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    if (Math.abs(dy) <= Math.abs(e.deltaX)) return;
    const now = performance.now();
    if (now < wheelLockUntil) {
      wheelLockUntil = now + 200;
      return;
    }
    wheelSum += dy;
    clearTimeout(wheelReset);
    wheelReset = setTimeout(() => (wheelSum = 0), 200);
    if ((wheelSum > 40 && !open) || (wheelSum < -40 && open)) {
      setOpen(!open);
      wheelSum = 0;
      wheelLockUntil = now + 450;
    }
  },
  { passive: true },
);

const warmImages = () => {
  document.querySelectorAll('img[loading="lazy"]').forEach((img) => {
    img.loading = "eager";
    img.decode?.().catch(() => {});
  });
};

if (document.readyState === "complete") warmImages();
else addEventListener("load", warmImages, { once: true });
