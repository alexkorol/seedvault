"use strict";
const $ = id => document.getElementById(id);
const PAGE_SIZE = 28, SAVE_KEY = "seedvault.v2.saved-styles", MIX_KEY = "seedvault.v2.mix", MIX_LIMIT = 3;

const QUICK_CHIPS = [
  { label: "All", q: "", aesthetic: "" },
  { label: "Cyberpunk", q: "", aesthetic: "Cyberpunk" },
  { label: "Dreamcore", q: "", aesthetic: "Dreamcore" },
  { label: "Ink & Etching", q: "ink", aesthetic: "" },
  { label: "Chiaroscuro", q: "chiaroscuro", aesthetic: "" },
  { label: "Stained Glass", q: "stained glass", aesthetic: "" },
  { label: "3D & Clay", q: "3d", aesthetic: "" },
  { label: "Grayscale", q: "grayscale", aesthetic: "" },
  { label: "Eldritch", q: "eldritch", aesthetic: "" },
  { label: "Whimsical", q: "whimsical", aesthetic: "" },
  { label: "Anime & Manga", q: "anime", aesthetic: "" },
  { label: "Coloring Book", q: "coloring book", aesthetic: "" }
];

// Fallback named-color hex lookup before pixel sampling completes
const COLOR_HEX = {
  "black": "#141418", "white": "#f2f2f5", "gray": "#84868f", "grey": "#84868f",
  "gray green": "#6d7f74", "dusty pink": "#c88d94", "brown": "#724e3a",
  "red": "#dc3535", "crimson": "#b91c3c", "magenta": "#e03694", "hot pink": "#ff3b9a",
  "pink": "#eb7aa8", "orange": "#ee7b30", "gold": "#d9a441", "amber": "#e29526",
  "yellow": "#ebd047", "green": "#3c9d64", "emerald": "#1f9d73", "teal": "#268b94",
  "cyan": "#32b8d6", "electric blue": "#2575fc", "blue": "#3668d9", "cobalt": "#264ec9",
  "navy": "#1c2d5a", "violet": "#7c4dff", "purple": "#8747c7", "lavender": "#b695e8",
  "cream": "#ece4d0", "ivory": "#f4efe2", "beige": "#cbbba0", "ochre": "#c48837"
};

let saved = readSaved(), savedOnly = false, previousFilters = null;
let items = [], filtered = [], limit = PAGE_SIZE, viewed = null, frame = 0, opener = null, originCode = null, viewerList = [];
let styleSuggestions = {}, plotter = null, antiNayOnly = false;
const axes = ["lighting", "mood", "era"];
const facetSets = new Map(), facetLabels = new Map();
const filters = { q: "query", aesthetic: "aesthetic", medium: "medium-filter",
  lighting: "lighting-filter", mood: "mood-filter", era: "era-filter" };
let mediumIndex = null, mediumCodeSets = new Map(), mediumLabelById = new Map();
let mix = new Map(), mixSw = "";
const swatchCache = new Map();
const params = new URLSearchParams(location.search);
const exactIntents = new Set(["coloring book", "children s book", "eldritch", "horror", "cybernetic"]);

function readSaved() {
  try {
    const data = JSON.parse(localStorage.getItem(SAVE_KEY) || "[]");
    return new Set(Array.isArray(data) ? data.filter(x => typeof x === "string" && /^\d{1,12}$/.test(x)) : []);
  } catch { return new Set(); }
}

const normalize = s => s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();
const node = (tag, text, props = {}) => Object.assign(document.createElement(tag), text === null ? props : { textContent: text, ...props });
const btn = (label, onclick, other = {}) => node("button", label, { type: "button", onclick, ...other });
const image = (o, i, alt) => node("img", null, { src: "data/images/" + o.code + "/" + (i + 1) + ".webp", loading: "lazy", decoding: "async", alt });
const pickText = o => "--sref " + o.code;
function say(s) { $("status").textContent = s; }

// Preserve user-authored titles verbatim; strip robotic " · <color>" suffix on auto-generated titles since swatches show palette visually
function displayTitle(o) {
  if (!o.title) return "SREF " + o.code;
  if (o.title.includes(" · ")) {
    const [head, tail] = o.title.split(" · ");
    if (COLOR_HEX[tail.trim().toLowerCase()]) return head.trim();
  }
  return o.title;
}

function subLabel(o) {
  if (o.aesthetics?.length) return o.aesthetics.slice(0, 2).join(" · ");
  const nonColor = (o.headlineTags || o.tags || []).filter(t => !COLOR_HEX[t.toLowerCase()] && normalize(t) !== normalize(displayTitle(o)));
  return nonColor.slice(0, 2).join(" · ") || "Midjourney V9";
}

// Sample 4 real perceptual color swatches from the loaded cover image via tiny 12x12 offscreen canvas
const sampleCanvas = document.createElement("canvas");
sampleCanvas.width = 12; sampleCanvas.height = 12;
const sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });

function fallbackSwatches(o) {
  const hits = [];
  for (const t of o.tags || []) {
    const hex = COLOR_HEX[t.toLowerCase()];
    if (hex && !hits.includes(hex)) hits.push(hex);
    if (hits.length === 4) break;
  }
  while (hits.length < 4) hits.push(["#27272f", "#52525e", "#9494a1", "#d4d4dc"][hits.length]);
  return hits;
}

function extractSwatchesFromImg(imgEl, code) {
  if (swatchCache.has(code)) return swatchCache.get(code);
  try {
    sampleCtx.drawImage(imgEl, 0, 0, 12, 12);
    const { data } = sampleCtx.getImageData(0, 0, 12, 12);
    const buckets = [];
    for (let i = 0; i < data.length; i += 12) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      buckets.push([r, g, b]);
    }
    // Pick 4 maximally distinct colors by greedy RGB distance
    const chosen = [buckets[0]];
    while (chosen.length < 4) {
      let best = buckets[0], bestDist = -1;
      for (const c of buckets) {
        const minD = Math.min(...chosen.map(p => (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2 + (c[2] - p[2]) ** 2));
        if (minD > bestDist) { bestDist = minD; best = c; }
      }
      chosen.push(best);
    }
    // Sort dark to light for visual harmony
    chosen.sort((a, b) => (0.299 * a[0] + 0.587 * a[1] + 0.114 * a[2]) - (0.299 * b[0] + 0.587 * b[1] + 0.114 * b[2]));
    const hexes = chosen.map(([r, g, b]) => "#" + [r, g, b].map(v => v.toString(16).padStart(2, "0")).join(""));
    swatchCache.set(code, hexes);
    return hexes;
  } catch {
    return null;
  }
}

function renderSwatchNodes(container, hexes) {
  container.replaceChildren(...hexes.map(h => {
    const d = node("span", null, { className: "swatch-dot" });
    d.style.backgroundColor = h;
    return d;
  }));
}

async function copyText(str) {
  try {
    await navigator.clipboard.writeText(str);
    return true;
  } catch {
    const fallback = $("copy-dialog");
    $("copy-text").value = str;
    fallback.showModal();
    $("copy-text").select();
    return false;
  }
}

function srefChip(o, fullLabel = false) {
  let timer;
  const labelText = fullLabel ? "--sref " + o.code : o.code;
  const b = btn(null, async (e) => {
    e.stopPropagation();
    const s = pickText(o);
    if (!(await copyText(s))) return;
    b.classList.add("is-copied");
    span.textContent = "Copied";
    say("Copied " + s);
    clearTimeout(timer);
    timer = setTimeout(() => {
      b.classList.remove("is-copied");
      span.textContent = labelText;
    }, 1500);
  }, { className: fullLabel ? "primary-copy-btn" : "sref-chip", title: "Copy --sref " + o.code });
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  const p = document.createElementNS(svg.namespaceURI, "path");
  p.setAttribute("d", "M5.5 5.5h7v8h-7zM3.5 10.5h-1v-8h7v1");
  svg.append(p);
  const span = node("span", labelText);
  if (!fullLabel) b.append(svg);
  b.append(span);
  b.setAttribute("aria-label", "Copy SREF " + o.code);
  return b;
}

function saveIconBtn(o, withLabel = false) {
  const b = btn(null, (e) => { e.stopPropagation(); toggleSaved(o, b); }, { className: withLabel ? "ghost-btn" : "glass-icon-btn" });
  b.dataset.save = o.code;
  b.dataset.styleTitle = displayTitle(o);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", "M4 2.2h8v11.6l-4-2.9-4 2.9z");
  svg.append(path);
  b.append(svg);
  if (withLabel) b.append(node("span", saved.has(o.code) ? "Saved" : "Save"));
  syncSaveBtn(b);
  return b;
}

function syncSaveBtn(b) {
  const active = saved.has(b.dataset.save);
  b.setAttribute("aria-pressed", String(active));
  b.setAttribute("aria-label", (active ? "Unsave " : "Save ") + b.dataset.styleTitle);
  const sp = b.querySelector("span");
  if (sp) sp.textContent = active ? "Saved" : "Save";
  b.closest(".floating-tools")?.classList.toggle("has-active", active || mix.has(b.dataset.save));
}

function toggleSaved(o, b) {
  if (saved.has(o.code)) saved.delete(o.code); else saved.add(o.code);
  try { localStorage.setItem(SAVE_KEY, JSON.stringify([...saved])); } catch {}
  if (savedOnly) render(); else syncSaved();
  say((saved.has(o.code) ? "Saved " : "Removed ") + displayTitle(o));
}

function syncSaved() {
  $("saved-count").textContent = saved.size.toLocaleString();
  $("saved-view").setAttribute("aria-pressed", String(savedOnly));
  for (const b of document.querySelectorAll("button[data-save]")) syncSaveBtn(b);
}

// Style Mixer
function mixSuffix() {
  if (!mix.size) return "";
  const weighted = mix.size > 1 && new Set(mix.values()).size > 1;
  const base = "--sref " + [...mix].map(([code, w]) => weighted ? code + "::" + w : code).join(" ");
  return mixSw ? base + " --sw " + mixSw : base;
}

function mixIconBtn(o, withLabel = false) {
  const b = btn(null, (e) => { e.stopPropagation(); toggleMix(o); }, { className: withLabel ? "ghost-btn" : "glass-icon-btn" });
  b.dataset.mix = o.code;
  const span = node("span", mix.has(o.code) ? "In Mix" : "+ Mix");
  b.append(span);
  syncMixBtn(b);
  return b;
}

function syncMixBtn(b) {
  const code = b.dataset.mix;
  const active = mix.has(code);
  b.setAttribute("aria-pressed", String(active));
  b.querySelector("span").textContent = active ? "In Mix" : "+ Mix";
  b.closest(".card")?.classList.toggle("is-mixed", active);
  b.closest(".floating-tools")?.classList.toggle("has-active", active || saved.has(code));
}

function toggleMix(o) {
  if (mix.has(o.code)) {
    mix.delete(o.code);
  } else {
    if (mix.size >= MIX_LIMIT) {
      say("Mixer holds up to 3 styles. Remove one first.");
      return;
    }
    mix.set(o.code, 1);
  }
  try { sessionStorage.setItem(MIX_KEY, JSON.stringify([...mix])); } catch {}
  syncMixUI();
}

function syncMixUI() {
  for (const b of document.querySelectorAll("button[data-mix]")) syncMixBtn(b);
  $("mix-dock").hidden = mix.size === 0;
  $("mix-count").textContent = String(mix.size);
  $("mix-code-preview").textContent = mixSuffix();
  $("mix-thumbs").replaceChildren(...[...mix.keys()].map(code => {
    const o = items.find(x => x.code === code);
    return o ? image(o, o.cover, "") : node("span", "");
  }));
  if ($("mixer-dialog").open) renderMixerModal();
}

function renderMixerModal() {
  const weighted = mix.size > 1;
  $("mix-cards").replaceChildren(...[...mix].map(([code, w]) => {
    const o = items.find(x => x.code === code);
    const box = node("div", null, { className: "mix-card" });
    const head = node("div", null, { className: "mix-card-head" });
    head.append(node("strong", displayTitle(o)), btn("Remove", () => { mix.delete(code); syncMixUI(); if (!mix.size) $("mixer-dialog").close(); }, { className: "clear-btn" }));
    const quad = node("div", null, { className: "mix-card-quad" });
    for (let i = 0; i < 4; i++) quad.append(image(o, i, ""));
    box.append(head, quad);
    if (weighted) {
      const row = node("div", null, { className: "mix-weight-row" });
      const val = node("strong", "::" + w);
      const slider = node("input", null, { type: "range", min: "1", max: "5", step: "1", value: String(w) });
      slider.oninput = () => {
        mix.set(code, Number(slider.value));
        val.textContent = "::" + slider.value;
        $("mix-output").value = mixSuffix();
        $("mix-code-preview").textContent = mixSuffix();
      };
      row.append(node("span", "Weight"), slider, val);
      box.append(row);
    }
    return box;
  }));
  $("mix-output").value = mixSuffix();
  for (const chip of document.querySelectorAll(".sw-chip")) {
    chip.setAttribute("aria-pressed", String(chip.dataset.sw === mixSw));
  }
}

// Medium-Separated + Abstention-Safe similar styles (falls back cleanly when index absent)
function relatedStyles(target, k = 4) {
  if (mediumIndex && mediumIndex.neighbors) {
    const entry = mediumIndex.neighbors[target.code];
    if (entry) {
      const byCode = new Map(items.map(x => [x.code, x]));
      const out = [];
      for (const rec of (entry.similar || []).slice(0, k)) {
        const hit = byCode.get(rec.code);
        if (hit) out.push({ item: hit, media: rec.media || [], verified: Boolean(rec.verified) });
      }
      // A medium abstention can still have independently reviewed style suggestions.
      // Never supplement a partial list or claim a verified medium for these links.
      if (entry.similar?.length === 0 &&
          ["visual_none_or_mixed", "low_visual_medium_confidence", "safety_filter_abstained"].includes(entry.abstention)) {
        const codes = styleSuggestions[target.code];
        if (Array.isArray(codes)) {
          for (const code of new Set(codes)) {
            if (out.length >= k) break;
            const hit = byCode.get(code);
            if (hit && code !== target.code) out.push({ item: hit, media: [], verified: false });
          }
          if (out.length) return { items: out, suggested: true, abstained: false, reason: entry.abstention };
        }
      }
      return { items: out, abstained: out.length === 0, reason: entry.abstention || null };
    }
  }
  const baseSet = target.tagSet;
  const scored = [];
  for (const cand of items) {
    if (cand.code === target.code) continue;
    let inter = 0;
    for (const t of baseSet) if (cand.tagSet.has(t)) inter++;
    if (!inter) continue;
    const score = inter / (baseSet.size + cand.tagSet.size - inter);
    scored.push([score, cand]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  return { items: scored.slice(0, k).map(x => ({ item: x[1], media: [], verified: false })), abstained: false, reason: null };
}

// Viewer modal
function showFrame(next) {
  frame = (next + 4) % 4;
  const img = image(viewed, frame, displayTitle(viewed) + " · example " + (frame + 1));
  img.loading = "eager"; img.draggable = false;
  $("viewer-stage").replaceChildren(img);
  for (const [i, thumb] of [...$("viewer-thumbs").children].entries()) {
    if (i === frame) thumb.setAttribute("aria-current", "true"); else thumb.removeAttribute("aria-current");
  }
}

function showStyle(o, i) {
  viewed = o;
  $("viewer-title").textContent = displayTitle(o);
  $("viewer-title").title = displayTitle(o);
  $("viewer-info").scrollTop = 0;
  const description = $("viewer-description");
  description.textContent = typeof o.description === "string" ? o.description : "";
  description.hidden = !description.textContent;
  renderSwatchNodes($("viewer-swatches"), swatchCache.get(o.code) || fallbackSwatches(o));
  $("viewer-copy").replaceChildren(srefChip(o, true));
  $("viewer-mix").replaceChildren(mixIconBtn(o, true));
  $("viewer-save").replaceChildren(saveIconBtn(o, true));
  const url = new URLSearchParams(params);
  url.set("card", o.code);
  $("viewer-link").href = "?" + url;

  const metadata = axes.flatMap(axis => {
    const labels = (o.facets?.[axis[0]] || []).map(id => facetLabels.get(id)).filter(Boolean);
    return labels.length ? [axis[0].toUpperCase() + axis.slice(1) + ": " + labels.join(", ")] : [];
  });
  $("viewer-facets").textContent = metadata.join(" · ");
  $("viewer-facets").hidden = !metadata.length;
  const match = plotter?.styles?.[o.code];
  $("plotter-match").hidden = !match;
  if (match) {
    $("plotter-formulas").textContent = match.formulas.slice(0, 3).map(n => plotter.plotter_formulas[n - 1]).join(" · ");
    const copy = $("plotter-copy");
    copy.textContent = "Copy command";
    copy.onclick = async () => {
      const cmd = "uv run --project ~/Code/plotter-art --frozen python tools/seedvault_to_reimagine16.py" +
        " --sref " + o.code + " --frame " + (frame + 1) + " --formulas auto --out out/sv-" + o.code;
      if (await copyText(cmd)) {
        copy.textContent = "Copied";
        setTimeout(() => { copy.textContent = "Copy command"; }, 1400);
      }
    };
  }

  // Clickable descriptor pills (case-insensitively deduped) that jump straight to that search term!
  const seenTags = new Set();
  const uniqueTags = [...(o.aesthetics || []), ...(o.tags || [])].filter(t => {
    const k = normalize(t);
    if (!k || seenTags.has(k)) return false;
    seenTags.add(k);
    return true;
  });
  $("viewer-tags").replaceChildren(...uniqueTags.slice(0, 24).map(t =>
    btn(t, () => {
      $("viewer").close();
      $("query").value = t;
      $("aesthetic").value = "";
      limit = PAGE_SIZE;
      render();
    }, { className: "tag-pill" })
  ));

  $("viewer-thumbs").replaceChildren(...[0, 1, 2, 3].map(j => {
    const b = btn(null, () => showFrame(j), { className: "viewer-thumb" });
    b.setAttribute("aria-label", "Show example " + (j + 1));
    const thumbImg = image(o, j, "");
    thumbImg.draggable = false;
    b.append(thumbImg);
    return b;
  }));

  // Render Medium-Aware Related SREFs (honestly abstaining on low-evidence styles)
  const relResult = relatedStyles(o, 4);
  $("viewer").querySelector(".similar-label").textContent = relResult.suggested
    ? "Similar styles · unverified" : "Visually Related SREFs";
  if (relResult.items.length) {
    $("viewer-similar").replaceChildren(...relResult.items.map(({ item: rel, media, verified }) => {
      const tip = media.length ? displayTitle(rel) + " (" + media.join(", ") + (verified ? " [verified]" : "") + ")" : displayTitle(rel);
      const b = btn(null, () => showStyle(rel, rel.cover), { className: "similar-item" + (verified ? " is-verified-medium" : ""), title: tip });
      b.append(image(rel, rel.cover, displayTitle(rel)), node("span", rel.code));
      return b;
    }));
  } else {
    $("viewer-similar").replaceChildren(
      node("p", "No close medium sibling verified for this style yet.", { className: "similar-abstained" })
    );
  }

  const at = viewerList.findIndex(x => x.code === o.code);
  $("style-prev").setAttribute("aria-disabled", String(at <= 0));
  $("style-next").setAttribute("aria-disabled", String(at < 0 || at === viewerList.length - 1));
  showFrame(i);
}

function openViewer(o, i, trigger) {
  opener = trigger; originCode = o.code;
  viewerList = filtered.slice();
  if (!viewerList.some(x => x.code === o.code)) viewerList = [o];
  resetWheelState();
  showStyle(o, i);
  if (!$("viewer").open) $("viewer").showModal();
}

function moveStyle(step) {
  const at = viewerList.findIndex(x => x.code === viewed.code), next = viewerList[at + step];
  if (next) showStyle(next, next.cover);
}

// Midjourney-style wheel stepping over the image stage:
// Down: frames 0 -> 1 -> 2 -> 3 -> next filtered set frame 0 (clamped at end).
// Up:   frames 3 -> 2 -> 1 -> 0 -> previous filtered set frame 3 (clamped at start).
const WHEEL_THRESHOLD = 40;
const WHEEL_COOLDOWN_DISCRETE_MS = 110;
const WHEEL_COOLDOWN_TRACKPAD_MS = 240;
const WHEEL_RESET_MS = 200;
let wheelAccum = 0;
let wheelDir = 0;
let lastWheelEventAt = 0;
let lastWheelStepAt = 0;
let lastStepCooldownMs = WHEEL_COOLDOWN_DISCRETE_MS;

function resetWheelState() {
  wheelAccum = 0;
  wheelDir = 0;
  lastWheelEventAt = 0;
  lastWheelStepAt = 0;
  lastStepCooldownMs = WHEEL_COOLDOWN_DISCRETE_MS;
}

function stepWheelFrame(dir) {
  if (!viewed || !viewerList.length) return;
  const at = viewerList.findIndex(x => x.code === viewed.code);
  if (dir > 0) {
    if (frame < 3) {
      showFrame(frame + 1);
    } else if (at >= 0 && at < viewerList.length - 1) {
      showStyle(viewerList[at + 1], 0);
    }
  } else if (dir < 0) {
    if (frame > 0) {
      showFrame(frame - 1);
    } else if (at > 0) {
      showStyle(viewerList[at - 1], 3);
    }
  }
}

$("viewer-prev").onclick = () => showFrame(frame - 1);
$("viewer-next").onclick = () => showFrame(frame + 1);
$("style-prev").onclick = () => moveStyle(-1);
$("style-next").onclick = () => moveStyle(1);

// Prevent rapid/double-click or slight drag on viewer media/arrows from highlighting the image or page.
const viewerStageShell = document.querySelector(".viewer-stage-shell");
const viewerNav = document.querySelector(".viewer-nav");
for (const el of [viewerStageShell, viewerNav]) {
  if (!el) continue;
  el.addEventListener("mousedown", e => {
    if (e.button === 0) e.preventDefault();
  });
  el.addEventListener("dragstart", e => e.preventDefault());
}

viewerStageShell?.addEventListener("wheel", e => {
  if (!viewerDialog.open || !viewed || e.ctrlKey || e.metaKey) return;
  const scale = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
  const dy = e.deltaY * scale;
  const dx = e.deltaX * scale;
  if (Math.abs(dy) < 0.01 || Math.abs(dx) > Math.abs(dy)) return;

  e.preventDefault();
  e.stopPropagation();

  const now = performance.now();
  const dir = dy > 0 ? 1 : -1;
  if (dir !== wheelDir || now - lastWheelEventAt > WHEEL_RESET_MS) {
    wheelAccum = 0;
    wheelDir = dir;
  }
  lastWheelEventAt = now;

  if (now - lastWheelStepAt < lastStepCooldownMs) return;

  const absDy = Math.abs(dy);
  wheelAccum += absDy;
  if (wheelAccum >= WHEEL_THRESHOLD) {
    wheelAccum = 0;
    lastWheelStepAt = now;
    lastStepCooldownMs = absDy >= 60 ? WHEEL_COOLDOWN_DISCRETE_MS : WHEEL_COOLDOWN_TRACKPAD_MS;
    stepWheelFrame(dir);
  }
}, { passive: false });

const viewerDialog = $("viewer");
let backdropPress = false;

function isViewerBackdrop(e) {
  if (e.target !== viewerDialog) return false;
  const { left, top, right, bottom } = viewerDialog.getBoundingClientRect();
  return e.clientX < left || e.clientX >= right || e.clientY < top || e.clientY >= bottom;
}

viewerDialog.addEventListener("pointerdown", e => {
  backdropPress = e.isPrimary && e.button === 0 && isViewerBackdrop(e);
});
viewerDialog.addEventListener("pointercancel", () => { backdropPress = false; });
viewerDialog.addEventListener("click", e => {
  const dismiss = backdropPress && isViewerBackdrop(e);
  backdropPress = false;
  if (dismiss && viewerDialog.open) viewerDialog.close();
});
viewerDialog.addEventListener("close", () => {
  if (viewerDialog.open) return;
  backdropPress = false;
  resetWheelState();
  if (opener?.isConnected) opener.focus({ preventScroll: true });
  else if (document.activeElement === document.body) {
    (document.querySelector(`.card[data-code="${CSS.escape(originCode || "")}"] .hero`) || $("query")).focus({ preventScroll: true });
  }
  opener = null;
  originCode = null;
  if (params.has("card")) {
    params.delete("card");
    const qs = params.toString();
    history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
  }
});
$("viewer").addEventListener("keydown", e => {
  if (!viewerDialog.open || !viewed || e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === "Escape") {
    e.preventDefault();
    viewerDialog.close();
    return;
  }
  // Leave typing, native activation and widget-specific arrow behavior alone.
  const target = e.target;
  if (target.isContentEditable || target.closest?.("input, textarea, select, button, a[href], summary, [role=button], [role=tab], [role=slider], [role=spinbutton], [role=checkbox], [role=switch], [role=combobox], [role=listbox], [role=textbox], [role=radio], [role=menuitem]")) return;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    moveStyle(e.key === "ArrowLeft" ? -1 : 1);
  } else if (e.key === " " || e.key === "Spacebar") {
    e.preventDefault();
    showFrame(frame + 1);
  }
});

// Studio Card Builder
function card(o) {
  const cover = o.cover;
  const art = node("article", null, { className: "card" + (mix.has(o.code) ? " is-mixed" : "") });
  art.dataset.code = o.code;

  const frameWrap = node("div", null, { className: "art-frame" });
  const tools = node("div", null, { className: "floating-tools" + ((saved.has(o.code) || mix.has(o.code)) ? " has-active" : "") });
  tools.append(mixIconBtn(o, false), saveIconBtn(o, false));

  const hero = btn(null, () => openViewer(o, cover, hero), { className: "hero" });
  hero.setAttribute("aria-label", "View " + displayTitle(o));
  const heroImg = image(o, cover, displayTitle(o));
  hero.append(heroImg);

  const swatchesEl = node("div", null, { className: "swatches" });
  renderSwatchNodes(swatchesEl, swatchCache.get(o.code) || fallbackSwatches(o));
  heroImg.addEventListener("load", () => {
    const sampled = extractSwatchesFromImg(heroImg, o.code);
    if (sampled) renderSwatchNodes(swatchesEl, sampled);
  }, { once: true });

  const strip = node("div", null, { className: "strip" });
  for (const i of [0, 1, 2, 3].filter(idx => idx !== cover)) {
    const mini = btn(null, () => openViewer(o, i, mini), { className: "mini" });
    mini.setAttribute("aria-label", "View example " + (i + 1) + " for " + displayTitle(o));
    mini.append(image(o, i, ""));
    strip.append(mini);
  }

  frameWrap.append(tools, hero, strip);

  const meta = node("div", null, { className: "card-meta" });
  const titleRow = node("div", null, { className: "card-title-row" });
  titleRow.append(node("h3", displayTitle(o)), swatchesEl);

  const bottomRow = node("div", null, { className: "card-bottom-row" });
  bottomRow.append(node("span", subLabel(o), { className: "card-subtag" }), srefChip(o, false));

  meta.append(titleRow, bottomRow);
  art.append(frameWrap, meta);
  return art;
}

function findTerms(input) {
  return normalize(input)
    .replace(/\b(?:greyscale|black and white|black white|b w)\b/g, "grayscale")
    .replace(/\beldrich\b/g, "eldritch")
    .replace(/\b(?:children s|childrens|children|picture) books?\b/g, "children s book")
    .replace(/\b(?:coloring|colouring) books?\b/g, "coloring book")
    .match(/\b(?:children s book|coloring book)\b|[a-z0-9]+/g) || [];
}

function setFilters(values = {}) {
  for (const [key, id] of Object.entries(filters)) {
    const el = $(id);
    el.value = values[key] || "";
    if (el.selectedIndex === -1) el.selectedIndex = 0;
  }
  antiNayOnly = !$("anti-nay-toggle").hidden && values.clean === "1";
}

function syncFilters() {
  for (const [key, id] of Object.entries(filters)) {
    const el = $(id);
    if (el.value) params.set(key, el.value);
    else params.delete(key);
    if (el.tagName === "SELECT") {
      el.toggleAttribute("data-active", !!el.value);
      el.title = el.selectedOptions[0]?.text || "";
    }
  }
  $("anti-nay-toggle").setAttribute("aria-pressed", String(antiNayOnly));
  if (antiNayOnly) params.set("clean", "1");
  else params.delete("clean");
  params.sort();
  const query = params.size ? "?" + params : "";
  if (query !== location.search) history.replaceState(null, "", location.pathname + query + location.hash);
}

function syncChipStates() {
  const q = $("query").value.trim().toLowerCase();
  const aes = $("aesthetic").value;
  const med = $("medium-filter").value || antiNayOnly || axes.some(axis => $(axis + "-filter").value);
  for (const c of $("chip-bar").children) {
    const active = !savedOnly && !med && c.dataset.q === q && c.dataset.aesthetic === aes;
    c.setAttribute("aria-pressed", String(active));
  }
  $("reset").hidden = !q && !aes && !med && !savedOnly;
  $("slash-hint").hidden = Boolean(q || aes || med);
}

const sentinel = $("more-sentinel"), more = $("more");
const observer = "IntersectionObserver" in window
  ? new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) appendPage(); }, { rootMargin: "0px 0px 640px 0px" })
  : null;

function watchMore() {
  const remaining = limit < filtered.length;
  if (observer) {
    observer.disconnect();
    sentinel.hidden = !remaining;
    if (remaining) observer.observe(sentinel);
  }
  more.hidden = !remaining || !!observer;
}

function appendPage() {
  const start = limit;
  if (start >= filtered.length) return;
  limit = Math.min(start + PAGE_SIZE, filtered.length);
  $("grid").append(...filtered.slice(start, limit).map(card));
  watchMore();
}

function filterStyles(all) {
  const terms = findTerms($("query").value);
  const aesthetic = $("aesthetic").value;
  const mediumSlot = $("medium-filter") ? $("medium-filter").value : "";
  const medSet = mediumSlot ? mediumCodeSets.get(mediumSlot) : null;
  const light = facetSets.get($("lighting-filter").value);
  const mood = facetSets.get($("mood-filter").value);
  const era = facetSets.get($("era-filter").value);
  return all.filter(o => (!aesthetic || o.aesthetics?.includes(aesthetic)) &&
    (!medSet || medSet.has(o.code)) && (!light || light.has(o.code)) &&
    (!mood || mood.has(o.code)) && (!era || era.has(o.code)) &&
    (!antiNayOnly || o.facets?.nr === 0) &&
    (!terms.length || terms.every(t => exactIntents.has(t) ? o.intents.has(t) : o.hay.includes(t))));
}

function render() {
  const all = savedOnly ? items.filter(o => saved.has(o.code)) : items;
  filtered = filterStyles(all);
  syncFilters();
  $("count").textContent = filtered.length === items.length
    ? items.length.toLocaleString() + " V9 styles"
    : filtered.length.toLocaleString() + " / " + all.length.toLocaleString() + " styles";
  $("grid").replaceChildren(...(filtered.length ? filtered.slice(0, limit).map(card) : [node("p", savedOnly ? "No saved styles yet. Bookmark any card to build your set." : "No matching styles. Try another medium, mood, or aesthetic.", { className: "empty" })]));
  $("grid").setAttribute("aria-busy", "false");
  watchMore();
  syncSaved();
  syncChipStates();
}

// Build Quick Filter Chips
$("chip-bar").replaceChildren(...QUICK_CHIPS.map(ch => {
  const b = btn(ch.label, () => {
    savedOnly = false;
    if (!ch.q && !ch.aesthetic) setFilters();
    $("query").value = ch.q;
    $("aesthetic").value = ch.aesthetic;
    limit = PAGE_SIZE;
    render();
  }, { className: "filter-chip" });
  b.dataset.q = ch.q;
  b.dataset.aesthetic = ch.aesthetic;
  return b;
}));

$("query").addEventListener("input", () => { savedOnly = false; limit = PAGE_SIZE; render(); });
function applyFilter() {
  savedOnly = false;
  limit = PAGE_SIZE;
  render();
}
for (const select of document.querySelectorAll(".filter-rail select")) select.onchange = applyFilter;
$("anti-nay-toggle").onclick = () => { antiNayOnly = !antiNayOnly; applyFilter(); };
$("reset").onclick = () => { setFilters(); applyFilter(); $("query").focus(); };

window.addEventListener("keydown", e => {
  if (e.key === "/" && document.activeElement !== $("query") && !$("viewer").open && !$("mixer-dialog").open) {
    e.preventDefault();
    $("query").focus();
  }
});

$("saved-view").onclick = () => {
  if (!items.length) return;
  if (!savedOnly) {
    previousFilters = Object.fromEntries(params);
    setFilters();
    savedOnly = true;
  } else {
    savedOnly = false;
    if (previousFilters) setFilters(previousFilters);
  }
  limit = PAGE_SIZE;
  render();
};

$("roll-mix").onclick = () => {
  if (items.length < 2) return;
  mix.clear();
  const a = items[Math.floor(Math.random() * items.length)];
  let b = items[Math.floor(Math.random() * items.length)];
  let guard = 0;
  while ((b.code === a.code || (a.aesthetics?.[0] && a.aesthetics?.[0] === b.aesthetics?.[0])) && guard++ < 25) {
    b = items[Math.floor(Math.random() * items.length)];
  }
  mix.set(a.code, 2);
  mix.set(b.code, 1);
  syncMixUI();
  $("mixer-dialog").showModal();
  renderMixerModal();
};

$("open-mix").onclick = () => { renderMixerModal(); $("mixer-dialog").showModal(); };
$("clear-mix").onclick = () => { mix.clear(); syncMixUI(); };

async function flashCopyBtn(buttonEl, defaultLabel) {
  const s = mixSuffix();
  if (!s || !(await copyText(s))) return;
  buttonEl.classList.add("is-copied");
  buttonEl.textContent = "Copied!";
  say("Copied " + s);
  setTimeout(() => { buttonEl.classList.remove("is-copied"); buttonEl.textContent = defaultLabel; }, 1500);
}

$("copy-mix-quick").onclick = () => flashCopyBtn($("copy-mix-quick"), "Copy Mix");
$("copy-mix-modal").onclick = () => flashCopyBtn($("copy-mix-modal"), "Copy Prompt Suffix");

for (const chip of document.querySelectorAll(".sw-chip")) {
  chip.onclick = () => {
    mixSw = chip.dataset.sw;
    $("mix-output").value = mixSuffix();
    $("mix-code-preview").textContent = mixSuffix();
    for (const c of document.querySelectorAll(".sw-chip")) c.setAttribute("aria-pressed", String(c === chip));
  };
}

Promise.all([
  fetch("data/catalog.json?v=ranked-1394-r03").then(r => { if (!r.ok) throw Error("load"); return r.json(); }),
  fetch("data/medium_neighbors_v2.json?v=medium-axis-v2").then(r => r.ok ? r.json() : null).catch(() => null),
  ...["style_suggestions", "facets_v25", "plotter_bridge_v25"].map(file =>
    fetch("data/" + file + ".json?v=v25-01").then(r => r.ok ? r.json() : null).catch(() => null))
]).then(([data, medData, suggestions, facets, bridge]) => {
  if (params.get("plotter") === "1" && Array.isArray(bridge?.plotter_formulas)) plotter = bridge;
  if (facets?.styles && axes.every(axis => Array.isArray(facets.dictionaries?.[axis]))) {
    for (const axis of axes) {
      const select = $(axis + "-filter");
      for (const { id, label, count } of facets.dictionaries[axis]) {
        facetSets.set(id, new Set());
        facetLabels.set(id, label);
        if (count) select.append(node("option", label, { value: id }));
      }
      select.hidden = false;
    }
    $("anti-nay-toggle").hidden = false;
  } else facets = null;
  styleSuggestions = suggestions || {};
  mediumIndex = medData;
  if (medData && Array.isArray(medData.medium_filters) && $("medium-filter")) {
    const sel = $("medium-filter");
    for (const mf of medData.medium_filters) {
      mediumCodeSets.set(mf.slot_id, new Set(mf.codes || []));
      mediumLabelById.set(mf.slot_id, mf.short_label || mf.name);
      const tag = mf.verified_count > 0 ? ` (${mf.verified_count} verified / ${mf.total_count})` : ` (${mf.total_count})`;
      sel.append(node("option", (mf.short_label || mf.name) + tag, { value: mf.slot_id }));
    }
  }
  items = data.items.map(o => {
    const info = facets?.styles[o.code];
    for (const axis of axes) {
      for (const id of info?.[axis[0]] || []) facetSets.get(id)?.add(o.code);
    }
    const normTags = [...(o.aesthetics || []), ...(o.tags || [])].map(normalize).filter(t => t && !COLOR_HEX[t]);
    return {
      ...o,
      facets: info,
      tagSet: new Set(normTags),
      intents: new Set((o.tags || []).map(normalize).filter(t => exactIntents.has(t))),
      hay: normalize([o.code, o.title || "", o.description || "", ...(o.tags || []), ...(o.aesthetics || []), ...(o.searchAliases || []), ...(info?.qa || [])].join(" "))
    };
  });
  // Preserve the published quality-ranked order; explicit card links still pin their target.
  const pin = params.get("card");
  if (pin) items.sort((a, b) => (b.code === pin) - (a.code === pin));

  const names = [...new Set(items.flatMap(o => o.aesthetics || []))].sort((a, b) => a.localeCompare(b));
  $("aesthetic").append(...names.map(name => node("option", name, { value: name })));
  setFilters(Object.fromEntries(params));
  render();

  // Deep-link fix: actually open the Lightbox when ?card=<code> is in the URL!
  if (params.has("card")) {
    const target = items.find(x => x.code === params.get("card"));
    if (target) openViewer(target, target.cover, null);
  }
}).catch(() => {
  $("count").textContent = "Could not load styles";
  $("grid").setAttribute("aria-busy", "false");
});
