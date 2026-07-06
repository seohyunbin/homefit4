const STORAGE_KEYS = {
  selectedDate: "homefit_selected_date_v3",
  customVideos: "homefit_custom_videos_v1",
};

const SLOT_CONFIG = [
  { key: "morning", label: "morning", listId: "morningList" },
  { key: "faceMorning", label: "face", listId: "faceMorningList" },
  { key: "night", label: "night", listId: "nightList" },
  { key: "faceNight", label: "face", listId: "faceNightList" },
];

const DEFAULT_VIDEOS = {
  morning: [],
  faceMorning: [],
  night: [],
  faceNight: [],
};

const els = {
  weekBar: document.getElementById("weekBar"),
  selectedDateText: document.getElementById("selectedDateText"),
  selectedDateSubtext: document.getElementById("selectedDateSubtext"),
  dayTitle: document.getElementById("dayTitle"),
  routineGrid: document.getElementById("routineGrid"),
  videoModal: document.getElementById("videoModal"),
  modalBackdrop: document.getElementById("modalBackdrop"),
  closeModal: document.getElementById("closeModal"),
  cancelModal: document.getElementById("cancelModal"),
  videoForm: document.getElementById("videoForm"),
  videoModalSlot: document.getElementById("videoModalSlot"),
  videoTemplate: document.getElementById("videoTemplate"),
  slotButtons: Array.from(document.querySelectorAll(".slot-add")),
  videoLists: {
    morning: document.getElementById("morningList"),
    faceMorning: document.getElementById("faceMorningList"),
    night: document.getElementById("nightList"),
    faceNight: document.getElementById("faceNightList"),
  },
};

const state = {
  today: startOfDay(new Date()),
  selectedDate: loadSelectedDate() ?? startOfDay(new Date()),
  customVideos: loadCustomVideos(),
  activeSlot: "morning",
};

let clockTimer = null;

init();

function init() {
  bindEvents();
  renderAll();
  updateClock();
  clockTimer = window.setInterval(updateClock, 30000);
  registerServiceWorker();
}

function bindEvents() {
  els.slotButtons.forEach((button) => {
    button.addEventListener("click", () => {
      openModal(button.dataset.slot);
    });
  });

  els.closeModal.addEventListener("click", closeModal);
  els.cancelModal.addEventListener("click", closeModal);
  els.modalBackdrop.addEventListener("click", closeModal);

  els.videoForm.addEventListener("submit", handleVideoFormSubmit);

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !els.videoModal.hidden) {
      closeModal();
    }
  });
}

function renderAll() {
  renderWeekBar();
  renderTopSummary();
  renderSlotLists();
}

function renderWeekBar() {
  els.weekBar.innerHTML = "";
  const start = startOfWeek(state.selectedDate);

  for (let index = 0; index < 7; index += 1) {
    const date = addDays(start, index);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "week-day";
    button.setAttribute("aria-label", formatLongDate(date));

    if (isSameDay(date, state.selectedDate)) button.classList.add("selected");
    if (isSameDay(date, state.today)) button.classList.add("today");

    button.addEventListener("click", () => {
      state.selectedDate = startOfDay(date);
      saveSelectedDate(state.selectedDate);
      renderAll();
    });

    const label = document.createElement("span");
    label.className = "week-day-name";
    label.textContent = formatWeekdayShort(date);

    const number = document.createElement("strong");
    number.className = "week-day-number";
    number.textContent = String(date.getDate());

    button.append(label, number);
    els.weekBar.appendChild(button);
  }
}

function renderTopSummary() {
  els.selectedDateText.textContent = formatSelectedDate(state.selectedDate);
  els.selectedDateSubtext.textContent = `Current time ${formatClock(new Date())}`;
  els.dayTitle.textContent = formatWeekdayFull(state.selectedDate);
}

function renderSlotLists() {
  SLOT_CONFIG.forEach((slot) => {
    const container = els.videoLists[slot.key];
    const videos = getVideosForDate(state.selectedDate, slot.key);

    container.innerHTML = "";

    if (!videos.length) {
      const empty = document.createElement("li");
      empty.className = "empty-state";
      empty.textContent = "Tap + to add a video.";
      container.appendChild(empty);
      return;
    }

    const sorted = [...videos].sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));

    sorted.forEach((video) => {
      const node = els.videoTemplate.content.cloneNode(true);
      const item = node.querySelector(".video-card");
      const main = node.querySelector(".video-main");
      const time = node.querySelector(".video-time");
      const title = node.querySelector(".video-title");
      const note = node.querySelector(".video-note");
      const source = node.querySelector(".video-source");
      const remove = node.querySelector(".video-delete");

      time.textContent = formatTimeLabel(video.time);
      title.textContent = video.title;
      note.textContent = video.memo?.trim() || " ";
      source.textContent = video.source === "custom" ? "Saved" : "YouTube";

      main.addEventListener("click", () => {
        window.open(resolveVideoUrl(video), "_blank", "noopener,noreferrer");
      });

      if (video.source === "custom") {
        remove.addEventListener("click", (event) => {
          event.stopPropagation();
          removeVideo(video.id, state.selectedDate, slot.key);
        });
      } else {
        remove.hidden = true;
      }

      item.dataset.source = video.source;
      item.dataset.slot = slot.key;
      container.appendChild(node);
    });
  });
}

function getVideosForDate(date, slotKey) {
  const dateKey = formatDateKey(date);
  const custom = state.customVideos[dateKey]?.[slotKey] ?? [];
  return [...DEFAULT_VIDEOS[slotKey], ...custom];
}

function openModal(slotKey) {
  state.activeSlot = slotKey;
  els.videoModalSlot.textContent = `${slotKey} / ${formatLongDate(state.selectedDate)}`;
  els.videoForm.reset();
  els.videoModal.hidden = false;
  els.modalBackdrop.hidden = false;
  requestAnimationFrame(() => {
    const firstInput = els.videoForm.querySelector("input[name='title']");
    firstInput?.focus();
  });
}

function closeModal() {
  els.videoModal.hidden = true;
  els.modalBackdrop.hidden = true;
  els.videoForm.reset();
}

function handleVideoFormSubmit(event) {
  event.preventDefault();
  const formData = new FormData(els.videoForm);
  const title = String(formData.get("title") ?? "").trim();
  const url = String(formData.get("url") ?? "").trim();
  const time = String(formData.get("time") ?? "").trim();
  const memo = String(formData.get("memo") ?? "").trim();

  if (!title || !time) return;

  const dateKey = formatDateKey(state.selectedDate);
  const next = structuredCloneSafe(state.customVideos);
  next[dateKey] ??= {};
  next[dateKey][state.activeSlot] ??= [];
  next[dateKey][state.activeSlot].push({
    id: createId(),
    title,
    url,
    time,
    memo,
    source: "custom",
  });

  state.customVideos = next;
  saveCustomVideos(next);
  closeModal();
  renderSlotLists();
}

function removeVideo(videoId, date, slotKey) {
  const dateKey = formatDateKey(date);
  const next = structuredCloneSafe(state.customVideos);
  const current = next[dateKey]?.[slotKey] ?? [];

  if (!next[dateKey]) return;

  next[dateKey][slotKey] = current.filter((video) => video.id !== videoId);

  if (!next[dateKey][slotKey].length) {
    delete next[dateKey][slotKey];
  }

  if (next[dateKey] && Object.keys(next[dateKey]).length === 0) {
    delete next[dateKey];
  }

  state.customVideos = next;
  saveCustomVideos(next);
  renderSlotLists();
}

function resolveVideoUrl(video) {
  const url = video.url?.trim();
  if (url) return url;
  const query = video.title?.trim() || "homefit workout";
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

function formatSelectedDate(date) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function formatLongDate(date) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function formatWeekdayShort(date) {
  return new Intl.DateTimeFormat("en-US", { weekday: "short" })
    .format(date)
    .toUpperCase();
}

function formatWeekdayFull(date) {
  return new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(date);
}

function formatClock(date) {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function formatTimeLabel(timeString) {
  const [hours, minutes] = String(timeString).split(":").map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

function timeToMinutes(timeString) {
  const [hours, minutes] = String(timeString)
    .split(":")
    .map((value) => Number(value) || 0);
  return hours * 60 + minutes;
}

function startOfDay(date) {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

function startOfWeek(date) {
  const day = startOfDay(date).getDay();
  return addDays(date, -day);
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return startOfDay(next);
}

function isSameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate()
  );
}

function formatDateKey(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function loadSelectedDate() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.selectedDate);
    if (!raw) return null;
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? null : startOfDay(parsed);
  } catch {
    return null;
  }
}

function saveSelectedDate(date) {
  localStorage.setItem(STORAGE_KEYS.selectedDate, date.toISOString());
}

function loadCustomVideos() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.customVideos);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveCustomVideos(data) {
  localStorage.setItem(STORAGE_KEYS.customVideos, JSON.stringify(data));
}

function structuredCloneSafe(value) {
  if (typeof structuredClone === "function") {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value));
}

function createId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `video-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function updateClock() {
  if (!state.selectedDate) return;
  els.selectedDateSubtext.textContent = `Current time ${formatClock(new Date())}`;
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
