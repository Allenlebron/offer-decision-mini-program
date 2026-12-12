const { TYPES, FEELINGS, CUPS, dateKey, validDate, shiftDate, dayData, sleepParts, sleepDuration, readHabits, saveHabits, clearRecords, recordsRevision, parseNumber, updateDay, recentExercises, summary, weekSummary, goalProgress, dailyAchievement } = require("../../utils/habits");
const { enableShareMenu, scenarioShare, celebrationShare } = require("../../utils/share");
const { previewBackup, removeExport } = require("../../utils/habit-backup");
const { backupView, backupActions } = require("./backup");

Page({
  ...backupActions,
  data: { tab: "today", today: "", selected: "", status: "ready", error: "", errorField: "", notice: "", waterInput: "", minutesInput: "", typeIndex: 0, types: TYPES,
    ...backupView,
    waterRows: [], editWaterIndex: -1, undoCup: 0, exerciseChoices: [],
    sleepHours: null, sleepIndex: [7, 30], sleepChoice: "",
    sleepRange: [Array.from({ length: 25 }, (_, n) => n + " 小时"), Array.from({ length: 60 }, (_, n) => n + " 分钟")],
    details: { water: false, sleep: false, exercise: false }, editExerciseIndex: -1, feedbackKind: "", scene: {}, cup: 250, cupIndex: 1,
    cups: CUPS.map((value) => `${value} ml`), feelings: FEELINGS, feelingIndex: 0,
    goalsForm: { water: 0, sleep: 0, strength: 0 }, goalFields: [], goals: {}, day: { water: [], sleep: null, exercise: [] }, stats: {}, week: {}, recent: [], recentEntries: [], recentRecordedDays: 0, rings: [], dailyComplete: false,
    celebrationOpen: false, celebrationDate: "", celebrationGoals: [], celebrationExercise: {}, celebrationScrollHeight: 448, confetti: Array.from({ length: 10 }, (_, i) => ({
      left: 8 + i * 9, drift: (i % 2 ? 1 : -1) * (12 + i * 2), rotate: i * 37,
      delay: i % 4 * 60, color: ["#168DBC", "#8770C8", "#006D66", "#E8774F"][i % 4],
    })) },
  onLoad() {
    enableShareMenu(); this.load();
    const path = `${wx.env.USER_DATA_PATH}/share-celebration.png`;
    wx.getFileSystemManager().copyFile({ srcPath: celebrationShare().imageUrl, destPath: path,
      success: () => { this.celebrationImage = path; } });
  },
  onReady() { this.ringsReady = true; this.drawRings(); },
  onShow() {
    if (this.loadedRevision !== recordsRevision()) this.load();
    if (!this.state) return;
    this.refreshDate();
    const { tab, selected, today, day, waterInput, minutesInput, sleepHours, feelingIndex, editExerciseIndex } = this.data;
    if (tab === "today" && selected !== today && !waterInput && !minutesInput && editExerciseIndex < 0 && this.data.editWaterIndex < 0 &&
        sleepHours === day.sleep && feelingIndex === Math.max(0, FEELINGS.indexOf(day.feeling))) {
      this.goToday();
      return;
    }
    this.updateScene(); this.drawRings();
  },
  onHide() { this.clearUndo(); this.closeCelebration(); },
  onUnload() { this.fileRequest = null; this.pendingRestore = null; clearTimeout(this.undoTimer); this.closeCelebration(); },
  clearUndo() {
    clearTimeout(this.undoTimer);
    if (this.data.undoCup) this.setData({ undoCup: 0 });
  },
  drawRings() {
    if (!this.ringsReady || this.data.tab !== "today" || this.data.status !== "ready" || this.data.celebrationOpen) return;
    wx.createSelectorQuery().select("#goal-rings").fields({ node: true, size: true }).exec((result) => {
      const canvas = result[0]?.node;
      if (!canvas || this.data.tab !== "today" || this.data.status !== "ready" || this.data.celebrationOpen) return;
      const ratio = wx.getWindowInfo().pixelRatio;
      canvas.width = result[0].width * ratio;
      canvas.height = result[0].height * ratio;
      const context = canvas.getContext("2d");
      context.scale(canvas.width / 168, canvas.height / 168);
      context.lineWidth = 14;
      context.lineCap = "round";
      this.data.rings.forEach((ring, index) => {
        const radius = 76 - index * 21;
        context.beginPath(); context.strokeStyle = ring.track;
        context.arc(84, 84, radius, 0, Math.PI * 2); context.stroke();
        if (ring.percent > 0) {
          context.beginPath(); context.strokeStyle = ring.color;
          context.arc(84, 84, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ring.percent / 100); context.stroke();
        }
      });
      // Tide mark: the centre is a fixed emblem, never an aggregate health score.
      context.lineWidth = 3.5;
      context.strokeStyle = "#E8774F";
      context.beginPath(); context.arc(84, 84, 10, Math.PI, 2 * Math.PI); context.stroke();
      context.strokeStyle = "#006D66";
      for (const y of [86, 93]) {
        context.beginPath(); context.moveTo(68, y);
        context.bezierCurveTo(74, y - 6, 79, y + 6, 85, y);
        context.bezierCurveTo(91, y - 6, 96, y + 6, 100, y); context.stroke();
      }
    });
  },
  refreshDate() {
    const today = dateKey();
    if (this.data.today !== today) {
      this.closeCelebration();
      const selected = !this.data.selected || this.data.selected === this.data.today ? today : this.data.selected;
      this.resetWater();
      this.setData({ today, selected, minutesInput: "", editExerciseIndex: -1, error: "", errorField: "", notice: "" });
      this.render(); this.fillSleep();
    }
  },
  load() {
    this.loadedRevision = recordsRevision();
    this.resetBackup();
    this.resetWater();
    const result = readHabits(); this.state = result.state;
    this.setData({ status: result.status, error: "", errorField: "", notice: "", editExerciseIndex: -1, minutesInput: "", today: dateKey(), selected: this.data.selected || dateKey() });
    if (this.state) { this.render(); this.fillSleep(); this.fillGoals(); }
  },
  render() {
    if (!this.state) return;
    const selected = this.data.selected;
    const stats = summary(this.state, selected);
    const recent = Array.from({ length: 7 }, (_, i) => {
      const date = shiftDate(selected, -i);
      const day = dayData(this.state, date);
      return { ...summary(this.state, date), waterCount: day.water.length, exercise: day.exercise, weekday: date === this.data.today ? "今天" :
        ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][new Date(`${date}T12:00:00`).getDay()] };
    }).filter((item) => validDate(item.date));
    const recentEntries = recent.filter((item) => item.recorded);
    const week = weekSummary(this.state, selected);
    const weekDays = Array.from({ length: 7 }, (_, i) => {
      const date = shiftDate(week.start, i);
      const day = dayData(this.state, date);
      const items = [day.water.length && "饮水", day.sleep !== null && "睡眠", day.exercise.length && "运动"].filter(Boolean);
      const disabled = !validDate(date) || date > this.data.today;
      return { date, disabled, weekday: "一二三四五六日"[i], number: Number(date.slice(8)),
        water: !!day.water.length, sleep: day.sleep !== null, exercise: !!day.exercise.length,
        label: disabled ? "不可记录" : items.join("、") || "未记录" };
    });
    const rings = goalProgress(this.state, selected);
    const current = selected === this.data.today;
    const dateLabel = `${Number(selected.slice(5, 7))}月${Number(selected.slice(8))}日`;
    const day = dayData(this.state, selected);
    this.setData({ day, waterRows: this.cupRows(day), exerciseChoices: recentExercises(this.state, selected),
      stats, goals: this.state.goals, week, weekDays,
      dateLabel, selectedYear: selected.slice(0, 4), weekday: "周" + weekDays.find((item) => item.date === selected).weekday,
      hasTargets: rings.some((ring) => ring.goal), isCurrentWeek: week.start <= this.data.today && week.end >= this.data.today,
      recent, recentEntries, recentRecordedDays: recentEntries.length,
      cup: this.state.preferences?.cup || 250, cupIndex: CUPS.indexOf(this.state.preferences?.cup || 250),
      rings, dailyComplete: current && dailyAchievement(this.state, selected).complete }, () => this.drawRings());
    this.updateScene();
  },
  updateScene(hour = new Date().getHours()) {
    const historical = this.data.selected !== this.data.today;
    const scene = historical ? { action: "water", historical: true } :
      hour >= 21 || hour < 5 ? { action: "windDown", label: this.data.day.windDown ? "查看睡前准备" : "准备休息了" } :
      hour < 11 && this.data.day.sleep === null ? { action: "sleep", label: "记下昨晚睡眠" } :
      !this.data.stats.water ? { action: "water", label: `记一杯水 · ${this.data.cup} ml` } :
      !this.data.day.exercise.length && this.data.day.plan !== "rest" ? { action: "exercise", label: "安排今天的运动" } :
      { action: "journal", label: "翻开生活周刊" };
    this.setData({ scene });
  },
  actScene() {
    const { action, historical } = this.data.scene;
    if (historical) return this.focusDetail("water");
    if (action === "water") this.addCup();
    else if (action === "journal") this.openJournal();
    else if (action === "windDown") {
      if (this.data.day.windDown) wx.pageScrollTo({ selector: "#wind-down", duration: 200 });
      else this.windDown();
    } else this.focusDetail(action);
  },
  focusDetail(key) {
    if (!["water", "sleep", "exercise"].includes(key)) return;
    this.setData({ details: { ...this.data.details, [key]: true } }, () => wx.pageScrollTo({ selector: `#habit-${key}`, duration: 200 }));
  },
  toggleDetail(event) {
    const key = event.currentTarget.dataset.key;
    if (!["water", "sleep", "exercise"].includes(key)) return;
    if (!this.data.details[key]) return this.focusDetail(key);
    if (key === "water" && this.data.editWaterIndex >= 0) this.cancelWaterEdit();
    this.setData({ details: { ...this.data.details, [key]: false } });
  },
  fillSleep() {
    const day = dayData(this.state, this.data.selected);
    const previous = dayData(this.state, shiftDate(this.data.selected, -1)).sleep;
    const initial = day.sleep ?? previous ?? (this.state.goals.sleep || 7.5);
    this.setData({ sleepHours: day.sleep, sleepIndex: sleepParts(initial),
      sleepChoice: day.sleep === null ? "" : sleepDuration(day.sleep),
      feelingIndex: Math.max(0, FEELINGS.indexOf(day.feeling)) });
  },
  chooseSleep(event) {
    const selected = this.data.selected;
    this.refreshDate();
    if (selected !== this.data.selected) return this.showError("日期已更新，请重新选择睡眠时长。", "sleep");
    const [hours, minutes] = Array.isArray(event.detail.value) ? event.detail.value : [];
    const total = hours * 60 + minutes;
    if (!Number.isInteger(hours) || !Number.isInteger(minutes) || minutes < 0 || minutes > 59 || total < 6 || total > 1440) {
      this.setData({ sleepHours: null, sleepChoice: "" });
      return this.showError("睡眠时长请选择 6 分钟至 24 小时。", "sleep");
    }
    this.setData({ sleepIndex: [hours, minutes], sleepHours: total / 60, sleepChoice: sleepDuration(total / 60),
      error: "", errorField: "", notice: "" });
  },
  fillGoals() {
    const goals = this.state.goals;
    const goalFields = [
      { key: "water", label: "每天饮水", unit: "ml", values: [1000, 1500, 1700, 1800, 2000, 2500, 3000] },
      { key: "sleep", label: "每天睡眠", unit: "小时", values: [6, 6.5, 7, 7.5, 8, 8.5, 9] },
      { key: "strengthDays", label: "每周力量训练", unit: "天", values: [1, 2, 3, 4, 5, 6, 7] },
    ].map(({ key, label, unit, values }) => {
      const value = goals[key] || 0;
      const choices = [...new Set([0, ...values, value])].sort((a, b) => a - b);
      return { key, label, index: choices.indexOf(value),
        options: choices.map((value) => ({ value, label: !value ? "不设置" : key === "sleep" ? sleepDuration(value) : `${value} ${unit}` })) };
    });
    this.setData({ goalsForm: { ...goals, strengthDays: goals.strengthDays || 0 }, goalFields });
  },
  switchTab(event) {
    if (this.data.backupPanel) this.resetBackup();
    this.clearUndo();
    if (this.data.editWaterIndex >= 0) this.cancelWaterEdit();
    if (this.data.editExerciseIndex >= 0) this.cancelExerciseEdit();
    this.refreshDate(); this.setData({ tab: event.currentTarget.dataset.tab, error: "", errorField: "", notice: "" }, () => this.drawRings());
    if (this.data.tab === "settings" && this.state) this.fillGoals();
  },
  chooseDate(event) {
    const selected = event.detail.value;
    if (!validDate(selected) || selected > dateKey()) return;
    this.resetWater();
    this.setData({ selected, error: "", errorField: "", notice: "", feedbackKind: "", minutesInput: "", editExerciseIndex: -1, details: { water: false, sleep: false, exercise: false } }); this.render(); this.fillSleep();
  },
  openDay(event) {
    const date = event.detail?.value || event.currentTarget.dataset.date;
    if (!validDate(date) || date > dateKey()) return;
    this.chooseDate({ detail: { value: date } });
    this.setData({ tab: "today" }, () => {
      this.drawRings();
      wx.pageScrollTo({ scrollTop: 0, duration: 0 });
    });
  },
  goToday() {
    this.refreshDate();
    this.chooseDate({ detail: { value: this.data.today } });
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },
  input(event) {
    const key = event.currentTarget.dataset.key;
    if (["waterInput", "minutesInput"].includes(key)) this.setData({ [key]: event.detail.value, error: "", errorField: "", notice: "" });
  },
  chooseGoal(event) {
    const key = event.currentTarget.dataset.key;
    const field = this.data.goalFields.find((item) => item.key === key);
    const index = Number(event.detail.value);
    if (!field || !Number.isInteger(index) || !field.options[index]) return;
    this.setData({ goalsForm: { ...this.data.goalsForm, [key]: field.options[index].value },
      goalFields: this.data.goalFields.map((item) => item.key === key ? { ...item, index } : item), error: "", errorField: "", notice: "" });
  },
  chooseType(event) { this.setData({ typeIndex: Number(event.detail.value) }); },
  chooseFeeling(event) {
    const index = Number(event.detail.value);
    if (Number.isInteger(index) && FEELINGS[index]) this.setData({ feelingIndex: index });
  },
  chooseCup(event) {
    const index = Number(event.detail.value);
    if (!this.state || !Number.isInteger(index) || !CUPS[index]) return;
    this.commit({ ...this.state, preferences: { cup: CUPS[index] } }, "常用杯容量已保存");
  },
  addCup() { this.addWater({ currentTarget: { dataset: { amount: this.data.cup } } }); },
  planDay(event) {
    this.refreshDate();
    const plan = event.currentTarget.dataset.plan;
    const value = this.data.day.plan === plan ? null : plan;
    this.change("plan", value, value === null ? "已取消安排，运动记录保持不变。" : plan === "rest" ? "恢复也是安排，不用补一个训练任务。" : "今天想练一练，完成后再记下。", "exercise");
  },
  windDown() {
    this.refreshDate();
    if (this.data.selected !== this.data.today) return;
    this.change("windDown", !this.data.day.windDown, this.data.day.windDown ? "已撤销睡前准备，不影响睡眠记录。" : "睡前准备记下了。放下手机，晚安。", "sleep");
  },
  showError(message, errorField = "") {
    this.setData({ error: message, errorField, notice: "", ...(errorField ? { details: { ...this.data.details, [errorField]: true } } : {}) });
    if (!errorField) wx.showToast({ title: message, icon: "none" });
  },
  commit(next, notice, celebrate = false, feedbackKind = "", undoCup = 0) {
    if (celebrate) next = { ...next, celebratedOn: this.data.selected };
    if (!saveHabits(next)) { this.showError("未能保存，这次操作没有生效。请重试。", feedbackKind); return false; }
    this.clearUndo();
    this.state = next; this.render(); this.setData({ error: "", errorField: "", notice, feedbackKind });
    if (celebrate) this.openCelebration();
    else if (undoCup && !this.data.details.water) {
      this.setData({ undoCup });
      this.undoTimer = setTimeout(() => this.clearUndo(), 5000);
      this.undoTimer.unref?.();
    }
    else wx.showToast({ title: notice, icon: "none" });
    return true;
  },
  change(action, value, notice, feedbackKind = "") {
    if (!this.state) return false;
    const selected = this.data.selected;
    this.refreshDate();
    if (selected !== this.data.selected) {
      this.showError("日期已更新，未改动记录。请核对日期后再操作。", feedbackKind);
      return false;
    }
    try {
      const next = updateDay(this.state, selected, action, value);
      const celebrate = ["water", "editWater", "sleep"].includes(action) && selected === dateKey() && next.celebratedOn !== selected &&
        !dailyAchievement(this.state, selected).complete && dailyAchievement(next, selected).complete;
      return this.commit(next, selected === this.data.today ? notice : this.data.dateLabel + " · " + notice, celebrate, feedbackKind, action === "water" ? value : 0);
    }
    catch (error) { this.showError(error.message, feedbackKind); return false; }
  },
  resetWater() {
    this.clearUndo();
    this.cupLimit = 3;
    this.setData({ editWaterIndex: -1, waterInput: "" });
  },
  cupRows(day) {
    return day.water.slice(-this.cupLimit).reverse().map((amount, n) => {
      const index = day.water.length - 1 - n;
      return { index, amount, time: day.waterTimes?.[index] || "" };
    });
  },
  moreWater() {
    this.cupLimit += 10;
    this.setData({ waterRows: this.cupRows(this.data.day) });
  },
  addWater(event) {
    const amount = event.currentTarget.dataset.amount;
    const index = this.data.editWaterIndex;
    if (index >= 0) {
      if (amount) return;
      const value = parseNumber(this.data.waterInput, 1, 2000, true);
      if (this.change("editWater", { index, amount: value }, "饮水量已更新", "water")) this.cancelWaterEdit();
      return;
    }
    // A quick cup is a new action; an open editor belongs to the displayed date.
    if (amount) this.refreshDate();
    const value = amount || parseNumber(this.data.waterInput, 1, 2000, true);
    if (this.change("water", Number(value), `已记录 ${value} ml`, "water") && !amount) this.setData({ waterInput: "" });
  },
  undoWater() {
    if (this.data.editWaterIndex < 0) this.change("undoWater", null, "已撤销最后一杯", "water");
  },
  editWater(event) {
    const { selected, editWaterIndex } = this.data;
    this.refreshDate();
    const index = Number(event.currentTarget.dataset.index);
    if (selected !== this.data.selected || editWaterIndex >= 0 || !Number.isInteger(index) || !this.data.day.water[index]) return;
    this.clearUndo();
    this.setData({ editWaterIndex: index, waterInput: String(this.data.day.water[index]), error: "", errorField: "", notice: "" },
      () => this.focusDetail("water"));
  },
  cancelWaterEdit() {
    this.setData({ editWaterIndex: -1, waterInput: "", error: "", errorField: "" });
  },
  removeWater(event) {
    const index = Number(event.currentTarget.dataset.index);
    const { selected, day, editWaterIndex } = this.data;
    const state = this.state;
    if (editWaterIndex >= 0 || !Number.isInteger(index) || !day.water[index]) return;
    wx.showModal({ title: "删除这杯水？", content: `${selected} · 第 ${index + 1} 杯，${day.water[index]} ml`, confirmText: "删除", success: ({ confirm }) => {
      if (!confirm || this.data.editWaterIndex >= 0 || this.state !== state || selected !== this.data.selected) return;
      this.change("removeWater", index, "已删除这杯水", "water");
    } });
  },
  saveSleep() {
    const selected = this.data.selected;
    this.refreshDate();
    if (selected !== this.data.selected) return this.showError("日期已更新，请重新选择睡眠时长。", "sleep");
    const value = this.data.sleepHours;
    if (value === null) return this.showError("请先选择睡眠时长。", "sleep");
    if (this.change("sleep", { hours: value, feeling: FEELINGS[this.data.feelingIndex] }, selected === this.data.today ? "已记录昨晚睡眠" : "已保存睡眠", "sleep")) {
      this.fillSleep(); this.setData({ details: { ...this.data.details, sleep: false } });
    }
  },
  fillExercise(event) {
    const { selected, editExerciseIndex, minutesInput, exerciseChoices } = this.data;
    this.refreshDate();
    const choice = exerciseChoices[event.currentTarget.dataset.index];
    if (selected !== this.data.selected || editExerciseIndex >= 0 || minutesInput || !choice) return;
    this.setData({ typeIndex: TYPES.indexOf(choice.type), minutesInput: String(choice.minutes), error: "", errorField: "", notice: "" });
  },
  addExercise() {
    const editing = this.data.editExerciseIndex >= 0;
    this.refreshDate();
    if (editing && this.data.editExerciseIndex < 0) { this.showError("日期已更新，未保存修改。请重新选择记录。"); return; }
    const value = { type: TYPES[this.data.typeIndex], minutes: parseNumber(this.data.minutesInput, 1, 720, true), index: this.data.editExerciseIndex };
    if (this.change(editing ? "editExercise" : "exercise", value, editing ? "运动记录已更新，周统计已同步。" : "已记录这次运动", "exercise")) {
      this.setData({ minutesInput: "", editExerciseIndex: -1, details: { ...this.data.details, exercise: editing } });
    }
  },
  editExercise(event) {
    if (!this.state || this.data.editExerciseIndex >= 0) return;
    const selected = this.data.selected;
    this.refreshDate();
    if (selected !== this.data.selected) return;
    const index = Number(event.currentTarget.dataset.index);
    const record = Number.isInteger(index) && dayData(this.state, selected).exercise[index];
    if (!record) { this.showError("这条记录已不存在，请重新选择"); return; }
    this.setData({ editExerciseIndex: index, typeIndex: TYPES.indexOf(record.type), minutesInput: String(record.minutes),
      details: { ...this.data.details, exercise: true }, error: "", errorField: "", notice: "" },
    () => wx.pageScrollTo({ selector: "#exercise-editor", duration: 200 }));
  },
  cancelExerciseEdit() {
    this.setData({ editExerciseIndex: -1, minutesInput: "", typeIndex: 0, error: "", errorField: "", notice: "" });
  },
  removeExercise(event) {
    if (this.data.editExerciseIndex >= 0) return;
    const index = Number(event.currentTarget.dataset.index);
    const selected = this.data.selected;
    wx.showModal({ title: "删除这条运动记录？", content: `${selected} 的记录，删除后周统计会一起更新。`, confirmText: "删除", success: (result) => {
      if (!result.confirm) return;
      this.refreshDate();
      if (selected !== this.data.selected) { wx.showToast({ title: "日期已变化，未删除记录，请重新选择。", icon: "none" }); return; }
      this.change("removeExercise", index, "已删除运动记录");
    } });
  },
  removeSleep() {
    const selected = this.data.selected;
    wx.showModal({ title: "删除这天的睡眠记录？", content: `${selected} 的睡眠记录。`, confirmText: "删除", success: (result) => {
      if (!result.confirm) return;
      this.refreshDate();
      if (selected !== this.data.selected) { wx.showToast({ title: "日期已变化，未删除记录，请重新选择。", icon: "none" }); return; }
      if (this.change("sleep", null, "已删除睡眠记录")) this.fillSleep();
    } });
  },
  saveGoals() {
    if (this.commit({ ...this.state, goals: { ...this.data.goalsForm } }, "目标已保存") && this.pendingRestore) {
      const preview = previewBackup(this.state, this.pendingRestore.backup);
      this.pendingRestore.base = this.state;
      this.setData({ preview, backupError: "" });
    }
  },
  clearHabits() {
    wx.showModal({ title: "清除日常打卡数据？", content: "将删除本机打卡记录、目标和常用杯。已导出的备份与决策数据不受影响。", confirmText: "清除", confirmColor: "#A12F39", success: (result) => {
      if (!result.confirm) return;
      if (!removeExport()) return this.showError("备份临时文件未清除，请稍后重试。");
      try { clearRecords(); this.load(); wx.showToast({ title: "日常打卡数据已清除", icon: "none" }); }
      catch (_error) { this.showError("清除失败，请重试"); }
    } });
  },
  openAbout() { wx.navigateTo({ url: "/pages/about/about" }); },
  openJournal() { wx.navigateTo({ url: `/pages/journal/journal?date=${this.data.selected}` }); },
  openCelebration() {
    if (!this.state) return;
    this.refreshDate();
    const today = dateKey();
    const achievement = dailyAchievement(this.state, today);
    if (!achievement.complete || this.data.selected !== today) return;
    const day = dayData(this.state, today);
    const strength = goalProgress(this.state, today).find((item) => item.id === "strength");
    const exercise = {
      minutes: summary(this.state, today).minutes,
      detail: TYPES.filter((type) => day.exercise.some((item) => item.type === type))
        .map((type) => `${type} ${day.exercise.filter((item) => item.type === type).reduce((sum, item) => sum + item.minutes, 0)} 分钟`).join(" · "),
      strengthText: strength.valueText,
      strengthStatus: !strength.goal ? "未设周目标" : strength.percent >= 100 ? "周目标已达成" : "按周积累",
      restPlanned: day.plan === "rest",
    };
    wx.hideKeyboard();
    wx.hideTabBar({ animation: false });
    this.setData({ celebrationOpen: true, celebrationDate: today, celebrationGoals: achievement.goals, celebrationExercise: exercise,
      celebrationScrollHeight: Math.max(160, Math.min(448, wx.getWindowInfo().windowHeight - 200)) });
  },
  closeCelebration() {
    if (!this.data.celebrationOpen) return;
    this.setData({ celebrationOpen: false }, () => this.drawRings());
    wx.showTabBar({ animation: false });
  },
  keepCelebrationOpen() {},
  onShareAppMessage(event) {
    if (event?.from === "button" && this.state && this.data.selected === dateKey() &&
      dailyAchievement(this.state, dateKey()).complete) {
      const share = celebrationShare();
      return { ...share, imageUrl: this.celebrationImage || share.imageUrl };
    }
    return scenarioShare("habits");
  },
  onShareTimeline() { const share = scenarioShare("habits"); return { title: share.title, imageUrl: share.imageUrl }; },
});
