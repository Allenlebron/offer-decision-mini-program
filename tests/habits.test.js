const test = require("node:test");
const assert = require("node:assert/strict");
const { HABITS_KEY, TYPES, empty, dateKey, validDate, shiftDate, monday, updateDay, summary, weekSummary, goalProgress, dailyAchievement, readHabits, validState } = require("../utils/habits");
const { clearAllData } = require("../utils/decision-storage");
const { DRAFT_KEY } = require("../utils/storage");
const { parseBackup, previewBackup, mergeBackup, MAX_BYTES } = require("../utils/habit-backup");

function harness() {
  const storage = new Map(); const modals = []; const calls = { copied: [], routes: [], scroll: [], toasts: [], tabHidden: false };
  global.wx = { getStorageSync: (key) => structuredClone(storage.get(key)),
    setStorageSync: (key, value) => storage.set(key, structuredClone(value)),
    removeStorageSync: (key) => storage.delete(key), showShareMenu() {}, showToast: (options) => calls.toasts.push(options.title), pageScrollTo: (options) => calls.scroll.push(options),
    showModal: (options) => options.success(modals.shift() || { confirm: false }),
    setClipboardData: (options) => { calls.copied.push(options.data); options.success?.(); },
    navigateTo: ({ url }) => calls.routes.push(url),
    env: { USER_DATA_PATH: "wxfile://usr" }, getFileSystemManager: () => ({ copyFile() {} }),
    getWindowInfo: () => ({ windowHeight: 720 }),
    hideKeyboard() {}, hideTabBar: () => { calls.tabHidden = true; }, showTabBar: () => { calls.tabHidden = false; } };
  const load = (name = "habits") => {
    let definition; global.Page = (value) => { definition = value; };
    const path = require.resolve(`../pages/${name}/${name}.js`); delete require.cache[path]; require(path);
    const page = { ...definition, data: structuredClone(definition.data), setData(patch, callback) { Object.assign(this.data, patch); callback?.(); } };
    page.onLoad?.(); page.onShow?.(); return page;
  };
  return { storage, modals, calls, load };
}
const event = (key, value) => ({ currentTarget: { dataset: { key } }, detail: { value } });
const tap = dataset => ({ currentTarget: { dataset } });
const chooseGoal = (page, key, value) => {
  const field = page.data.goalFields.find((item) => item.key === key);
  const index = field.options.findIndex((option) => option.value === value);
  assert.notEqual(index, -1);
  page.chooseGoal(event(key, String(index)));
};

test("old cups stay untimed, new times follow edits, deletions and backfills without breaking numeric totals", () => {
  const key = "2026-02-12";
  const state = empty();
  state.days[key] = { water: [250], exercise: [], sleep: 7 };
  let next = updateDay(state, key, "water", 500, key, new Date(2026, 1, 12, 9, 5));
  next = updateDay(next, key, "water", 150, key, new Date(2026, 1, 12, 18, 45));
  next = updateDay(next, key, "editWater", { index: 1, amount: 300 }, key);
  assert.deepEqual(next.days[key].waterTimes, [null, "09:05", "18:45"]);
  assert.equal(summary(next, key).water, 700);
  assert.deepEqual(state.days[key].water, [250]);
  next = updateDay(next, key, "removeWater", 1, key);
  assert.deepEqual(next.days[key].waterTimes, [null, "18:45"]);
  next = updateDay(next, key, "water", 350, "2026-02-13", new Date(2026, 1, 13, 7));
  assert.deepEqual(next.days[key].waterTimes, [null, "18:45", null]);
  for (const times of [["00:00"], [null, "24:00", null], [null, "10:60", null]]) {
    const broken = structuredClone(next); broken.days[key].waterTimes = times;
    assert.equal(validState(broken), false);
  }
  next = updateDay(next, key, "undoWater", null, key);
  next = updateDay(next, key, "undoWater", null, key);
  assert.deepEqual(next, state);
  assert.throws(() => updateDay(next, key, "editWater", { index: 1, amount: 200 }, key));
  assert.throws(() => updateDay(next, key, "removeWater", -1, key));
  next.days[key].water = [2000, 2000, 2000, 2000, 1999];
  next = updateDay(next, key, "editWater", { index: 4, amount: 2000 }, key);
  assert.equal(summary(next, key).water, 10000);
  assert.throws(() => updateDay(next, key, "water", 1, key));
});

test("quick undo disappears on navigation and a paged cup edit updates the right row, total and stored day", () => {
  const h = harness(); const page = h.load();
  page.addCup(); assert.equal(page.data.undoCup, 250);
  page.undoWater(); assert.equal(page.data.undoCup, 0); assert.equal(page.state.days[dateKey()], undefined);
  for (const amount of [120, 150, 250, 400]) page.addWater(tap({ amount }));
  assert.deepEqual(page.data.waterRows.map(c => c.amount), [400, 250, 150]);
  page.toggleDetail(event("water")); page.moreWater(); page.editWater(tap({ index: page.data.waterRows[3].index }));
  assert.equal(page.data.waterInput, "120"); assert.equal(page.data.undoCup, 0);
  page.addCup(); page.undoWater(); assert.equal(page.data.stats.water, 920);
  page.input(event("waterInput", "2001")); page.addWater(tap({}));
  assert.equal(page.data.errorField, "water"); assert.equal(page.data.editWaterIndex, 0);
  const save = wx.setStorageSync;
  wx.setStorageSync = () => { throw new Error("quota"); };
  page.input(event("waterInput", "350")); page.addWater(tap({}));
  assert.equal(page.data.waterInput, "350"); assert.equal(page.data.stats.water, 920);
  wx.setStorageSync = save;
  page.addWater(tap({})); assert.equal(page.data.editWaterIndex, -1);
  assert.equal(page.data.recentEntries[0].water, 1150);
  page.removeWater(tap({ index: 1 })); assert.equal(page.data.stats.water, 1150);
  h.modals.push({ confirm: true }); page.removeWater(tap({ index: 1 }));
  assert.deepEqual(h.load().data.day.water, [350, 250, 400]);
  page.toggleDetail(event("water")); page.addCup(); page.switchTab(tap({ tab: "history" }));
  assert.equal(page.data.undoCup, 0);
});

test("pending cup deletion cannot target a different cup and editing never converts to a new cup at midnight", () => {
  const h = harness(); const key = shiftDate(dateKey(), -1);
  h.storage.set(HABITS_KEY, updateDay(empty(), key, "water", 150));
  const page = h.load(); page.chooseDate(event("", key));
  let pending; wx.showModal = options => { pending = options; };
  page.removeWater(tap({ index: 0 })); page.addCup(); pending.success({ confirm: true });
  assert.deepEqual(page.data.day.water, [150, 250]);
  page.editWater(tap({ index: 1 })); page.input(event("waterInput", ""));
  page.onHide(); page.onShow(); assert.equal(page.data.selected, key);
  page.input(event("waterInput", "310")); page.setData({ today: key });
  page.addWater(tap({}));
  assert.match(page.data.error, /日期已更新/); assert.equal(page.data.editWaterIndex, -1);
  assert.deepEqual(h.storage.get(HABITS_KEY).days[key].water, [150, 250]); assert.equal(page.data.stats.water, 0);
});

test("recent workouts prefill distinct types from the preceding 30 days only and never silently save", () => {
  const h = harness(); const today = dateKey(); let state = empty();
  for (const [offset, type, minutes] of [[-31, "篮球", 60], [-3, "游泳", 45], [-1, "跑步", 30], [-1, "跑步", 40], [0, "步行", 13]]) {
    state = updateDay(state, shiftDate(today, offset), "exercise", { type, minutes });
  }
  h.storage.set(HABITS_KEY, state); const page = h.load();
  page.chooseDate(event("", shiftDate(today, -1)));
  assert.deepEqual(page.data.exerciseChoices, [{ type: "跑步", minutes: 40 }, { type: "游泳", minutes: 45 }]);
  page.fillExercise(tap({ index: 1 })); page.fillExercise(tap({ index: 0 }));
  assert.equal(page.data.minutesInput, "45"); assert.equal(page.data.types[page.data.typeIndex], "游泳");
  assert.deepEqual(h.storage.get(HABITS_KEY), state);
  page.addExercise(); assert.equal(page.data.stats.minutes, 115);
  page.editExercise(tap({ index: 0 })); page.input(event("minutesInput", "")); page.fillExercise(tap({ index: 1 }));
  assert.equal(page.data.minutesInput, "");
  page.chooseDate(event("", shiftDate(today, -2)));
  assert.deepEqual(page.data.exerciseChoices.map(v => v.type), ["游泳", "篮球"]);
  page.chooseDate(event("", shiftDate(today, -1))); assert.equal(page.data.exerciseChoices[0].type, "游泳");
});

function settings(h) {
  const page = h.load(); page.switchTab(tap({ tab: "settings" }));
  page.toggleBackup(tap({ panel: "import" }));
  return page;
}

test("restore accepts old v1 JSON but refuses malformed, untrusted, empty-day and future records", () => {
  const key = dateKey(); const legacy = empty();
  legacy.days[key] = { water: [250], sleep: 7.25, exercise: [{ type: "篮球", minutes: 20 }] };
  const day = legacy.days[key];
  assert.deepEqual(parseBackup("\uFEFF" + JSON.stringify(legacy, null, 2)), legacy);
  for (const invalid of [{ ...legacy, version: 2 }, { ...legacy, salary: 5000 }, { ...legacy, preferences: { cup: 250, extra: 1 } },
    { ...legacy, goals: { ...legacy.goals, offer: 1 } }, { ...legacy, celebratedOn: shiftDate(key, 1) },
    { ...legacy, days: { [shiftDate(key, 1)]: day } }, { ...legacy, days: { [key]: { water: [], sleep: null, exercise: [] } } },
    ...[{ waterTimes: ["99:99"] }, { water: [0] }, { exercise: [{ ...day.exercise[0], price: 12 }] }, { salary: 1 }]
      .map(patch => ({ ...legacy, days: { [key]: { ...day, ...patch } } }))]) {
    assert.throws(() => parseBackup(JSON.stringify(invalid)));
  }
  assert.throws(() => parseBackup("x".repeat(MAX_BYTES + 1)));
  assert.throws(() => parseBackup("{"));
  const h = harness(); h.storage.set(HABITS_KEY, legacy); const page = settings(h);
  page.inputBackup(event("", "{")); page.previewPaste(); page.confirmRestore();
  assert.equal(page.data.preview, null); assert.match(page.data.backupError, /JSON/);
  assert.deepEqual(h.storage.get(HABITS_KEY), legacy);
});

test("old clients can modify cup counts without making the rest of the device history unreadable", () => {
  const today = dateKey(); const h = harness(); const state = updateDay(empty(), today, "water", 350);
  state.days[today].water.push(200);
  h.storage.set(HABITS_KEY, state);
  const page = h.load();
  assert.equal(page.data.status, "ready"); assert.equal(page.data.stats.water, 550);
  assert.deepEqual(page.data.waterRows.map(c => c.time), ["", ""]);
  assert.deepEqual(h.storage.get(HABITS_KEY), state);
  assert.throws(() => parseBackup(JSON.stringify(state)), /格式/);
  assert.throws(() => parseBackup(JSON.stringify({ ...empty(), celebratedOn: [today] })), /格式/);
  page.addCup(); assert.deepEqual(h.load().data.day.waterTimes.slice(0, 2), [null, null]);
});

test("neither backup route exposes unexpected local fields or mixes in decision data", () => {
  const today = dateKey(); const h = harness(); const state = updateDay(empty(), today, "exercise", { type: "篮球", minutes: 20 });
  const local = structuredClone(state); local.salary = 25000; local.goals.salary = 25000;
  local.days[today].offer = "private"; local.days[today].exercise[0].salary = 25000;
  h.storage.set(HABITS_KEY, local);
  const page = settings(h); page.toggleBackup(tap({ panel: "export" }));
  page.exportData(); assert.deepEqual(parseBackup(h.calls.copied[0]), state);
  let fileText;
  wx.getFileSystemManager = () => ({ writeFileSync(path, text) { fileText = text; }, unlinkSync() {} });
  wx.shareFileMessage = options => options.success();
  h.modals.push({ confirm: true }); page.exportFile();
  assert.deepEqual(parseBackup(fileText), state); assert.deepEqual(h.storage.get(HABITS_KEY), local);
});

test("a partially failed clear still removes temporary files and invalidates cached habits and restore previews", () => {
  const h = harness(); const state = updateDay(empty(), dateKey(), "water", 350);
  h.storage.set(HABITS_KEY, state);
  const page = settings(h); page.previewRestore(JSON.stringify(state)); page.onHide();
  let cleaned = false;
  wx.getFileSystemManager = () => ({ unlinkSync() { cleaned = true; } });
  wx.removeStorageSync = key => {
    if (key === DRAFT_KEY) throw new Error("locked");
    h.storage.delete(key);
  };
  assert.equal(clearAllData(), false); assert.equal(cleaned, true);
  page.onShow(); assert.equal(page.data.preview, null); assert.equal(page.data.stats.water, 0);
  page.saveGoals(); assert.deepEqual(h.storage.get(HABITS_KEY).days, {});
});

test("restore previews dates, skips duplicate days, and changes conflicting days and targets only by choice", () => {
  const today = dateKey(); const a = shiftDate(today, -3), b = shiftDate(today, -2), c = shiftDate(today, -1);
  const local = updateDay(updateDay(updateDay(empty(), today, "water", 350), c, "sleep", 8), a, "plan", "rest");
  local.goals.water = 1500; local.preferences = { cup: 350 };
  const backup = updateDay(updateDay(updateDay(empty(), c, "sleep", 8), b, "exercise", { type: "篮球", minutes: 25 }), today, "water", 250);
  backup.goals.water = 2000;
  const h = harness(); h.storage.set(HABITS_KEY, local); h.storage.set(DRAFT_KEY, ["untouched"]);
  const page = settings(h);
  page.inputBackup(event("", JSON.stringify(backup))); page.previewPaste();
  const p = page.data.preview;
  assert.deepEqual([p.start, p.end, p.added, p.same, p.conflicts, p.cups, p.nights, p.workouts], [b, today, 1, 1, 1, 1, 1, 1]);
  assert.equal(p.settingsText, "饮水 2000 ml · 睡眠 未设 · 力量 未设 · 常用杯 250 ml");
  assert.equal(p.replace, false); assert.equal(p.restoreSettings, false);
  page.confirmRestore(); assert.deepEqual(h.storage.get(HABITS_KEY), local);
  h.modals.push({ confirm: true }); page.confirmRestore();
  assert.equal(page.data.preview, null); assert.equal(page.data.stats.water, 350);
  assert.equal(page.data.cup, 350); assert.equal(page.data.goals.water, 1500);
  const expected = { ...local, days: { ...local.days, [b]: backup.days[b] } };
  assert.deepEqual(h.load().state, expected);
  page.toggleBackup(tap({ panel: "import" })); page.previewRestore(JSON.stringify(backup));
  assert.equal(page.data.preview.added, 0);
  page.setRestoreOption(event("replace", true)); page.setRestoreOption(event("restoreSettings", true));
  h.modals.push({ confirm: true }); page.confirmRestore();
  assert.equal(page.data.stats.water, 250); assert.equal(page.data.cup, 250);
  assert.equal(page.data.goals.water, 2000); assert.equal(page.data.celebrationOpen, false);
  assert.deepEqual(h.load().state.days, { ...backup.days, [a]: local.days[a] });
  assert.deepEqual(h.storage.get(DRAFT_KEY), ["untouched"]);
  const unchanged = previewBackup(page.state, backup);
  assert.equal(unchanged.same, 3); assert.equal(unchanged.conflicts, 0);
  assert.deepEqual(mergeBackup(page.state, backup, unchanged), page.state);
});

test("import retries quota failures, restores settings on a fresh device and blocks stale or cancelled previews", () => {
  const h = harness(); const page = settings(h);
  const state = updateDay(empty(), dateKey(), "water", 350); state.preferences = { cup: 500 };
  state.goals.water = 1500; state.celebratedOn = dateKey();
  const text = JSON.stringify(state);
  page.previewRestore(text); assert.equal(page.data.preview.restoreSettings, true);
  const save = wx.setStorageSync;
  wx.setStorageSync = () => { throw new Error("quota"); };
  h.modals.push({ confirm: true }); page.confirmRestore();
  assert.match(page.data.backupError, /恢复失败/); assert.equal(page.data.preview.added, 1);
  assert.equal(h.storage.has(HABITS_KEY), false); assert.equal(page.data.stats.water, 0);
  wx.setStorageSync = save;
  h.modals.push({ confirm: true }); page.confirmRestore();
  assert.deepEqual(h.load().state, state); assert.equal(page.data.cup, 500);
  const another = updateDay(state, shiftDate(dateKey(), -1), "water", 100);
  page.toggleBackup(tap({ panel: "import" })); page.previewRestore(JSON.stringify(another));
  let modal; wx.showModal = options => { modal = options; };
  page.confirmRestore(); page.cancelRestore(); modal.success({ confirm: true });
  assert.deepEqual(h.storage.get(HABITS_KEY), state);
  page.previewRestore(JSON.stringify(another)); page.confirmRestore();
  const updated = updateDay(state, dateKey(), "water", 150); h.storage.set(HABITS_KEY, updated);
  modal.success({ confirm: true });
  assert.match(page.data.backupError, /有变化/); assert.equal(page.data.preview, null);
  assert.deepEqual(page.state, updated); assert.deepEqual(h.storage.get(HABITS_KEY), updated);
});

test("a target change during a preview refreshes the old session goal, minutes and cup before restoring", () => {
  const h = harness(); const page = settings(h);
  const backup = updateDay(empty(), dateKey(), "sleep", 7.5);
  backup.goals = { water: 1700, sleep: 7.5, strength: 3 }; backup.preferences = { cup: 350 };
  page.previewRestore(JSON.stringify(backup));
  assert.equal(page.data.preview.settingsText, "饮水 1700 ml · 睡眠 7小时30分钟 · 力量 旧目标 3 次/周 · 常用杯 350 ml");
  assert.equal(page.data.preview.restoreSettings, true);
  chooseGoal(page, "water", 2000); page.saveGoals();
  assert.equal(page.data.preview.restoreSettings, false);
  h.modals.push({ confirm: true }); page.confirmRestore();
  assert.equal(h.load().data.stats.sleep, 7.5); assert.equal(page.data.goals.water, 2000);
});

test("a JSON file round trip uses only habits, cleans temporary exports, and does not write before confirmation", () => {
  const h = harness();
  const initial = updateDay(empty(), dateKey(), "water", 150); h.storage.set(HABITS_KEY, initial); h.storage.set(DRAFT_KEY, ["private"]);
  const files = new Map();
  wx.getFileSystemManager = () => ({ copyFile() {},
    writeFileSync(path, text) { files.set(path, text); }, unlinkSync(path) { files.delete(path); },
    readFileSync(path) { return files.get(path); } });
  let share, choose, text;
  wx.shareFileMessage = options => { share = options; text = files.get(share.filePath); };
  const page = settings(h); page.toggleBackup(tap({ panel: "export" }));
  page.exportFile(); assert.equal(files.size, 0); assert.equal(share, undefined);
  h.modals.push({ confirm: true }); page.exportFile(); assert.equal(files.size, 1);
  assert.deepEqual(JSON.parse(text), initial); assert.match(share.fileName, /\.json$/);
  share.fail({ errMsg: "shareFileMessage:fail cancel" }); assert.equal(files.size, 0); assert.equal(page.data.backupError, "");
  h.modals.push({ confirm: true }); page.exportFile(); share.success();
  assert.equal(files.size, 0); assert.equal(page.data.fileBusy, false);
  h.storage.delete(HABITS_KEY); const fresh = settings(h);
  wx.chooseMessageFile = options => { choose = options; };
  const file = { name: share.fileName, path: "wxfile://picked", size: text.length };
  files.set(file.path, text); fresh.chooseBackup(); choose.success({ tempFiles: [{ ...file, size: MAX_BYTES + 1 }] });
  assert.match(fresh.data.backupError, /2 MB/);
  fresh.chooseBackup(); choose.success({ tempFiles: [file] });
  assert.equal(fresh.data.preview.cups, 1); assert.equal(h.storage.has(HABITS_KEY), false);
  h.modals.push({ confirm: true }); fresh.confirmRestore();
  assert.deepEqual(h.load().state, initial); assert.deepEqual(h.storage.get(DRAFT_KEY), ["private"]);
  fresh.toggleBackup(tap({ panel: "import" })); fresh.chooseBackup(); fresh.switchTab(tap({ tab: "today" }));
  choose.success({ tempFiles: [file] }); assert.equal(fresh.data.preview, null);
});

test("review strip marks actual records only and opens the selected day across year boundaries", () => {
  const h = harness();
  let state = updateDay(empty(), "2025-12-29", "plan", "rest");
  state = updateDay(state, "2025-12-30", "windDown", true);
  state = updateDay(state, "2025-12-31", "water", 350);
  state = updateDay(state, "2025-12-31", "sleep", 7.5);
  state = updateDay(state, "2026-01-01", "exercise", { type: "游泳", minutes: 40 });
  h.storage.set(HABITS_KEY, state);
  const page = h.load();
  page.chooseDate({ detail: { value: "2026-01-01" } });
  page.switchTab({ currentTarget: { dataset: { tab: "history" } } });
  const days = page.data.weekDays;
  assert.deepEqual(days.map(day => day.number), [29, 30, 31, 1, 2, 3, 4]);
  assert.deepEqual(days.slice(0, 4).map(day => day.label), ["未记录", "未记录", "饮水、睡眠", "运动"]);
  assert.equal(days[3].exercise, true);
  assert.equal(page.data.week.strengthDays, 0);
  page.openDay({ currentTarget: { dataset: { date: days[2].date } } });
  assert.equal(page.data.tab, "today");
  assert.equal(page.data.selectedYear, "2025");
  assert.equal(page.data.weekday, "周三");
  assert.equal(page.data.stats.water, 350);
  assert.deepEqual(page.data.sleepIndex, [7, 30]);
  assert.equal(h.calls.scroll.at(-1).scrollTop, 0);
  page.chooseDate({ detail: { value: "2000-01-01" } });
  assert.deepEqual(page.data.weekDays.map(day => day.disabled), [true, true, true, true, true, false, false]);
  page.goToday();
  assert.equal(page.data.isCurrentWeek, true);
  for (const day of page.data.weekDays) assert.equal(day.disabled, day.date > page.data.today);
});

test("opening a detail scrolls to that editor without logging a cup or moving input to another date", () => {
  const h = harness(); const page = h.load();
  page.toggleDetail(event("water"));
  assert.equal(h.calls.scroll.at(-1).selector, "#habit-water");
  assert.equal(page.data.stats.water, 0);
  page.toggleDetail(event("water"));
  assert.equal(h.calls.scroll.length, 1);
  page.addCup();
  assert.deepEqual(page.data.day.water, [250]);
  page.toggleDetail(event("exercise"));
  assert.equal(h.calls.scroll.at(-1).selector, "#habit-exercise");
  page.input(event("minutesInput", "30"));
  page.openDay({ detail: { value: shiftDate(dateKey(), -1) } });
  assert.equal(page.data.minutesInput, "");
  assert.equal(page.data.details.exercise, false);
  assert.deepEqual(page.data.day.water, []);
  page.goToday();
  assert.deepEqual(page.data.day.water, [250]);
});

test("night action returns to the wind-down row instead of opening last night's sleep", () => {
  const h = harness(); const page = h.load();
  page.updateScene(22); page.actScene();
  page.updateScene(22); page.actScene();
  assert.equal(h.calls.scroll.at(-1).selector, "#wind-down");
  assert.equal(page.data.day.windDown, true);
  assert.equal(page.data.day.sleep, null);
  assert.equal(page.data.details.sleep, false);
});

test("delete confirmation crossing midnight preserves both dates and reports cancellation", () => {
  const RealDate = Date; let clock = new RealDate(2026, 9, 23, 23, 59, 50).getTime();
  global.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock])); } static now() { return clock; } };
  try {
    for (const action of ["sleep", "exercise"]) {
      clock = new RealDate(2026, 9, 23, 23, 59, 50).getTime();
      const h = harness(); let state = empty();
      state = updateDay(state, "2026-10-23", action, action === "sleep" ? 7 : { type: "篮球", minutes: 30 });
      state = updateDay(state, "2026-10-24", action, action === "sleep" ? 8 : { type: "游泳", minutes: 60 }, "2026-10-24");
      h.storage.set(HABITS_KEY, state); const page = h.load(); let pending;
      wx.showModal = (options) => { pending = options.success; };
      if (action === "sleep") page.removeSleep(); else page.removeExercise({ currentTarget: { dataset: { index: 0 } } });
      clock = new RealDate(2026, 9, 24, 0, 0, 10).getTime(); pending({ confirm: true });
      assert.deepEqual(h.storage.get(HABITS_KEY), state);
      assert.equal(page.data.selected, "2026-10-24"); assert.match(h.calls.toasts.at(-1), /日期.*未删除/);
    }
  } finally { global.Date = RealDate; }
});

test("cancelled deletion or changed selection preserves records, while historical deletion still works", () => {
  const h = harness(); let state = empty();
  for (const day of ["2026-01-01", "2026-01-02"]) {
    state = updateDay(state, day, "sleep", 7); state = updateDay(state, day, "exercise", { type: "篮球", minutes: 30 });
  }
  h.storage.set(HABITS_KEY, state); const page = h.load(); let pending;
  wx.showModal = (options) => { pending = options.success; };
  page.chooseDate({ detail: { value: "2026-01-01" } }); page.removeSleep(); pending({ confirm: false });
  assert.deepEqual(h.storage.get(HABITS_KEY), state);
  page.removeExercise({ currentTarget: { dataset: { index: 0 } } });
  page.chooseDate({ detail: { value: "2026-01-02" } }); pending({ confirm: true });
  assert.deepEqual(h.storage.get(HABITS_KEY), state);
  page.removeSleep(); pending({ confirm: true });
  assert.equal(page.data.day.sleep, null); assert.equal(page.state.days["2026-01-01"].sleep, 7);
});

test("sleep picker records exact minutes and feedback without silently saving the suggested time", () => {
  const h = harness(); const today = dateKey(); const yesterday = shiftDate(today, -1);
  const state = updateDay(empty(), yesterday, "sleep", 7.3);
  state.goals.sleep = 7.5;
  h.storage.set(HABITS_KEY, state);
  const page = h.load();
  assert.equal(page.data.sleepHours, null);
  assert.equal(page.data.sleepChoice, "");
  assert.deepEqual(page.data.sleepIndex, [7, 18]);
  page.saveSleep();
  assert.equal(page.data.errorField, "sleep");
  assert.deepEqual(h.storage.get(HABITS_KEY), state);
  for (const value of [[0, 0], [0, 5], [24, 1], [7, 60], [8, -1], [7.5, 3]]) {
    page.chooseSleep(event("", value));
    assert.equal(page.data.errorField, "sleep");
    assert.equal(page.data.sleepHours, null);
  }
  for (const value of [[0, 6], [24, 0], [7, 29]]) {
    page.chooseSleep(event("", value));
    assert.equal(page.data.error, "");
    assert.deepEqual(page.data.sleepIndex, value);
  }
  page.chooseFeeling(event("", "1"));
  const write = wx.setStorageSync; wx.setStorageSync = () => { throw Error("quota"); };
  page.saveSleep();
  assert.equal(page.data.sleepChoice, "7小时29分钟");
  assert.equal(page.data.errorField, "sleep"); assert.equal(page.data.details.sleep, true);
  assert.deepEqual(h.storage.get(HABITS_KEY), state);
  wx.setStorageSync = write; page.saveSleep();
  assert.equal(page.data.day.sleep, 449 / 60);
  assert.equal(page.data.stats.sleepText, "7小时29分钟");
  assert.equal(page.data.day.feeling, "精神不错");
  assert.equal(page.data.rings[1].status, "99%");
  assert.equal(page.data.celebrationOpen, false);
  assert.equal(page.data.recentEntries[0].sleepShort, "7时29分");
  const reopened = h.load();
  assert.deepEqual(reopened.data.sleepIndex, [7, 29]);
  reopened.chooseSleep(event("", [7, 30])); reopened.saveSleep();
  assert.equal(h.storage.get(HABITS_KEY).days[today].sleep, 7.5);
  assert.equal(reopened.data.celebrationOpen, true);
  assert.equal(reopened.data.celebrationGoals[0].valueText, "7时30分 / 7时30分");
  reopened.closeCelebration();
  reopened.openDay(event("", yesterday));
  assert.equal(reopened.data.sleepChoice, "7小时18分钟");
  assert.equal(h.storage.get(HABITS_KEY).days[yesterday].sleep, 7.3);
});

test("record validation and failed writes keep the editor and draft visible without scrolling to the page top", () => {
  const h = harness(); const page = h.load();
  for (const [field, inputKey, invalid, valid, save] of [["exercise", "minutesInput", "0", "30", "addExercise"], ["water", "waterInput", "0", "250", "addWater"]]) {
    page.toggleDetail({ currentTarget: { dataset: { key: field } } });
    page.input(event(inputKey, invalid)); const before = structuredClone(h.storage.get(HABITS_KEY));
    const submit = () => save === "addWater" ? page.addWater({ currentTarget: { dataset: {} } }) : page[save]();
    submit(); assert.equal(page.data.errorField, field); assert.ok(page.data.error); assert.equal(page.data[inputKey], invalid);
    assert.equal(page.data.details[field], true); assert.deepEqual(h.storage.get(HABITS_KEY), before);
    page.input(event(inputKey, valid)); assert.equal(page.data.error, "");
    const write = wx.setStorageSync; wx.setStorageSync = () => { throw new Error("quota"); }; submit();
    assert.equal(page.data.errorField, field); assert.equal(page.data[inputKey], valid); assert.deepEqual(h.storage.get(HABITS_KEY), before);
    wx.setStorageSync = write; submit(); assert.equal(page.data.error, ""); assert.equal(page.data.errorField, "");
  }
  assert.equal(h.calls.scroll.some((call) => call.scrollTop === 0), false);
});

test("training and recovery plans toggle off, persist and preserve actual records on save failure", () => {
  const h = harness(); const page = h.load(); page.input(event("minutesInput", "30")); page.addExercise();
  const choose = (plan) => page.planDay({ currentTarget: { dataset: { plan } } });
  choose("train"); choose("train"); assert.equal(page.data.day.plan, undefined);
  choose("train"); choose("rest"); assert.equal(page.data.day.plan, "rest");
  const write = wx.setStorageSync; wx.setStorageSync = () => { throw new Error("quota"); }; choose("rest");
  assert.equal(page.data.day.plan, "rest"); wx.setStorageSync = write; choose("rest");
  assert.equal(page.data.day.plan, undefined); assert.equal(h.load().data.day.plan, undefined);
  assert.equal(page.data.day.exercise[0].minutes, 30); assert.equal(page.data.week.strengthDays, 1);
  const onlyPlan = updateDay(empty(), dateKey(), "plan", "train");
  assert.deepEqual(updateDay(onlyPlan, dateKey(), "plan", null).days, {});
});

test("local dates and Monday weeks cross year, month and leap-day boundaries", () => {
  assert.equal(dateKey(new Date(2026, 9, 19, 0, 1)), "2026-10-19");
  assert.equal(monday("2026-01-01"), "2025-12-29");
  assert.equal(monday("2026-10-18"), "2026-10-12");
  assert.equal(monday("2026-10-19"), "2026-10-19");
  assert.equal(shiftDate("2024-03-01", -1), "2024-02-29");
  assert.equal(validDate("2026-02-29"), false);
});
test("water preserves each addition and undo, rejects invalid and future entries", () => {
  const initial = empty();
  let state = updateDay(initial, "2026-10-19", "water", 250, "2026-10-19");
  state = updateDay(state, "2026-10-19", "water", 150, "2026-10-19");
  assert.deepEqual(initial.days, {});
  assert.equal(summary(state, "2026-10-19").water, 400);
  state = updateDay(state, "2026-10-19", "undoWater", null, "2026-10-19");
  assert.deepEqual(state.days["2026-10-19"].water, [250]);
  assert.throws(() => updateDay(state, "2026-10-20", "water", 250, "2026-10-19"));
  for (const v of [NaN, -1, 0, 2001, 1.5, "250"]) assert.throws(() => updateDay(state, "2026-10-19", "water", v, "2026-10-19"));
});
test("weekly strength count excludes other exercise and averages exclude missing sleep", () => {
  let state = empty();
  for (const [day, type] of [["2026-10-18", "力量训练"], ["2026-10-19", "力量训练"], ["2026-10-20", "篮球"]]) state = updateDay(state, day, "exercise", { type, minutes: 30 }, "2026-10-21");
  state = updateDay(state, "2026-10-19", "sleep", 7, "2026-10-21");
  state = updateDay(state, "2026-10-20", "sleep", 8, "2026-10-21");
  const week = weekSummary(state, "2026-10-21");
  assert.equal(week.strength, 1); assert.equal(week.minutes, 60);
  assert.equal(week.sleepAverage, "7.5"); assert.equal(week.sleepDays, 2);
  assert.equal(summary(state, "2026-10-21").sleepText, "—");
});
test("page saves, edits, restores and deletes only the selected day", () => {
  const h = harness(); let page = h.load();
  page.chooseDate({ detail: { value: "2026-01-01" } });
  page.addWater({ currentTarget: { dataset: { amount: 250 } } });
  page.chooseSleep(event("", [7, 30])); page.saveSleep();
  page.input(event("minutesInput", "35")); page.addExercise();
  page.input(event("minutesInput", "35abc")); page.addExercise();
  assert.match(page.data.error, /运动时长/);
  assert.equal(page.data.day.exercise.length, 1);
  page = h.load(); page.chooseDate({ detail: { value: "2026-01-01" } });
  assert.equal(page.data.stats.water, 250); assert.deepEqual(page.data.sleepIndex, [7, 30]);
  h.modals.push({ confirm: true }); page.removeSleep();
  h.modals.push({ confirm: true }); page.removeExercise({ currentTarget: { dataset: { index: 0 } } });
  page.undoWater(); assert.equal(page.state.days["2026-01-01"], undefined);
});
test("failed writes leave stored and displayed records intact and can be retried", () => {
  const h = harness(); const page = h.load(); const save = wx.setStorageSync;
  wx.setStorageSync = () => { throw new Error("quota"); };
  page.addWater({ currentTarget: { dataset: { amount: 250 } } });
  assert.equal(page.data.stats.water, 0); assert.match(page.data.error, /没有生效/);
  assert.equal(h.storage.has(HABITS_KEY), false);
  wx.setStorageSync = save; page.addWater({ currentTarget: { dataset: { amount: 250 } } });
  assert.equal(page.data.stats.water, 250); assert.equal(h.load().data.stats.water, 250);
});

test("exercise edits replace only the selected record and preserve day metadata and other dates", () => {
  const day = "2026-10-20"; let state = empty();
  state = updateDay(state, day, "exercise", { type: "篮球", minutes: 30 });
  state = updateDay(state, day, "exercise", { type: "跑步", minutes: 20 });
  state = updateDay(state, day, "water", 250);
  state = updateDay(state, day, "plan", "rest");
  state = updateDay(state, "2026-10-19", "exercise", { type: "游泳", minutes: 60 });
  const before = structuredClone(state);
  const next = updateDay(state, day, "editExercise", { index: 0, type: "力量训练", minutes: 45 });
  assert.deepEqual(state, before);
  assert.deepEqual(next.days[day].exercise, [{ type: "力量训练", minutes: 45 }, { type: "跑步", minutes: 20 }]);
  assert.deepEqual(next.days["2026-10-19"], before.days["2026-10-19"]);
  assert.deepEqual(next.days[day].water, [250]); assert.equal(next.days[day].plan, "rest");
  assert.equal(weekSummary(next, day).strengthDays, 1); assert.equal(summary(next, day).minutes, 65);
  assert.equal(validState(next), true);
});

test("exercise edit validation rejects bad indexes and values without mutating records", () => {
  const day = "2026-10-20"; const state = updateDay(empty(), day, "exercise", { type: "篮球", minutes: 30 });
  const before = structuredClone(state);
  for (const index of [-1, 1, 0.5, "0", null]) assert.throws(() => updateDay(state, day, "editExercise", { index, type: "跑步", minutes: 20 }));
  for (const minutes of [0, 721, 1.5, "30", NaN]) assert.throws(() => updateDay(state, day, "editExercise", { index: 0, type: "跑步", minutes }));
  assert.throws(() => updateDay(state, day, "editExercise", { index: 0, type: "不存在", minutes: 20 }));
  assert.throws(() => updateDay(state, "2026-10-21", "editExercise", { index: 0, type: "跑步", minutes: 20 }, day));
  assert.deepEqual(state, before);
});

test("exercise editing prefills, saves in place and refreshes history, weekly progress and celebration", () => {
  const h = harness(); const today = dateKey(); let state = empty(); state.goals.water = 250; state.goals.strengthDays = 1;
  state = updateDay(state, today, "water", 250); state = updateDay(state, today, "exercise", { type: "篮球", minutes: 30 });
  h.storage.set(HABITS_KEY, state); const page = h.load();
  page.editExercise({ currentTarget: { dataset: { index: 0 } } });
  assert.equal(page.data.minutesInput, "30"); assert.equal(page.data.typeIndex, TYPES.indexOf("篮球"));
  page.chooseType({ detail: { value: String(TYPES.indexOf("力量训练")) } }); page.input(event("minutesInput", "45")); page.addExercise();
  assert.equal(page.data.editExerciseIndex, -1); assert.equal(page.data.details.exercise, true);
  assert.deepEqual(page.data.day.exercise, [{ type: "力量训练", minutes: 45 }]);
  assert.equal(page.data.week.strengthDays, 1); assert.equal(page.data.recentEntries[0].minutes, 45);
  assert.equal(page.data.rings[2].status, "已达目标"); assert.equal(page.data.celebrationOpen, false);
  page.openCelebration(); assert.equal(page.data.celebrationExercise.minutes, 45);
  assert.equal(page.data.celebrationExercise.strengthStatus, "周目标已达成"); page.closeCelebration();
  assert.deepEqual(h.load().data.day.exercise, [{ type: "力量训练", minutes: 45 }]);
  page.editExercise({ currentTarget: { dataset: { index: 0 } } });
  page.chooseType({ detail: { value: String(TYPES.indexOf("篮球")) } }); page.addExercise();
  assert.equal(page.data.week.strengthDays, 0); assert.notEqual(page.data.rings[2].status, "已达目标");
  page.openCelebration(); assert.equal(page.data.celebrationExercise.minutes, 45);
  assert.notEqual(page.data.celebrationExercise.strengthStatus, "周目标已达成");
});

test("exercise editing cancellation and failed save preserve originals and allow retry", () => {
  const h = harness(); const page = h.load(); page.input(event("minutesInput", "30")); page.addExercise();
  const before = structuredClone(h.storage.get(HABITS_KEY));
  page.editExercise({ currentTarget: { dataset: { index: 0 } } }); page.input(event("minutesInput", "60")); page.cancelExerciseEdit();
  assert.equal(page.data.minutesInput, ""); assert.equal(page.data.editExerciseIndex, -1);
  assert.deepEqual(h.storage.get(HABITS_KEY), before);
  page.editExercise({ currentTarget: { dataset: { index: 0 } } }); page.input(event("minutesInput", "0")); page.addExercise();
  assert.match(page.data.error, /运动时长/); assert.equal(page.data.editExerciseIndex, 0);
  page.input(event("minutesInput", "60")); const save = wx.setStorageSync; wx.setStorageSync = () => { throw new Error("quota"); };
  page.addExercise(); assert.match(page.data.error, /没有生效/);
  assert.equal(page.data.day.exercise[0].minutes, 30); assert.equal(page.data.minutesInput, "60"); assert.equal(page.data.editExerciseIndex, 0);
  assert.deepEqual(h.storage.get(HABITS_KEY), before);
  wx.setStorageSync = save; page.addExercise(); assert.equal(page.data.day.exercise.length, 1); assert.equal(page.data.day.exercise[0].minutes, 60);
});

test("exercise editing cancels on date or tab changes and cannot shift indexes through deletion", () => {
  const h = harness(); const page = h.load(); const today = dateKey();
  page.input(event("minutesInput", "30")); page.addExercise();
  page.editExercise({ currentTarget: { dataset: { index: 0 } } }); h.modals.push({ confirm: true });
  page.removeExercise({ currentTarget: { dataset: { index: 0 } } }); assert.equal(page.data.day.exercise.length, 1);
  page.editExercise({ currentTarget: { dataset: { index: 1 } } }); assert.equal(page.data.editExerciseIndex, 0);
  page.chooseDate({ detail: { value: shiftDate(today, -1) } });
  assert.equal(page.data.editExerciseIndex, -1); assert.equal(page.data.minutesInput, "");
  assert.equal(page.data.day.exercise.length, 0); page.goToday();
  page.editExercise({ currentTarget: { dataset: { index: 0 } } }); page.switchTab({ currentTarget: { dataset: { tab: "review" } } });
  assert.equal(page.data.editExerciseIndex, -1); assert.equal(page.data.minutesInput, "");
  assert.equal(h.storage.get(HABITS_KEY).days[today].exercise[0].minutes, 30);
});

test("exercise editing across midnight aborts instead of creating a record on another date", () => {
  const h = harness(); const today = dateKey(); const yesterday = shiftDate(today, -1);
  const state = updateDay(empty(), yesterday, "exercise", { type: "跑步", minutes: 30 });
  h.storage.set(HABITS_KEY, state); const page = h.load(); page.chooseDate({ detail: { value: yesterday } });
  page.editExercise({ currentTarget: { dataset: { index: 0 } } }); page.input(event("minutesInput", "60"));
  page.setData({ today: yesterday }); page.addExercise();
  assert.equal(page.data.selected, today); assert.equal(page.data.editExerciseIndex, -1);
  assert.match(page.data.error, /日期已更新/); assert.deepEqual(h.storage.get(HABITS_KEY), state);
  assert.equal(page.data.day.exercise.length, 0);
});
test("corrupt or unavailable storage blocks writes instead of overwriting old data", () => {
  const h = harness(); h.storage.set(HABITS_KEY, { version: 2 });
  const page = h.load(); page.addWater({ currentTarget: { dataset: { amount: 250 } } });
  assert.equal(page.data.status, "corrupt"); assert.deepEqual(h.storage.get(HABITS_KEY), { version: 2 });
  assert.equal(validState({ ...empty(), days: { "2026-10-19": { water: ["250"], sleep: null, exercise: [] } } }), false);
  wx.getStorageSync = () => { throw new Error("read"); };
  assert.equal(readHabits().status, "unavailable");
});
test("goals, export, private sharing and scoped clearing work without touching Offer", () => {
  const h = harness(); const page = h.load(); h.storage.set(DRAFT_KEY, ["existing"]);
  for (const [key, value] of Object.entries({ water: 1800, sleep: 7.5, strengthDays: 2 })) chooseGoal(page, key, value);
  page.saveGoals(); assert.deepEqual(h.load().data.goals, { water: 1800, sleep: 7.5, strength: 0, strengthDays: 2 });
  page.exportData(); assert.equal(JSON.parse(h.calls.copied[0]).version, 1);
  assert.deepEqual(page.onShareAppMessage(), { title: "薄肌、大水、大睡，把生活过得更有劲", path: "/pages/habits/habits", imageUrl: "/images/share-habits.png" });
  page.clearHabits(); assert.equal(h.storage.has(HABITS_KEY), true);
  h.modals.push({ confirm: true }); page.clearHabits();
  assert.deepEqual(h.storage.get(DRAFT_KEY), ["existing"]); assert.equal(h.storage.has(HABITS_KEY), false);
  h.storage.set(HABITS_KEY, empty()); clearAllData(); assert.equal(h.storage.has(HABITS_KEY), false);
});
test("midnight does not move pending water or undo onto the new date, or report an empty undo as success", () => {
  const today = dateKey(); const yesterday = shiftDate(today, -1);
  const h = harness();
  const state = updateDay(updateDay(empty(), yesterday, "water", 250), today, "water", 150);
  h.storage.set(HABITS_KEY, state);
  for (const action of ["undo", "custom"]) {
    const page = h.load();
    page.chooseDate(event("", yesterday)); page.input(event("waterInput", "350"));
    page.setData({ today: yesterday });
    if (action === "undo") page.undoWater(); else page.addWater(event(""));
    assert.equal(page.data.selected, today);
    assert.match(page.data.error, /日期已更新/);
    assert.equal(page.data.errorField, "water");
    assert.deepEqual(h.storage.get(HABITS_KEY), state);
    assert.equal(h.calls.toasts.length, 0);
  }
  const page = h.load(); page.undoWater(); page.undoWater();
  assert.match(page.data.error, /没有可撤销/);
  assert.equal(h.calls.toasts.length, 1);
  assert.deepEqual(h.storage.get(HABITS_KEY).days[yesterday].water, [250]);
});

test("returning from another tab exits completed backfill but leaves unfinished input on its own date", () => {
  const h = harness(); const page = h.load();
  const today = dateKey(); const yesterday = shiftDate(today, -1);
  page.openDay(event("", yesterday)); page.addCup();
  assert.match(page.data.notice, /月.*日/);
  assert.equal(page.data.selected, yesterday);
  page.onHide(); page.onShow(); page.addCup();
  assert.equal(page.data.selected, today);
  assert.deepEqual(page.state.days[yesterday].water, [250]);
  assert.deepEqual(page.state.days[today].water, [250]);
  page.openDay(event("", yesterday)); page.chooseSleep(event("", [8, 11]));
  page.onHide(); page.onShow();
  assert.equal(page.data.selected, yesterday); assert.equal(page.data.sleepChoice, "8小时11分钟");
  page.saveSleep(); page.input(event("waterInput", "315")); page.onHide(); page.onShow();
  assert.equal(page.data.selected, yesterday);
  page.addWater(event("")); page.onHide(); page.onShow();
  assert.deepEqual(h.storage.get(HABITS_KEY).days[yesterday].water, [250, 315]);
  assert.equal(page.data.selected, today);
});

test("a new local day refreshes selection before recording", () => {
  const h = harness();
  const page = h.load(); const today = dateKey();
  page.setData({ today: shiftDate(today, -1), selected: shiftDate(today, -1) });
  page.addWater({ currentTarget: { dataset: { amount: 250 } } });
  assert.equal(page.data.selected, today); assert.equal(page.state.days[today].water[0], 250);
});

test("review separates calendar weeks from latest-first daily records and opens the selected day", () => {
  const h = harness(); let state = empty();
  state = updateDay(state, "2026-01-01", "water", 500, "2026-01-11");
  state = updateDay(state, "2026-01-05", "exercise", { type: "力量训练", minutes: 30 }, "2026-01-11");
  state = updateDay(state, "2026-01-06", "sleep", 7, "2026-01-11");
  state = updateDay(state, "2026-01-10", "sleep", 9, "2026-01-11");
  h.storage.set(HABITS_KEY, state); const page = h.load();
  page.switchTab({ currentTarget: { dataset: { tab: "history" } } });
  page.chooseDate({ detail: { value: "2026-01-07" } });
  assert.deepEqual(page.data.recent.map((item) => item.date), Array.from({ length: 7 }, (_, i) => shiftDate("2026-01-07", -i)));
  assert.equal(page.data.recent[0].weekday, "周三"); assert.equal(page.data.recent[6].weekday, "周四");
  assert.equal(page.data.recentRecordedDays, 3);
  assert.deepEqual(page.data.recentEntries.map((item) => item.date), ["2026-01-06", "2026-01-05", "2026-01-01"]);
  assert.equal(page.data.week.start, "2026-01-05"); assert.equal(page.data.week.end, "2026-01-11");
  assert.equal(page.data.week.sleepAverage, "8.0"); assert.equal(page.data.week.waterDays, 0);
  page.openDay({ currentTarget: { dataset: { date: page.data.recent[1].date } } });
  assert.equal(page.data.tab, "today"); assert.equal(page.data.selected, "2026-01-06"); assert.deepEqual(page.data.sleepIndex, [7, 0]);
  page.addWater({ currentTarget: { dataset: { amount: 250 } } });
  assert.equal(page.data.recent[0].water, 250);
  page.chooseDate({ detail: { value: "2000-01-01" } });
  assert.deepEqual(page.data.recent.map((item) => item.date), ["2000-01-01"]);
  assert.equal(page.data.recentRecordedDays, 0);
});

test("daily cards include sleep-only days and all exercise details, and disappear only when empty", () => {
  const h = harness(); let state = empty();
  state = updateDay(state, "2026-01-01", "sleep", 7.5, "2026-01-07");
  state = updateDay(state, "2026-01-02", "sleep", 8, "2026-01-07");
  for (const type of [...TYPES, "篮球"]) state = updateDay(state, "2026-01-02", "exercise", { type, minutes: 30 }, "2026-01-07");
  state = updateDay(state, "2026-01-03", "water", 250, "2026-01-07");
  state = updateDay(state, "2026-01-03", "water", 150, "2026-01-07");
  h.storage.set(HABITS_KEY, state); const page = h.load();
  page.chooseDate({ detail: { value: "2026-01-07" } });
  assert.equal(page.data.recentEntries[0].waterCount, 2);
  assert.equal(page.data.recentEntries[0].water, 400);
  assert.deepEqual(page.data.recentEntries[1].exercise, state.days["2026-01-02"].exercise);
  assert.equal(page.data.recentEntries[1].minutes, 240);
  assert.equal(page.data.recentEntries[2].sleep, 7.5);
  page.openDay({ detail: { value: "2026-01-03" } });
  assert.equal(page.data.tab, "today"); assert.equal(page.data.selected, "2026-01-03");
  page.undoWater(); page.undoWater(); assert.equal(page.data.recentRecordedDays, 2);
  page.openDay({ detail: { value: "2026-01-02" } });
  for (let i = 0; i < 8; i++) {
    h.modals.push({ confirm: true }); page.removeExercise({ currentTarget: { dataset: { index: 0 } } });
  }
  assert.equal(page.data.recentEntries[0].exercise.length, 0);
  assert.equal(page.data.recentEntries[0].sleep, 8);
  h.modals.push({ confirm: true }); page.removeSleep();
  assert.equal(page.data.recentRecordedDays, 1);
  page.openDay({ detail: { value: "2026-01-01" } });
  h.modals.push({ confirm: true }); page.removeSleep();
  assert.deepEqual(page.data.recentEntries, []);
  page.switchTab({ currentTarget: { dataset: { tab: "history" } } });
  page.openDay({ detail: { value: "1999-12-31" } });
  assert.equal(page.data.tab, "history"); assert.equal(page.data.selected, "2026-01-01");
});

test("goal selectors preserve existing custom values, support unset and ignore invalid selections", () => {
  const h = harness(); const state = empty(); state.goals = { water: 1735, sleep: 7.25, strength: 9 };
  h.storage.set(HABITS_KEY, state); let page = h.load();
  for (const field of page.data.goalFields) assert.equal(field.options[field.index].value, state.goals[field.key] || 0);
  page.saveGoals(); assert.deepEqual(h.load().data.goals, { ...state.goals, strengthDays: 0 });
  const before = structuredClone(page.data.goalsForm);
  for (const [key, index] of [["water", -1], ["sleep", 999], ["strengthDays", 1.5], ["unknown", 0]]) page.chooseGoal(event(key, index));
  assert.deepEqual(page.data.goalsForm, before);
  chooseGoal(page, "water", 2000);
  assert.equal(h.load().data.goals.water, 1735);
  chooseGoal(page, "sleep", 0); chooseGoal(page, "strengthDays", 0); page.saveGoals();
  page = h.load(); assert.deepEqual(page.data.goals, { water: 2000, sleep: 0, strength: 9, strengthDays: 0 });
  assert.equal(page.data.goalFields[1].options[page.data.goalFields[1].index].label, "不设置");
});

test("goal rings keep daily and weekly periods distinct and never invent an unset target", () => {
  let state = empty();
  state = updateDay(state, "2026-10-18", "exercise", { type: "力量训练", minutes: 30 }, "2026-10-20");
  state = updateDay(state, "2026-10-19", "exercise", { type: "力量训练", minutes: 30 }, "2026-10-20");
  state = updateDay(state, "2026-10-20", "exercise", { type: "篮球", minutes: 60 }, "2026-10-20");
  state = updateDay(state, "2026-10-20", "water", 500, "2026-10-20");
  assert.deepEqual(goalProgress(state, "2026-10-20").map((ring) => [ring.percent, ring.status]), [[0, "未设目标"], [0, "未设目标"], [0, "未设目标"]]);
  state.goals = { water: 1000, sleep: 8, strength: 2, strengthDays: 2 };
  let rings = goalProgress(state, "2026-10-20");
  assert.deepEqual(rings.map((ring) => ring.percent), [50, 0, 50]);
  assert.equal(rings[1].status, "未记录"); assert.equal(rings[2].period, "本周");
  state = updateDay(state, "2026-10-20", "water", 2000, "2026-10-20");
  state = updateDay(state, "2026-10-20", "sleep", 9, "2026-10-20");
  rings = goalProgress(state, "2026-10-20");
  assert.deepEqual(rings.map((ring) => ring.percent), [100, 100, 50]);
  assert.equal(rings[0].valueText, "2500 / 1000 ml");
  assert.equal(rings[1].status, "已达目标");
  assert.deepEqual(goalProgress(state, "2026-10-18").map((ring) => ring.percent), [0, 0, 50]);
  assert.deepEqual(goalProgress(state, "2026-10-26").map((ring) => ring.percent), [0, 0, 0]);
});

test("rings refresh after goal changes, record edits and undo, and survive switching sections", () => {
  const h = harness(); const page = h.load();
  chooseGoal(page, "water", 1000); page.saveGoals();
  page.addWater({ currentTarget: { dataset: { amount: 250 } } });
  assert.equal(page.data.rings[0].percent, 25);
  const save = wx.setStorageSync; wx.setStorageSync = () => { throw new Error("quota"); };
  page.addWater({ currentTarget: { dataset: { amount: 250 } } });
  assert.equal(page.data.rings[0].percent, 25);
  wx.setStorageSync = save; page.undoWater(); assert.equal(page.data.rings[0].percent, 0);
  chooseGoal(page, "water", 0); page.saveGoals(); assert.equal(page.data.rings[0].status, "未设目标");
  page.switchTab({ currentTarget: { dataset: { tab: "history" } } });
  page.openDay({ currentTarget: { dataset: { date: "2026-01-01" } } });
  assert.equal(page.data.selected, "2026-01-01"); assert.equal(page.data.tab, "today");
  assert.deepEqual(h.load().data.goals, { water: 0, sleep: 0, strength: 0, strengthDays: 0 });
});

test("daily achievement requires every configured daily goal and ignores weekly training", () => {
  let state = empty(); const day = dateKey();
  assert.equal(dailyAchievement(state, day).complete, false);
  state.goals.strength = 2;
  assert.equal(dailyAchievement(state, day).complete, false);
  state.goals.water = 250; state.goals.sleep = 8;
  state = updateDay(state, day, "water", 250);
  assert.equal(dailyAchievement(state, day).complete, false);
  state = updateDay(state, day, "sleep", 7.99);
  assert.equal(dailyAchievement(state, day).complete, false);
  state = updateDay(state, day, "sleep", 8);
  assert.equal(dailyAchievement(state, day).complete, true);
  assert.deepEqual(dailyAchievement(state, day).goals.map((goal) => goal.id), ["water", "sleep"]);
  state.goals.water = 0;
  assert.equal(dailyAchievement(state, day).complete, true);
});

test("today's final goal opens celebration once even after undo, reload and re-completion", () => {
  const h = harness(); let page = h.load();
  chooseGoal(page, "water", 1000); chooseGoal(page, "sleep", 8); page.saveGoals();
  page.addWater({ currentTarget: { dataset: { amount: 1000 } } });
  assert.equal(page.data.celebrationOpen, false);
  page.chooseSleep(event("", [8, 0])); page.saveSleep();
  assert.equal(page.data.celebrationOpen, true); assert.equal(h.calls.tabHidden, true);
  assert.equal(h.calls.routes.length, 0);
  assert.equal(h.storage.get(HABITS_KEY).celebratedOn, dateKey());
  page.closeCelebration(); assert.equal(h.calls.tabHidden, false);
  page = h.load(); page.undoWater();
  assert.equal(page.data.dailyComplete, false);
  page.addWater({ currentTarget: { dataset: { amount: 1000 } } });
  assert.equal(page.data.dailyComplete, true); assert.equal(page.data.celebrationOpen, false);
  page.openCelebration(); assert.equal(page.data.celebrationOpen, true);
});

test("failed saves do not celebrate or consume the daily celebration; retry succeeds", () => {
  const h = harness(); const page = h.load();
  chooseGoal(page, "water", 1000); page.saveGoals();
  const save = wx.setStorageSync; wx.setStorageSync = () => { throw new Error("quota"); };
  page.addWater({ currentTarget: { dataset: { amount: 1000 } } });
  assert.equal(page.data.dailyComplete, false); assert.equal(page.data.celebrationOpen, false);
  assert.equal(h.storage.get(HABITS_KEY).celebratedOn, undefined);
  wx.setStorageSync = save; page.addWater({ currentTarget: { dataset: { amount: 1000 } } });
  assert.equal(page.data.celebrationOpen, true);
});

test("history, goal edits and app reopening do not auto-celebrate; a new day can", () => {
  const h = harness(); const today = dateKey(); const yesterday = shiftDate(today, -1);
  let state = empty(); state.goals.water = 250; state.celebratedOn = yesterday;
  h.storage.set(HABITS_KEY, state); let page = h.load();
  page.chooseDate({ detail: { value: yesterday } });
  page.addWater({ currentTarget: { dataset: { amount: 250 } } });
  assert.equal(page.data.celebrationOpen, false); assert.equal(page.data.dailyComplete, false);
  page.goToday(); page.addWater({ currentTarget: { dataset: { amount: 250 } } });
  assert.equal(page.data.celebrationOpen, true); page.closeCelebration();
  page = h.load(); assert.equal(page.data.celebrationOpen, false);
  chooseGoal(page, "water", 0); page.saveGoals();
  assert.equal(page.data.celebrationOpen, false);
  assert.equal(validState({ ...empty(), celebratedOn: "invalid" }), false);
});

test("celebration dialog uses real data, restores tabs and shares only a fixed public cover", () => {
  const h = harness(); let state = empty(); state.goals.water = 250;
  state = updateDay(state, dateKey(), "water", 500); h.storage.set(HABITS_KEY, state);
  const page = h.load(); page.openCelebration(); assert.equal(page.data.celebrationOpen, true);
  assert.equal(page.data.celebrationGoals[0].valueText, "500 / 250 ml");
  const shareEvent = { from: "button" };
  assert.deepEqual(page.onShareAppMessage(shareEvent), { title: "今天的小目标完成了，一起照顾好自己", path: "/pages/habits/habits", imageUrl: "/images/share-celebration.png" });
  page.celebrationImage = "wxfile://tmp/share-cover.png";
  assert.equal(page.onShareAppMessage(shareEvent).imageUrl, "wxfile://tmp/share-cover.png");
  delete page.celebrationImage;
  assert.deepEqual(page.onShareAppMessage(), { title: "薄肌、大水、大睡，把生活过得更有劲", path: "/pages/habits/habits", imageUrl: "/images/share-habits.png" });
  page.onHide(); assert.equal(page.data.celebrationOpen, false); assert.equal(h.calls.tabHidden, false);
  assert.equal(page.onShareAppMessage(shareEvent).imageUrl, "/images/share-celebration.png");
  page.chooseDate({ detail: { value: shiftDate(dateKey(), -1) } });
  assert.equal(page.onShareAppMessage(shareEvent).imageUrl, "/images/share-habits.png");
  page.closeCelebration(); h.storage.clear(); page.load(); page.openCelebration();
  assert.equal(page.data.celebrationOpen, false);
  h.storage.set(HABITS_KEY, { invalid: true }); page.load(); page.openCelebration();
  assert.equal(page.data.celebrationOpen, false);
});

test("celebration includes all today's exercise and separately reports weekly strength days", () => {
  const h = harness(); const today = dateKey(); let state = empty();
  state.goals.water = 250; state.goals.strengthDays = 2;
  state = updateDay(state, today, "water", 500);
  for (const [type, minutes] of [["力量训练", 20], ["力量训练", 15], ["篮球", 45], ["游泳", 30]]) {
    state = updateDay(state, today, "exercise", { type, minutes });
  }
  h.storage.set(HABITS_KEY, state); const before = structuredClone(state);
  const page = h.load(); page.openCelebration();
  assert.equal(page.data.celebrationExercise.minutes, 110);
  assert.equal(page.data.celebrationExercise.detail, "力量训练 35 分钟 · 篮球 45 分钟 · 游泳 30 分钟");
  assert.equal(page.data.celebrationExercise.strengthText, "1 / 2 天");
  assert.equal(page.data.celebrationExercise.strengthStatus, "按周积累");
  assert.equal(page.data.dailyComplete, true);
  assert.deepEqual(page.data.celebrationGoals.map((item) => item.id), ["water"]);
  assert.deepEqual(h.storage.get(HABITS_KEY), before);
  assert.doesNotMatch(JSON.stringify(page.onShareAppMessage({ from: "button" })), /110|35|45|30|篮球|游泳/);
});

test("celebration distinguishes no exercise, recovery plan and unset or legacy weekly targets", () => {
  const h = harness(); const today = dateKey(); let state = empty();
  state.goals.water = 250; state.goals.strength = 2;
  state = updateDay(state, today, "water", 250);
  state = updateDay(state, today, "plan", "rest");
  h.storage.set(HABITS_KEY, state); const page = h.load(); page.openCelebration();
  assert.equal(page.data.celebrationOpen, true);
  assert.equal(page.data.celebrationExercise.minutes, 0); assert.equal(page.data.celebrationExercise.detail, "");
  assert.equal(page.data.celebrationExercise.restPlanned, true);
  assert.equal(page.data.celebrationExercise.strengthText, "0 天");
  assert.equal(page.data.celebrationExercise.strengthStatus, "未设周目标");
});

test("celebration refreshes exercise after edits and reports completed weekly targets without daily requirements", () => {
  const h = harness(); const today = dateKey(); let state = empty(); state.goals.water = 250; state.goals.strengthDays = 1;
  state = updateDay(state, today, "water", 250);
  state = updateDay(state, today, "exercise", { type: "力量训练", minutes: 20 });
  state = updateDay(state, shiftDate(monday(today), -1), "exercise", { type: "力量训练", minutes: 60 });
  h.storage.set(HABITS_KEY, state); const page = h.load(); page.openCelebration();
  assert.equal(page.data.celebrationExercise.strengthStatus, "周目标已达成");
  assert.equal(page.data.celebrationExercise.strengthText, "1 / 1 天");
  assert.equal(page.data.celebrationExercise.minutes, 20);
  page.closeCelebration(); h.modals.push({ confirm: true }); page.removeExercise({ currentTarget: { dataset: { index: 0 } } });
  page.openCelebration(); assert.equal(page.data.celebrationOpen, true);
  assert.equal(page.data.celebrationExercise.minutes, 0);
  assert.equal(page.data.celebrationExercise.strengthStatus, "按周积累");
});

test("celebration sizes a native scroll area for short viewports and leaves sharing unchanged", () => {
  const h = harness(); let state = empty(); state.goals.water = 250; state = updateDay(state, dateKey(), "water", 250);
  h.storage.set(HABITS_KEY, state); const page = h.load();
  wx.getWindowInfo = () => ({ windowHeight: 464 }); page.openCelebration();
  assert.equal(page.data.celebrationScrollHeight, 264);
  page.closeCelebration(); wx.getWindowInfo = () => ({ windowHeight: 900 }); page.openCelebration();
  assert.equal(page.data.celebrationScrollHeight, 448);
  assert.equal(page.onShareAppMessage({ from: "button" }).imageUrl, "/images/share-celebration.png");
});
