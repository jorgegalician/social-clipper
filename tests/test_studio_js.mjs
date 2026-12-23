import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';

const html = execFileSync('python3', [new URL('../scripts/bundle_page.py', import.meta.url).pathname, '/dev/stdout'], { encoding: 'utf8' });
const match = html.match(/<script>([\s\S]*?)<\/script>/);
assert.ok(match, 'Expected inline <script> block in the bundled page');
const scriptSrc = match[1];

// 1. Validate JS syntax using vm.Script
new vm.Script(scriptSrc, { filename: 'studio.html' });

// 2. Build a minimal DOM stub so we can execute and test studio.html's pure state logic
const elements = new Map();
function makeEl(id = '') {
  const el = {
    id,
    hidden: false,
    disabled: false,
    checked: false,
    value: '',
    textContent: '',
    innerHTML: '',
    className: '',
    width: 0,
    height: 0,
    scrollTop: 0,
    scrollLeft: 0,
    offsetWidth: 600,
    style: { setProperty() {} },
    dataset: {},
    children: [],
    options: Array.from({ length: 5 }, () => ({ textContent: '' })),
    classList: { toggle() {}, add() {}, remove() {} },
    setAttribute() {},
    getAttribute() { return null; },
    append(...args) { this.children.push(...args); },
    replaceChildren(...args) { this.children = [...args]; },
    add(opt) { this.options.push(opt); },
    listeners: {},
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
    dispatch(type) { for (const fn of this.listeners[type] || []) fn(); },
    querySelectorAll() { return []; },
    querySelector() { return makeEl(); },
    getBoundingClientRect() { return { left: 0, top: 0, right: 600, bottom: 100, width: 600, height: 100 }; },
    drawCount: 0,
    getContext() {
      const owner = this;
      return {
        clearRect() { owner.drawCount++; }, drawImage() {}, save() {}, restore() {}, translate() {}, scale() {},
        rect() {}, clip() {}, rotate() {}, strokeRect() {}, fillText() {}, strokeText() {}, beginPath() {}, roundRect() {},
        fill() {}, measureText(s) { return { width: s.length * 10 }; },
      };
    },
    pause() {},
    play() { return Promise.resolve(); },
    load() {},
    removeAttribute() {},
    focus() {},
    click() {},
  };
  return el;
}

const documentStub = {
  documentElement: { lang: 'en' },
  body: makeEl('body'),
  activeElement: null,
  hidden: false,
  listeners: {},
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
  dispatch(type) { for (const fn of this.listeners[type] || []) fn(); },
  querySelector(sel) {
    if (!elements.has(sel)) elements.set(sel, makeEl(sel));
    return elements.get(sel);
  },
  querySelectorAll() { return []; },
  createElement(tag) { return makeEl(tag); },
};

const rafCallbacks = new Map();
let nextRafId = 1;
let nowMs = 0;

const sentMessages = [];
let loadExtra = {};
const ctx = {
  document: documentStub,
  window: {
    innerHeight: 900,
    listeners: {},
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
    dispatch(type) { for (const fn of this.listeners[type] || []) fn(); },
    webkit: {
      messageHandlers: {
        studio: {
          postMessage(msg) {
            sentMessages.push(msg);
            if (msg.action === 'list') return Promise.resolve({ items: [], active: 'tlB', project: 'p1' });
            if (msg.action === 'load') {
              return Promise.resolve({
                id: ['p1', 'tlB'], key: 'keyB', name: 'Clip B', marked: false, frames: 120, fps: 24,
                w: 1080, h: 1920, pan: 0, centers: [0.31, 0.69], faceY: [0.25, 0.29],
                shots: [[0, 0]], splitShots: [[0, 0]], coverage: [],
                words: [[0.0, 1.0, 'Hola']], video: '/tmp/preview-v2.mp4', ...loadExtra,
              });
            }
            return Promise.resolve(true);
          },
        },
      },
    },
  },
  Option: function Option(text, value) { return { textContent: text, value }; },
  matchMedia: () => ({ matches: false }),
  requestAnimationFrame: (fn) => { const id = nextRafId++; rafCallbacks.set(id, fn); return id; },
  cancelAnimationFrame: (id) => { rafCallbacks.delete(id); },
  setTimeout,
  clearTimeout,
  structuredClone,
  performance: { now: () => nowMs },
  console,
};
ctx.globalThis = ctx;

// Strip trailing init() call so tests drive state deterministically
const runnable = scriptSrc.replace(/\ninit\(\);?\s*$/, '\n');
assert.notEqual(runnable, scriptSrc, 'Expected trailing init() to be stripped');
vm.runInNewContext(runnable + `
;globalThis.__test = {
  STRINGS,
  fmt,
  group,
  maxTimelineZoom, renderRuler, setTimelineZoom,
  tlZoomState: () => ({ tlZoom, lastRulerStep }),
  sanitizeShots,
  applyCoverage,
  autoShotsFor, restoredShots, restoreFit, safeZone, draw, restoreLayouts, initPeople, splitLabel, modeLabel, edits,
  seatZoom, seatCropY, setSeatZoom, setSeatPosition, resetSeatFraming, isSeatReframed, clampedSeatBox,
  splitBaseZoom, splitPanelBounds, splitPanelState, setSplitPanel, resetSplitPanel,
  effectiveModeAt, mergeView,
  shots: () => shots,
  cuts,
  captionFrameKey,
  playFrom, pausePlayer, tick, renderShots,
  playbackState: () => ({ playing, playhead, selectedShot }),
  scheduleSave,
  load, apply,
  lock,
  setProgress,
  defaultOutputName,
  showDelivery,
  exportOptions,
  exportState,
  gallery,
  tab,
  galleryState: () => ({ rafId: galleryRafId, count: galleryItems.length }),
  setState(next) {
    if ('singleShot' in next) {
      singleShot=next.singleShot;
      singleCrop=restoreSingleCrop(next.singleCrop);
    }
    if ('d' in next) d = next.d;
    if ('shots' in next) shots = next.shots;
    if ('follow' in next) follow = next.follow;
    if ('fullSplit' in next) fullSplit = next.fullSplit;

    if ('config' in next) config = { ...config, ...next.config };
    if ('groups' in next) groups = next.groups;
    if ('index' in next) index = next.index;
  },
};
`, ctx, { filename: 'studio.html' });

const api = ctx.__test;
documentStub.querySelector('#shade').hidden=true;
const plain = v => JSON.parse(JSON.stringify(v));

// Test A: EN and ES localization key parity
const enKeys = Object.keys(api.STRINGS.en).sort();
const esKeys = Object.keys(api.STRINGS.es).sort();
assert.deepEqual(esKeys, enKeys, 'STRINGS.en and STRINGS.es keys must match exactly');

// Test B: fullSplit + follow=false preview/export parity
api.setState({
  d: { marked: false, frames: 120, fps: 24, w: 1080, h: 1920, pan: 0, centers: [0.31, 0.69], faceY: [0.24, 0.30], shots: [[0, 0]], splitShots: [[0, 0]], coverage: [] },
  shots: [[0, 0]],
  follow: false,
  fullSplit: true,

});
assert.equal(api.effectiveModeAt(50).kind, 'split', 'Preview must show split when fullSplit is on');
assert.equal(api.cuts()[0][1], 'split', 'Export cuts must emit split when fullSplit is on');

// Test C: coverage is applied in autoShotsFor, but manual edits override it
const metaWithCov = {
  marked: true, frames: 120, fps: 24, w: 1080, h: 1920, pan: 0,
  centers: [0.31, 0.69], faceY: [0.25, 0.29],
  shots: [[0, 0]], splitShots: [[0, 0]], coverage: [[24, 96, 1]],
};
api.setState({ d: metaWithCov, config: { allowSplit: true }, fullSplit: false, follow: true });
const autoShots = plain(api.autoShotsFor(metaWithCov));
assert.deepEqual(autoShots, [[0, 0], [24, 1], [96, 0]], 'Auto shots should incorporate coverage runs');
// Now user manually sets the middle shot back to Left (0)
api.setState({ shots: [[0, 0], [24, 0], [96, 0]], follow: true, fullSplit: false });
assert.equal(api.effectiveModeAt(48).center, 0.31, 'Manual Left choice must override auto coverage in preview');
assert.deepEqual(plain(api.cuts()), [[0, 0.31]], 'Manual Left choice must override auto coverage in exported cuts');

// Test D: marked=true with follow=false produces consistent single-shot preview & cuts (no surprise coverage cuts)
api.setState({ d: metaWithCov, shots: [[0, 0]], follow: false, fullSplit: false });
assert.equal(api.effectiveModeAt(48).center, 0.31);
assert.deepEqual(plain(api.cuts()), [[0, 0.31]]);

// Test E: allowSplit=false ignores splitShots
const metaWithSplit = { ...metaWithCov, coverage: [], shots: [[0, 0], [48, 1]], splitShots: [[0, 0], [48, 2]] };
api.setState({ config: { allowSplit: false } });
assert.deepEqual(plain(api.autoShotsFor(metaWithSplit)), [[0, 0], [48, 1]]);
api.setState({ config: { allowSplit: true } });
assert.deepEqual(plain(api.autoShotsFor(metaWithSplit)), [[0, 0], [48, 2]]);

// Test F: group() never produces inverted end <= start on overlapping timestamps
const grouped = plain(api.group([[1.0, 1.2, 'Hello.'], [0.9, 1.1, 'World.']]));
for (const g of grouped) {
  assert.ok(g.end > g.start, `Expected end > start, got ${g.start}..${g.end}`);
}

// Test G: sanitizeShots recovers from corrupt saved shots
assert.deepEqual(plain(api.sanitizeShots([['bad', 9], [-5, 1]], 100)), [[0, 0]]);
assert.deepEqual(plain(api.sanitizeShots([[10, 1], [50, 2], [20, 0]], 100)), [[0, 1], [50, 2]]);

// Test H: captionFrameKey deduplicates blank and settled frames
api.setState({ groups: [{ start: 1.0, end: 2.0, text: 'Hola', at: [1.0] }], index: 0 });
assert.equal(api.captionFrameKey(0.1), 'blank');
assert.equal(api.captionFrameKey(0.5), 'blank');
assert.equal(api.captionFrameKey(1.5), api.captionFrameKey(1.8), 'Settled frames should share cache key');
assert.notEqual(api.captionFrameKey(1.02), api.captionFrameKey(1.08), 'Animating frames should have distinct keys');

// Test I: applyCoverage merges coverage-adjacent slivers (including leading) but preserves manual short cuts outside coverage
assert.deepEqual(plain(api.applyCoverage([[0, 0], [100, 1]], [[103, 180, 0]], 200, 24)), [[0, 0], [180, 1]]);
assert.deepEqual(plain(api.applyCoverage([[0, 0]], [[3, 180, 1]], 200, 24)), [[0, 1], [180, 0]]);
assert.deepEqual(plain(api.applyCoverage([[0, 0], [10, 1], [14, 0]], [[100, 180, 1]], 200, 24)), [[0, 0], [10, 1], [14, 0], [100, 1], [180, 0]]);

// Test J: pending debounced save flushes BEFORE load() switches timelines and load completes cleanly
sentMessages.length = 0;
api.setState({
  d: { id: ['p1', 'tlA'], key: 'keyA', marked: false, frames: 120, fps: 24, w: 1080, h: 1920, pan: 0, centers: [0.31, 0.69] },
  shots: [[0, 0]], follow: true,
});
api.scheduleSave();
await api.load('load', 'tlB');
assert.equal(sentMessages[0].action, 'save', 'Pending save must flush before load');
assert.deepEqual(plain(sentMessages[0].id), ['p1', 'tlA'], 'Flushed save must carry originating timeline id');
assert.equal(sentMessages[0].key, 'keyA', 'Flushed save must carry originating timeline key');
assert.equal(sentMessages[1].action, 'load', 'Load must follow flushed save');
assert.equal(documentStub.querySelector('#status').className, '', 'Load should complete without error');
assert.equal(documentStub.querySelector('#clock').textContent, '0:00 / 0:05', 'Load should start playhead at 0:00');
assert.equal(documentStub.querySelector('#statusSpinner').hidden, true, 'Footer spinner should hide after load finishes');
assert.equal(documentStub.querySelector('#loadingOverlay').hidden, true, 'Workspace loading overlay should hide after load finishes');

// A pending text edit is undoable before its autosave fires. Replaying a
// checkpoint must persist it without creating another entry.
const undo = documentStub.querySelector('#undo'), redo = documentStub.querySelector('#redo');
assert.ok(undo.disabled && redo.disabled);
// An existing vertical Reel without a draft keeps its Resolve framing. Drafts
// remember that choice, and choosing automatic cuts replaces it until undone.
assert.equal(api.edits().follow, false);
assert.deepEqual(plain(api.cuts()), []);
assert.deepEqual(plain(api.cuts(true)), [[0, .5]]);
assert.equal(documentStub.querySelector('#split').disabled, true);
documentStub.querySelector('#fullSplitBtn').onclick();
assert.equal(api.cuts()[0][1], 'split');
documentStub.querySelector('#fullSplitBtn').onclick();
assert.deepEqual(plain(api.cuts()), [], 'Leaving full split must return to the original framing');
documentStub.querySelector('#reset').onclick();
assert.deepEqual(plain(api.cuts()), [[0, .31]]);
undo.onclick();
assert.deepEqual(plain(api.cuts()), []);
for (const [extra, follow, exported] of [
  [{ marked: true }, true, [[0, .31]]],
  [{ saved: { v: 5, follow: true, shots: [[0, 1]] } }, true, [[0, .69]]],
  [{ saved: { v: 5, follow: false, shots: [[0, 1]] } }, false, []],
  [{ framing: [.4, 1.5, .45] }, false, []],
]) {
  loadExtra = extra;
  await api.load('load', 'tlB');
  assert.equal(api.edits().follow, follow);
  assert.deepEqual(plain(api.cuts()), exported);
}
assert.deepEqual(plain(api.cuts(true)), [[0, .4, 1.5, .45]], 'Video export must use the Reel position and zoom');
// Framing that cannot be reproduced locally must not be exported wrongly.
loadExtra = { framing: null };
await api.load('load', 'tlB');
sentMessages.length = 0;
await api.apply(false, true);
assert.equal(sentMessages.length, 0);
assert.equal(documentStub.querySelector('#status').className, 'error');
loadExtra = {};
await api.load('load', 'tlB');
const originalText = api.edits().groups[0].text;
for (const text of ['He', 'Hello']) {
  api.edits().groups[0].text = text;
  api.scheduleSave();
}
undo.onclick();
assert.equal(sentMessages.at(-1).edits.groups[0].text, originalText);
assert.ok(undo.disabled && !redo.disabled);
redo.onclick();
assert.equal(api.edits().groups[0].text, 'Hello');
assert.ok(!undo.disabled && redo.disabled);
documentStub.querySelector('#singleShot').onclick();
assert.equal(api.edits().singleShot, true);
undo.onclick();
assert.equal(api.edits().singleShot, false);
assert.equal(api.edits().groups[0].text, 'Hello');
undo.onclick();
assert.equal(api.edits().groups[0].text, originalText);
await api.load('load', 'tlB');
assert.ok(undo.disabled && redo.disabled);

// Drive the preview handles, including the fixed opposite corner, history and draft coordinates.
const caption = documentStub.querySelector('#captionBox');
function dragCaption(target, dx, dy) {
  const pointer = {button:0, pointerId:3, target, clientX:0, clientY:0, preventDefault(){}, stopPropagation(){}};
  caption.onpointerdown(pointer);
  caption.onpointermove({...pointer,clientX:dx*600,clientY:dy*100});
  caption.onlostpointercapture();
}
dragCaption(caption.children.at(-1),-.42,-.08);
const resized = plain(api.edits().captionBox);
assert.ok(Math.abs(resized.w-.5)<1e-6 && Math.abs(resized.h-.12)<1e-6);
assert.ok(Math.abs(resized.x-resized.w/2-.04)<1e-6 && Math.abs(resized.y-resized.h/2-.55)<1e-6);
dragCaption(caption,.22,-.52);
const moved = plain(api.edits());
assert.equal(moved.captionBox.x,.5);
assert.ok(Math.abs(moved.captionBox.y-.09)<1e-6);
undo.onclick();
assert.deepEqual(plain(api.edits().captionBox),resized);
redo.onclick();
assert.deepEqual(plain(api.edits().captionBox),moved.captionBox);
loadExtra = {saved:moved};
await api.load('load','tlB');
assert.deepEqual(plain(api.edits().captionBox),moved.captionBox);
dragCaption(caption,1,1);
const edge = api.edits().captionBox;
assert.equal(edge.x+edge.w/2,1);
assert.equal(edge.y+edge.h/2,1);
loadExtra = {};
await api.load('load','tlB');
assert.equal(api.edits().captionBox,null);

for (const [saved,fit,platform] of [[undefined,false,'reels'],[{v:3},false,'reels'],
  [{fitCaptions:false,platform:'tiktok'},false,'tiktok'],[{fitCaptions:true,platform:'unknown'},false,'reels']]) {
  api.restoreFit(saved);
  assert.equal(api.edits().fitCaptions,fit);
  assert.equal(api.edits().platform,platform);
  assert.ok(!('showGuides' in api.edits()));
}
for (const [platform,expected] of [
  ['shorts',{left:.04,top:.06,right:.87,bottom:.85,rightTop:.51,crop:0}],
  ['reels',{left:.05,top:.1,right:.84,bottom:.84,rightTop:.49,crop:.047}],
  ['tiktok',{left:.05,top:.14,right:.83,bottom:.82,rightTop:.5,crop:.047}],

]) {
  api.restoreFit({fitCaptions:true,platform});
  assert.deepEqual(plain(api.safeZone()), expected, 'Calibrated safe zone for ' + platform);
}

// Captions stay horizontally centered across all positions and social guide platforms.
api.setState({ groups: [{ start: 0, end: 2, text: 'Hello world', at: [0, 1] }] });
documentStub.querySelector('#size').value = '.081';
documentStub.querySelector('#color').value = '#ffde73';
for (const platform of ['reels', 'tiktok', 'shorts']) {
  api.restoreFit({ fitCaptions: true, platform });
  for (const pos of ['.42', '.54', '.65']) {
    documentStub.querySelector('#pos').value = pos;
    const drawn = [];
    const probeCanvas = {
      width: 1080,
      height: 960,
      getContext() {
        let tx = 0, ty = 0;
        const stack = [];
        return {
          clearRect() {},
          save() { stack.push([tx, ty]); },
          restore() { [tx, ty] = stack.pop(); },
          translate(x, y) { tx += x; ty += y; },
          scale() {}, rotate() {}, rect() {}, clip() {}, strokeRect() {},
          strokeText() {}, beginPath() {}, roundRect() {}, fill() {},
          measureText(s) { return { width: s.length * 40 }; },
          fillText(text, x, y) { drawn.push({ text, x: tx + x, y: ty + y, w: text.length * 40 }); },
        };
      },
    };
    api.draw(probeCanvas, 0.5, 0, false);
    assert.equal(drawn.length, 2, 'Expected two rendered words');
    const minX = Math.min(...drawn.map(item => item.x - item.w / 2));
    const maxX = Math.max(...drawn.map(item => item.x + item.w / 2));
    assert.ok(Math.abs((minX + maxX) / 2 - 540) < 0.01, `Caption not centered for ${platform} @ ${pos}: ${(minX + maxX) / 2}`);
  }
}

// Test K: lock() and setProgress() toggle spinners, overlay, and progress bar
api.lock(true);
assert.equal(documentStub.querySelector('#statusSpinner').hidden, false, 'Footer spinner must be visible while busy');
assert.equal(documentStub.querySelector('#loadingOverlay').hidden, false, 'Loading overlay must be visible while busy');
api.setProgress(42);
assert.equal(documentStub.querySelector('#loadingProgress').hidden, false, 'Progress bar must be visible when percentage is set');
const progressFill=documentStub.querySelector('#loadingProgressBar');
assert.equal(progressFill.style.transform, 'translateX(-58%)');
api.setProgress(-1);
assert.equal(progressFill.style.transform, 'translateX(-100%)');
api.setProgress(101);
assert.equal(progressFill.style.transform, 'translateX(0%)');
api.lock(false);
assert.equal(progressFill.style.transform, 'translateX(-100%)');
assert.equal(documentStub.querySelector('#statusSpinner').hidden, true, 'Footer spinner must hide when idle');
assert.equal(documentStub.querySelector('#loadingOverlay').hidden, true, 'Loading overlay must hide when idle');
assert.equal(documentStub.querySelector('#loadingProgress').hidden, true, 'Progress bar must reset when idle');

// The MP4 supplies both sound and the clock, even after seeking or a short preview.
const video = documentStub.querySelector('#vA');
video.pause = () => { video.paused = true; };
video.play = async () => {
  assert.equal(video.muted, false);
  video.paused = false;
};
video.currentTime = 0;
video.muted = true;
await api.playFrom(0);
assert.equal(video.paused, false);
assert.equal(video.loop, true);
video.currentTime = 1.2;
api.tick();
assert.equal(documentStub.querySelector('#clock').textContent, '0:01 / 0:05');
// Pause a frame boundary after the last tick. Resume from the actual
// media position, without seeking back to the stale UI clock.
video.currentTime = 1.234;
api.pausePlayer();
documentStub.querySelector('#play').onclick();
await Promise.resolve();
assert.equal(video.currentTime,1.234,'resume rewound to the last animation tick');
assert.ok(video.volume>0 && video.volume<1,'resume should fade in from a nonzero volume');
await api.playFrom(3, 4);
assert.equal(video.currentTime, 3);
assert.equal(video.loop, false);
video.currentTime = 4.01;
api.tick();
assert.equal(video.paused, true);
await api.playFrom(0);
assert.equal(video.loop, true);
// A stale loop:false from an older config.json must not disable looping.
api.setState({config: {loop: false}});
await api.playFrom(0);
assert.equal(video.loop, true, 'Full preview must always loop');
api.pausePlayer();

// Presented video frames must advance playhead and repaint footage even if rAF is throttled.
let vfcCb = null, vfcId = 0;
video.requestVideoFrameCallback = fn => { vfcCb = fn; return ++vfcId; };
video.cancelVideoFrameCallback = () => { vfcCb = null; };
video.readyState = 4;
video.videoWidth = 960;
video.videoHeight = 540;
video.currentTime = 0;
await api.playFrom(0);
assert.equal(typeof vfcCb, 'function', 'playFrom must register requestVideoFrameCallback');
nowMs += 60;
video.currentTime = 2.05;
const prevVfc = vfcCb;
prevVfc(0, { mediaTime: 2.033 });
await new Promise(r => setTimeout(r, 10));
assert.equal(documentStub.querySelector('#clock').textContent, '0:02 / 0:05', 'rVFC fallback must advance playhead when rAF stalls');
assert.equal(typeof vfcCb, 'function', 'rVFC must reschedule itself while playing');
api.pausePlayer();
delete video.requestVideoFrameCallback;
delete video.cancelVideoFrameCallback;
delete video.readyState;
delete video.videoWidth;
delete video.videoHeight;

// External media-key play/pause directly on <video> must sync JS playback state.
video.currentTime = 1.5;
video.paused = false;
video.dispatch('play');
await Promise.resolve();
assert.equal(documentStub.querySelector('#play').dataset.icon, 'pause', 'External play must start UI playback');
video.currentTime = 2.2;
api.tick();
assert.equal(documentStub.querySelector('#clock').textContent, '0:02 / 0:05', 'External play must drive tick/clock');
// A stale queued 'pause' event after playback already resumed must be ignored.
video.dispatch('pause');
assert.equal(documentStub.querySelector('#play').dataset.icon, 'pause', 'Stale pause event while playing must be ignored');
// A stale queued 'pause' event while playFrom awaits an in-flight scrub seek must also be ignored.
video.paused = true;
video.seeking = true;
video.currentTime = 1.125;
let releaseSeek = null;
const origAdd = video.addEventListener.bind(video);
const origRemove = video.removeEventListener;
video.addEventListener = (type, fn, opts) => {
  if (type === 'seeked') { releaseSeek = fn; return; }
  return origAdd(type, fn, opts);
};
video.removeEventListener = () => {};
const pendingPlay = api.playFrom(3.5);
video.dispatch('pause');
assert.equal(documentStub.querySelector('#play').dataset.icon, 'pause', 'Stale pause during seek settle must not cancel playFrom');
video.seeking = false;
releaseSeek();
await pendingPlay;
assert.equal(video.paused, false, 'playFrom must still call play() after in-flight seek settles');
assert.equal(video.currentTime, 3.5, 'playFrom must seek to target after in-flight seek settles');
video.addEventListener = origAdd;
video.removeEventListener = origRemove;
video.paused = true;
video.dispatch('pause');
assert.equal(documentStub.querySelector('#play').dataset.icon, 'play', 'External pause must stop UI playback');
// External play while busy must pause the video back immediately.
api.lock(true);
video.paused = false;
video.dispatch('play');
assert.equal(video.paused, true, 'External play while busy must re-pause video');
api.lock(false);

video.play = async () => { throw new Error('Playback denied'); };
await api.playFrom(1);
assert.equal(documentStub.querySelector('#play').dataset.icon, 'play');
assert.equal(documentStub.querySelector('#status').className, 'error');

// Gallery thumbnails animate continuously whenever visible in the app (no hover needed).
api.tab(false);
api.gallery();
const galleryEl = documentStub.querySelector('#gallery');
assert.equal(galleryEl.children.length, 32, 'All 32 style thumbnails should render');
assert.ok(api.galleryState().rafId > 0, 'Gallery animation loop must run when Styles tab is visible');
const firstCanvas = galleryEl.children[0].children[0];
const drawsBefore = firstCanvas.drawCount;
nowMs += 80;
const pendingRaf = rafCallbacks.get(api.galleryState().rafId);
assert.equal(typeof pendingRaf, 'function', 'Gallery rAF callback must be scheduled');
pendingRaf(nowMs);
assert.ok(firstCanvas.drawCount > drawsBefore, 'Gallery thumbnail must redraw as time advances without hover');
assert.ok(api.galleryState().rafId > 0, 'Gallery animation loop must reschedule itself');

// Switching away from Styles tab pauses the gallery loop; returning resumes it.
api.tab(true);
assert.equal(api.galleryState().rafId, 0, 'Gallery animation must stop on Transcript tab');
assert.equal(documentStub.querySelector('.options').hidden, true, 'Style options must hide on Transcript tab');
api.tab(false, true);
assert.equal(api.galleryState().rafId, 0, 'Gallery animation must stop on Framing tab');
api.tab(false, false, true);
assert.equal(api.galleryState().rafId, 0, 'Gallery animation must stop on People tab');
api.tab(false);
assert.equal(documentStub.querySelector('.options').hidden, false, 'Style options must show on Styles tab');
assert.ok(api.galleryState().rafId > 0, 'Gallery animation must resume on Styles tab');

// Locking (busy overlay / export) and document visibility pause and resume the loop.
api.lock(true);
assert.equal(api.galleryState().rafId, 0, 'Gallery animation must pause while busy');
api.lock(false);
assert.ok(api.galleryState().rafId > 0, 'Gallery animation must resume when idle');
documentStub.hidden = true;
documentStub.dispatch('visibilitychange');
assert.equal(api.galleryState().rafId, 0, 'Gallery animation must pause when document is hidden');
documentStub.hidden = false;
documentStub.dispatch('visibilitychange');
assert.ok(api.galleryState().rafId > 0, 'Gallery animation must resume when document becomes visible');

const old = [[0,1],[246,0]], aligned = [[0,1],[272,0]];
const held = {marked:true, frames:500, fps:30, shots:aligned, previousCuts:{shots:old},
  saved:{v:2, follow:true, shots:old}};
assert.deepEqual(plain(api.restoredShots(held)),aligned);
assert.deepEqual(plain(api.restoredShots({...held,marked:false})),old);
for (const saved of [{v:3},{follow:false},{fullSplit:true},{shots:[[0,1],[247,0]]}]) {
  const draft = {...held.saved,...saved};
  assert.deepEqual(plain(api.restoredShots({...held,saved:draft})),draft.shots);
}

const groupClip = {...metaWithCov, coverage:[], centers:[.17,.41,.84],
  layouts:[{frame:0,centers:[.35,.63]}, {frame:48,centers:[.17,.41,.84]}],
  shots:[[0,1],[48,1],[72,3]]};
groupClip.splitShots = groupClip.shots;
groupClip.views = api.restoreLayouts(groupClip);
api.setState({d:groupClip,shots:api.autoShotsFor(groupClip),follow:true,fullSplit:false});
assert.equal(api.effectiveModeAt(47).center,.63);
assert.equal(api.effectiveModeAt(48).center,.41);
assert.equal(api.effectiveModeAt(72).center,.84);
assert.deepEqual(plain(api.cuts()),[[0,.63],[48,.41],[72,.84]]);
api.setState({fullSplit:true});
assert.deepEqual(plain(api.cuts()).map(c=>c.slice(0,4)),[[0,'split',.35,.63],[48,'split',.17,.84]]);
groupClip.views[1].centers.push(.55);
api.setState({fullSplit:false,shots:[[0,0],[48,4],[96,2]]});
const reopened = {...groupClip,saved:plain(api.edits())};
reopened.views = api.restoreLayouts(reopened);
api.setState({d:reopened,shots:api.restoredShots(reopened)});
assert.equal(api.effectiveModeAt(48).center,.55);
assert.equal(api.effectiveModeAt(96).kind,'split');
assert.equal(groupClip.layouts[1].centers.length,3);

// Test L: customizable double-shot labels reflect names, order, and P1/P2 fallbacks
const pairClip = {
  ...metaWithCov,
  fps: 30,
  frames: 150,
  centers: [0.17, 0.41, 0.84],
  layouts: [{ frame: 0, centers: [0.17, 0.41, 0.84] }],
  shots: [[0, 2, [0, 2]], [60, 2, [2, 0]], [90, 2, [0, 1]]],
  splitShots: [[0, 2, [0, 2]]],
  coverage: [],
  saved: { v: 5, people: [{ name: 'Ana', active: true }, { name: 'Luna', active: true }, { name: '', active: true }] },
};
pairClip.views = api.restoreLayouts(pairClip);
api.initPeople(pairClip);
api.setState({ d: pairClip, shots: pairClip.shots, follow: true, fullSplit: false });
assert.equal(api.splitLabel(pairClip.views[0], [0, 1]), 'Ana / Luna');
assert.equal(api.splitLabel(pairClip.views[0], [1, 0]), 'Luna / Ana');
assert.equal(api.splitLabel(pairClip.views[0], [0, 2]), 'Ana / P3');
assert.equal(api.splitLabel(pairClip.views[0], [2, 0]), 'P3 / Ana');
assert.equal(api.modeLabel(2, 0, [0, 2]), 'Ana / P3');
assert.equal(api.modeLabel(2, 60, [2, 0]), 'P3 / Ana');
assert.equal(api.effectiveModeAt(60).top, 0.84);
assert.equal(api.effectiveModeAt(60).bottom, 0.17);
assert.equal(api.effectiveModeAt(90).top, 0.17);
assert.equal(api.effectiveModeAt(90).bottom, 0.41);

// Test M: per-person manual reframing applies to all shots of that person across the clip, persists, and resets
const reframeClip = {
  ...metaWithCov,
  fps: 30,
  frames: 180,
  centers: [0.30, 0.70],
  faceY: [0.26, 0.30],
  layouts: [{ frame: 0, centers: [0.30, 0.70], faceY: [0.26, 0.30] }],
  shots: [[0, 0], [60, 1], [120, 0]],
  splitShots: [[0, 0], [60, 1], [120, 0]],
  coverage: [],
};
reframeClip.views = api.restoreLayouts(reframeClip);
api.initPeople(reframeClip);
api.setState({ d: reframeClip, shots: reframeClip.shots, follow: true, fullSplit: false });
assert.equal(api.isSeatReframed(reframeClip.views[0], 0), false);
assert.deepEqual(plain(api.cuts()), [[0, 0.3], [60, 0.7], [120, 0.3]]);

// A full vertical frame and a manual crop both override all speaker cuts.
video.videoWidth=1080;
video.videoHeight=1920;
api.setState({singleShot:true, fullSplit:true});
const fullFrame=api.clampedSeatBox({centers:[.5]},0);
assert.equal(fullFrame.visW,1);
assert.equal(fullFrame.visH,1);
// A source taller than the Reel keeps its full width and can move up and down without zoom.
video.videoHeight=2880;
const tallFrame=api.clampedSeatBox({centers:[.2],cropY:[.9]},0);
assert.deepEqual([tallFrame.visW,tallFrame.cx],[1,.5]);
assert.ok(Math.abs(tallFrame.visH-2/3)<1e-9&&Math.abs(tallFrame.cy-2/3)<1e-9);
api.setState({singleShot:true,singleCrop:{center:.5,zoom:1,y:.6}});
assert.deepEqual(plain(api.cuts()),[[0,.5,1,.6]]);
api.setState({singleShot:true,singleCrop:null});
delete video.videoWidth;
delete video.videoHeight;
assert.deepEqual(plain(api.cuts()), [[0,.5]]);
api.setState({singleShot:true,singleCrop:{center:.37,zoom:2,y:.62}});
const fixedDraft=plain(api.edits());
api.setState({singleShot:false});
api.setState(fixedDraft);
assert.deepEqual(plain(api.cuts()), [[0,.37,2,.62]]);
assert.deepEqual(plain(api.effectiveModeAt(150)),fixedDraft.singleCrop);
api.setState({singleShot:false,fullSplit:false});
assert.deepEqual(plain(api.cuts()), [[0,.3],[60,.7],[120,.3]]);

// Zooming in from 1.0x auto-anchors vertical framing toward faceY and clamps cleanly.
api.setSeatZoom(reframeClip.views[0], 0, 1.8);
assert.equal(api.seatZoom(reframeClip.views[0], 0), 1.8);
assert.ok(api.seatCropY(reframeClip.views[0], 0) < 0.45 && api.seatCropY(reframeClip.views[0], 0) >= 0.5 / 1.8);
api.setSeatPosition(reframeClip.views[0], 0, 0.24, 0.38);
assert.equal(api.isSeatReframed(reframeClip.views[0], 0), true);
assert.equal(api.isSeatReframed(reframeClip.views[0], 1), false);
// Both shot 0 (frame 0) and shot 2 (frame 120) reflect person 0's reframing; shot 1 keeps person 1 unzoomed.
assert.deepEqual(plain(api.cuts()), [[0, 0.24, 1.8, 0.38], [60, 0.7], [120, 0.24, 1.8, 0.38]]);

// Follow=false on a marked clip still exports the reframed single shot.
api.setState({ follow: false });
assert.deepEqual(plain(api.cuts()), [[0, 0.24, 1.8, 0.38]]);
api.setState({ follow: true });

// Draft save + reload preserves per-person zoom and vertical framing.
const savedReframe = plain(api.edits());
const reloadedReframe = { ...reframeClip, saved: savedReframe };
reloadedReframe.views = api.restoreLayouts(reloadedReframe);
api.initPeople(reloadedReframe);
api.setState({ d: reloadedReframe, shots: api.restoredShots(reloadedReframe), follow: true, fullSplit: false });
assert.equal(api.seatZoom(reloadedReframe.views[0], 0), 1.8);
assert.equal(api.seatCropY(reloadedReframe.views[0], 0), 0.38);
assert.deepEqual(plain(api.cuts()), [[0, 0.24, 1.8, 0.38], [60, 0.7], [120, 0.24, 1.8, 0.38]]);

// Corrupt saved zooms/cropY are rejected safely back to initial layouts.
const badZoomClip = { ...reframeClip, saved: { ...savedReframe, layouts: [{ ...savedReframe.layouts[0], zooms: [9.9, 1] }] } };
assert.equal(api.seatZoom(api.restoreLayouts(badZoomClip)[0], 0), 1);

// Resetting person 0 restores automatic framing while leaving shots intact.
api.resetSeatFraming(reloadedReframe.views[0], 0);
assert.equal(api.isSeatReframed(reloadedReframe.views[0], 0), false);
assert.deepEqual(plain(api.cuts()), [[0, 0.3], [60, 0.7], [120, 0.3]]);

// Test N: output name shows greyed-out default placeholder "SC YYYY-MM-DD HH-MM-SS" and preserves user-typed names
assert.equal(api.defaultOutputName(new Date(2026, 11, 21, 9, 5, 3)), 'SC 2026-12-21 09-05-03');
documentStub.querySelector('#auto').checked = true;
documentStub.querySelector('#videoOut').checked = false;
api.showDelivery(true);
const nameInput = documentStub.querySelector('#filename');
assert.equal(nameInput.value, '');
assert.match(nameInput.placeholder, /^SC \d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}$/);
assert.equal(api.exportOptions().filename, nameInput.placeholder);
assert.equal(documentStub.querySelector('#nameField').hidden, false);
assert.equal(documentStub.querySelector('#videoFields').hidden, true);
nameInput.value = 'Guest Quote';
api.showDelivery(false);
api.showDelivery(true);
assert.equal(nameInput.value, 'Guest Quote');
assert.equal(api.exportOptions().filename, 'Guest Quote');
assert.equal(api.exportOptions('Guest Quote 2').filename, 'Guest Quote 2');
nameInput.value = '';
api.showDelivery(true);
assert.equal(nameInput.value, '');
assert.match(nameInput.placeholder, /^SC \d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}$/);
assert.equal(api.exportOptions().filename, nameInput.placeholder);
documentStub.querySelector('#auto').checked = false;
documentStub.querySelector('#videoOut').checked = false;
api.exportState();
assert.equal(documentStub.querySelector('#nameField').hidden, true);
assert.equal(documentStub.querySelector('#videoFields').hidden, true);
api.showDelivery(false);

// Long clips format hours cleanly, scale max zoom, and keep ruler ticks sparse.
assert.equal(api.fmt(0), '0:00');
assert.equal(api.fmt(125), '2:05');
assert.equal(api.fmt(1200), '20:00');
assert.equal(api.fmt(3661), '1:01:01');
api.setState({ d: { ...reframeClip, frames: 20 * 60 * 30, fps: 30 } });
assert.equal(api.maxTimelineZoom(), 80);
api.setTimelineZoom(1);
api.renderRuler(true);
assert.equal(api.tlZoomState().lastRulerStep, 120);
api.setTimelineZoom(64);
assert.equal(api.tlZoomState().tlZoom, 64);
assert.equal(documentStub.querySelector('#more').disabled, false);
api.setTimelineZoom(100);
assert.equal(api.tlZoomState().tlZoom, 80);
assert.equal(documentStub.querySelector('#more').disabled, true);
api.setState({ d: { ...reframeClip, frames: 180, fps: 30 } });
assert.equal(api.maxTimelineZoom(), 8);
api.setTimelineZoom(1);

// Test O: split panels have no half-video limit (full-frame width and cross-midpoint panning)
const splitClip = {
  ...metaWithCov,
  fps: 30,
  frames: 120,
  centers: [0.30, 0.70],
  faceY: [0.28, 0.28],
  layouts: [{ frame: 0, centers: [0.30, 0.70], faceY: [0.28, 0.28] }],
  shots: [[0, 2]],
  splitShots: [[0, 2]],
  coverage: [],
};
splitClip.views = api.restoreLayouts(splitClip);
api.initPeople(splitClip);
api.setState({ d: splitClip, shots: splitClip.shots, follow: true, fullSplit: false });
video.videoWidth = 1920;
video.videoHeight = 1080;
assert.equal(api.splitBaseZoom(), 0.5, '16:9 split base zoom should fill full height without a half-width cap');
const baseBounds = api.splitPanelBounds(splitClip.views[0], 0, 0.5);
assert.equal(baseBounds.start, 0);
assert.equal(baseBounds.end, 1);
assert.ok(baseBounds.visW > 0.63 && baseBounds.visW < 0.64, '16:9 base split crop width should exceed half frame');
assert.ok(baseBounds.maxX > 0.68, 'Left speaker split panel must be able to pan past 0.5 at base zoom');
// Pan left speaker across the midpoint and into the right half, and right speaker into the left half.
api.setSplitPanel(splitClip.views[0], 0, { x: 0.78, y: 0.35, zoom: 1.2 });
api.setSplitPanel(splitClip.views[0], 1, { x: 0.22, y: 0.40, zoom: 1.1 });
assert.equal(api.splitPanelState(splitClip.views[0], 0).x, 0.78);
assert.equal(api.splitPanelState(splitClip.views[0], 1).x, 0.22);
assert.deepEqual(plain(api.cuts()), [[0, 'split', 0.78, 0.22, 1.2, 0.35, 0.4, 1.1]]);
// Centering directly on the midpoint (0.5) at base zoom works with no seam clamp.
api.setSplitPanel(splitClip.views[0], 0, { x: 0.5, y: 0.28, zoom: 0.5 });
assert.equal(api.splitPanelState(splitClip.views[0], 0).x, 0.5);
api.resetSplitPanel(splitClip.views[0], 0);
api.resetSplitPanel(splitClip.views[0], 1);
assert.deepEqual(plain(api.cuts()), [[0, 'split', 0.3, 0.7, 0.5, 0.28, 0.28]]);
// Square and vertical sources compute full-width base zoom without half-frame doubling.
video.videoWidth = 1080;
video.videoHeight = 1080;
assert.equal(api.splitBaseZoom(), 0.5625);
video.videoWidth = 1080;
video.videoHeight = 1920;
assert.equal(api.splitBaseZoom(), 1);
delete video.videoWidth;
delete video.videoHeight;

// Test P: clicking a shot in the timeline seeks without pausing when playing, and stays paused when paused
const shotClickClip = {
  ...metaWithCov,
  fps: 30,
  frames: 180,
  centers: [0.30, 0.70],
  faceY: [0.28, 0.28],
  layouts: [{ frame: 0, centers: [0.30, 0.70], faceY: [0.28, 0.28] }],
  shots: [[0, 0], [60, 1], [120, 2]],
  splitShots: [[0, 0], [60, 1], [120, 2]],
  coverage: [],
};
shotClickClip.views = api.restoreLayouts(shotClickClip);
api.initPeople(shotClickClip);
api.setState({ d: shotClickClip, shots: shotClickClip.shots, follow: true, fullSplit: false });
video.play = async () => { video.paused = false; };
video.pause = () => { video.paused = true; };
video.paused = true;
video.currentTime = 0;
api.renderShots();
const tlClips = documentStub.querySelector('#tlShots').children.filter(el => el.className.startsWith('tl-clip'));
assert.equal(tlClips.length, 3);
// Paused: clicking shot 1 seeks to 2s and stays paused
tlClips[1].onclick();
assert.equal(api.playbackState().playing, false, 'Clicking shot while paused must stay paused');
assert.equal(api.playbackState().selectedShot, 1);
assert.equal(api.playbackState().playhead, 2);
// Playing: clicking shot 2 seeks to 4s and keeps playing
await api.playFrom(0.5);
assert.equal(api.playbackState().playing, true);
tlClips[2].onclick();
assert.equal(api.playbackState().playing, true, 'Clicking shot while playing must not pause');
assert.equal(api.playbackState().selectedShot, 2);
assert.equal(api.playbackState().playhead, 4);
await new Promise(r => setTimeout(r, 80));
assert.equal(api.playbackState().playing, true, 'Playback must remain active after live seek settles');
assert.equal(video.paused, false, 'Video element must remain playing after clicking shot');
assert.equal(video.currentTime, 4, 'Video element must seek to clicked shot start');
api.pausePlayer();

// Test Q: Space presses a focused button instead of playing. Backspace on a slider keeps the shot.
const keydown = (key, el) => {
  documentStub.activeElement = el;
  for (const fn of ctx.window.listeners.keydown) fn({ key, code: key === ' ' ? 'Space' : key, preventDefault() {}, stopImmediatePropagation() {} });
  documentStub.activeElement = null;
};
documentStub.querySelector('#settingsModal').hidden = true;
documentStub.querySelector('#shade').hidden = true;
const removeButton = documentStub.querySelector('#removeShotBtn');
let removed = 0;
removeButton.click = () => { removed++; };
keydown(' ', { tagName: 'BUTTON', matches: s => s.includes('button:focus-visible') });
assert.equal(api.playbackState().playing, false, 'Space on a focused button must not start playback');
keydown('Backspace', { tagName: 'INPUT', type: 'range', matches: () => false });
assert.equal(removed, 0, 'Backspace on a slider must not remove a shot');
keydown('Backspace', { tagName: 'BUTTON', matches: () => false });
assert.equal(removed, 1);
keydown(' ', { tagName: 'BUTTON', matches: () => false });
assert.equal(api.playbackState().playing, true, 'Space after a mouse click still plays');
api.pausePlayer();

// Test R: every caption frame is sent once, grouped by picture, and Cancel names its job.
api.setState({ d: { ...shotClickClip, id: ['p', 't'], key: 'k', frames: 600, words: [] }, shots: [[0, 0]],
  groups: [{ start: 1, end: 2, text: 'Hola', at: [1] }], index: 0, singleShot: false, fullSplit: false });
documentStub.querySelector('#captions').checked = true;
ctx.window.webkit.messageHandlers.studio.postMessage = async msg => { sentMessages.push(msg); return msg.action === 'finish' ? { file: '/tmp/a.mp4', name: 'a.mp4' } : true; };
const plainEl = makeEl;
documentStub.createElement = tag => {
  const el = plainEl(tag), context = el.getContext();
  el.getContext = () => Object.assign(context, { getImageData: (x, y, w, h) => ({ data: { area: [x, y, w, h], length: w * h * 4 } }) });
  return el;
};
let sending = 0, mostSending = 0;
ctx.fetch = async (url, { method, body }) => {
  assert.equal(method, 'POST');
  mostSending = Math.max(mostSending, ++sending);
  sentMessages.push({ action: 'frame', count: +new URL(url).searchParams.get('count'), bytes: body.length, area: body.area });
  await new Promise(resolve => setTimeout(resolve));
  sending--;
  return { ok: true };
};
sentMessages.length = 0;
await api.apply(false, true);
const frames = sentMessages.filter(m => m.action === 'frame');
assert.equal(mostSending, 1, 'Only one picture may be in flight');
const begin = sentMessages.find(m => m.action === 'begin');
assert.deepEqual([begin.height, begin.top, begin.rows], [960, 576, 384], 'Only the rows below Lower captions are sent');
assert.ok(frames.every(m => m.bytes === 1080 * 384 * 4) && frames.some(m => String(m.area) === '0,576,1080,384'));
assert.equal(frames.reduce((n, m) => n + m.count, 0), 600);
assert.ok(frames.length < 20 && frames.every(m => m.count <= 120), 'Unchanged pictures must be grouped: ' + frames.length);
assert.deepEqual(sentMessages.map(m => m.action).filter((a, i, all) => a !== all[i - 1]), ['save', 'checkSpace', 'begin', 'frame', 'finish']);
assert.equal(sentMessages.find(m => m.action === 'begin').fileOnly, true);
documentStub.querySelector('#cancel').onclick();
assert.equal(sentMessages.at(-1).action, 'cancelJob');
assert.equal(sentMessages.at(-1).op, sentMessages.find(m => m.action === 'finish').op);
// A picture that the app cannot store stops the export and shows why.
const store = ctx.fetch;
ctx.fetch = async () => ({ ok: false, text: async () => 'Disk problem' });
sentMessages.length = 0;
await api.apply(false, true);
assert.equal(documentStub.querySelector('#status').textContent, 'Disk problem');
assert.deepEqual([sentMessages.at(-1).action, sentMessages.some(m => m.action === 'finish')], ['cancel', false]);
ctx.fetch = store;

// Test V: two views of one camera shot can be merged. Frame 30 is a view change inside the first shot.
const viewClip = views => {
  const clip = { ...shotClickClip, id: ['p', 't'], key: 'k', marked: true, frames: 300, fps: 30, words: [], coverage: [],
    centers: [.17, .41, .85], faceY: [.3, .2, .2], layouts: views.map(v => ({ frame: v.frame, centers: [...v.centers], faceY: v.centers.map(() => .2) })),
    shots: [[0, 0]], splitShots: [[0, 0]], saved: { people: [{ name: 'Host' }, { name: 'Second host' }, { name: 'Guest' }] } };
  clip.views = plain(views);
  api.initPeople(clip);
  return clip;
};
const seats3 = [.17, .41, .85];
const wide = { frame: 30, centers: seats3, faceY: [.3, .2, .2] };
let merged = viewClip([{ frame: 0, centers: [.144, .408, .845], faceY: [.2, .2, .2], zooms: [1.3, 1.2, 1.25], cropY: [.39, .41, .4] }, wide]);
api.setState({ d: merged, shots: [[0, 0], [152, 3], [200, 1]], singleShot: false, fullSplit: false, follow: true });
assert.deepEqual(plain(api.cuts()).map(c => c[0]), [0, 30, 152, 200], 'The second view cuts the first shot in two');
api.mergeView(1);
assert.deepEqual(plain(api.cuts()), [[0, .144, 1.3, .39], [152, .845, 1.25, .4], [200, .408, 1.2, .41]], 'Merged views keep the first framing');
assert.deepEqual(plain(api.shots()), [[0, 0], [152, 3], [200, 1]]);
// One person was missed at first, so the seats are numbered differently. Everybody stays on screen.
merged = viewClip([{ frame: 0, centers: [.40, .86], faceY: [.2, .2], ids: [1, 2], zooms: [1.5, 1], splitCrops: { 1: { x: .4, y: .2, zoom: 1 } } }, wide, { frame: 250, centers: [.3, .7], faceY: [.2, .2] }]);
api.setState({ d: merged, shots: [[0, 1], [20, 2], [60, 0], [100, 2, [2, 0]], [260, 1]] });
const before = [10, 25, 70, 110, 270].map(f => plain(api.effectiveModeAt(f)));
api.mergeView(1);
assert.deepEqual(plain(merged.views.map(v => [v.frame, v.centers, v.ids])), [[0, [.17, .40, .86], [0, 1, 2]], [250, [.3, .7], [0, 1]]]);
assert.deepEqual(plain(api.shots()), [[0, 3], [20, 2, [1, 2]], [30, 2, [0, 2]], [60, 0], [100, 2, [2, 0]], [260, 1]], 'Shots must follow the same people');
[10, 25, 70, 270].forEach((f, i) => assert.deepEqual(plain(api.effectiveModeAt(f)), before[[0, 1, 2, 4][i]], 'Picture changed at ' + f));
// Going back to automatic cuts counts seats by position once the views no longer match the layouts.
merged.shots = merged.splitShots = [[0, 0], [30, 1], [100, 0], [250, 1]];
documentStub.querySelector('#reset').onclick();
assert.deepEqual(plain(api.shots()), [[0, 1], [100, 0], [250, 1]]);
// The same person under two names keeps the first one. Somebody seen only at first is added.
merged = viewClip([{ frame: 0, centers: [.17, .41, .85], faceY: [.2, .2, .2], ids: [0, 1, 2] }, { frame: 30, centers: [.41, .85], faceY: [.2, .2], ids: [0, 1] }]);
api.setState({ d: merged, shots: [[0, 0], [30, 0], [60, 1]] });
api.mergeView(1);
assert.deepEqual(plain(merged.views[0].ids), [0, 1, 2]);
assert.deepEqual(plain(api.shots()), [[0, 0], [30, 1], [60, 3]]);
// The same number far away is somebody else, unless the user named that person in both views.
for (const [name, ids, centers, side] of [['', [0, 2, 1], [.17, .85, .41], 3], ['Host', [0, 2], [.17, .85], null]]) {
  merged = viewClip([{ frame: 0, centers: [.17, .85], faceY: [.2, .2], ids: [0, 2] }, { frame: 30, centers: [.41, .85], faceY: [.2, .2], ids: [0, 2] }]);
  merged.people[0].name = name;
  api.setState({ d: merged, shots: [[0, 0], [30, 0]] });
  api.mergeView(1);
  assert.deepEqual(plain([merged.views[0].ids, merged.views[0].centers]), [ids, centers]);
  assert.deepEqual(plain(api.shots()), side === null ? [[0, 0]] : [[0, 0], [30, side]]);
}

// Test S: cancelling a load keeps the open clip. Cancelling a video export names the timeline already made.
const statusText = () => documentStub.querySelector('#status').textContent;
const respond = replies => { ctx.window.webkit.messageHandlers.studio.postMessage = async msg => {
  const reply = replies[msg.action];
  if (reply instanceof Error) throw reply;
  return reply ?? true;
}; };
const list = { items: [], active: 'other', project: 'p' };
respond({ list, load: new Error('SC_CANCELLED') });
await api.load();
assert.equal(statusText(), api.STRINGS.en.loadCancelled);
assert.equal(api.edits().groups[0].text, 'Hola', 'The open clip must survive a cancelled load');
assert.equal(documentStub.querySelector('#source').value, 't');
respond({ list, finish: { name: 'Reel 2', id: ['p', 'new'], record: 0, marked: false }, export: new Error('SC_CANCELLED') });
await api.apply(true, true);
assert.equal(statusText(), api.STRINGS.en.cancelledAfterTimeline.replace('{name}', 'Reel 2'));
respond({ list, finish: new Error('SC_CANCELLED_FORCED') });
await api.apply(true, false);
assert.equal(statusText(), api.STRINGS.en.cancelForced);

// Test T: all interface text is used and exists in both languages.
const strings = scriptSrc.slice(scriptSrc.indexOf('const STRINGS={'), scriptSrc.indexOf('\n};\n', scriptSrc.indexOf('const STRINGS={')));
const code = scriptSrc.replace(strings, '') + [...html.matchAll(/data-style-label="([^"]+)"/g)].map(m=>m[0]).join('');
for (const [,key] of html.matchAll(/data-style-label="([^"]+)"/g)) assert.ok(key in api.STRINGS.en, key);
const { en, es } = api.STRINGS;
const stale = [...new Set([...Object.keys(en), ...Object.keys(es)])]
  .filter(k => !(k in en) || !(k in es) || !new RegExp(`['"\`]${k}['"\`]`).test(code));
assert.equal(stale.join(), '', 'Unused or untranslated text');

console.log('Page JS logic tests OK');
