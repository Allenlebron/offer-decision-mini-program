const { dateKey, validState, sleepDuration } = require("./habits");

const MAX_BYTES = 2 * 1024 * 1024;
const only = (value, fields) => Object.keys(value).every(key => fields.includes(key));
const fields = {
  state: ["version", "goals", "days", "preferences", "celebratedOn"],
  goals: ["water", "sleep", "strength", "strengthDays"],
  day: ["water", "waterTimes", "sleep", "exercise", "feeling", "plan", "windDown"],
  exercise: ["type", "minutes"],
  preferences: ["cup"],
};

// A backup is a standalone v1 habits document, never an arbitrary storage dump.
function parseBackup(text, today = dateKey()) {
  if (typeof text !== "string" || !text.trim()) throw new Error("请先粘贴完整的备份内容。");
  if (text.length > MAX_BYTES) throw new Error("备份太大，请选择 2 MB 以内的记录文件。");
  let state;
  try { state = JSON.parse(text.trim()); }
  catch (_) { throw new Error("无法读取 JSON，请确认备份内容完整。"); }
  if (state?.version !== 1) throw new Error("不支持这个备份版本，请使用日常记录的 v1 备份。");
  if (!validState(state) || !only(state, fields.state) || !only(state.goals, fields.goals) ||
      (state.preferences && !only(state.preferences, fields.preferences)) ||
      Object.values(state.days).some(day =>
        !only(day, fields.day) || day.exercise.some(item => !only(item, fields.exercise)) ||
        (!day.water.length && day.sleep === null && !day.exercise.length && !day.plan && !day.windDown))) {
    throw new Error("内容不符合日常记录格式，请检查备份。");
  }
  if (state.celebratedOn > today || Object.keys(state.days).some(key => key > today)) {
    throw new Error("备份含有未来日期，请检查设备日期和备份。");
  }
  return state;
}

// Use the same field lists for both directions. Ignore unrelated local metadata, never send it.
function serializeBackup(state) {
  const pick = (source, keys) => Object.fromEntries(keys.map(key => [key, source[key]]));
  const backup = pick(state, fields.state);
  backup.goals = pick(state.goals, fields.goals);
  if (state.preferences) backup.preferences = pick(state.preferences, fields.preferences);
  backup.days = {};
  for (const [key, day] of Object.entries(state.days)) {
    backup.days[key] = pick(day, fields.day);
    backup.days[key].exercise = day.exercise.map(item => pick(item, fields.exercise));
  }
  const text = JSON.stringify(backup);
  parseBackup(text);
  return text;
}

function sameDay(a, b) {
  return a.sleep === b.sleep && a.feeling === b.feeling && a.plan === b.plan && !!a.windDown === !!b.windDown &&
    a.water.length === b.water.length && a.water.every((v, i) => v === b.water[i] && (a.waterTimes?.[i] || null) === (b.waterTimes?.[i] || null)) &&
    a.exercise.length === b.exercise.length && a.exercise.every((item, i) => item.type === b.exercise[i].type && item.minutes === b.exercise[i].minutes);
}

function settingsText({ goals, preferences }) {
  const strength = goals.strengthDays === undefined && goals.strength ? `旧目标 ${goals.strength} 次/周` :
    goals.strengthDays ? `${goals.strengthDays} 天/周` : "未设";
  return [
    "饮水 " + (goals.water ? goals.water + " ml" : "未设"),
    "睡眠 " + (goals.sleep ? sleepDuration(goals.sleep) : "未设"),
    "力量 " + strength,
    "常用杯 " + (preferences?.cup || 250) + " ml",
  ].join(" · ");
}

function previewBackup(local, backup) {
  const dates = Object.keys(backup.days).sort();
  const conflicts = [];
  let cups = 0, nights = 0, workouts = 0, added = 0, same = 0;
  for (const key of dates) {
    const day = backup.days[key];
    cups += day.water.length;
    nights += Number(day.sleep !== null);
    workouts += day.exercise.length;
    if (!local.days[key]) added++;
    else if (sameDay(local.days[key], day)) same++;
    else conflicts.push(key);
  }
  const settingsDiffer = ["water", "sleep", "strength", "strengthDays"].some(k => local.goals[k] !== backup.goals[k]) ||
    local.preferences?.cup !== backup.preferences?.cup;
  const fresh = !Object.keys(local.days).length && !local.preferences && !Object.values(local.goals).some(Boolean);
  return {
    version: backup.version, count: dates.length, start: dates[0] || "", end: dates[dates.length - 1] || "",
    cups, nights, workouts, added, same, conflicts: conflicts.length, conflictDates: conflicts.slice(0, 3).join("、"),
    settingsDiffer, settingsText: settingsText(backup), restoreSettings: settingsDiffer && fresh, replace: false,
  };
}

function mergeBackup(local, backup, { replace, restoreSettings }) {
  const next = { ...local, days: { ...local.days } };
  for (const [key, day] of Object.entries(backup.days)) {
    if (!local.days[key] || (replace && !sameDay(local.days[key], day))) next.days[key] = day;
  }
  if (restoreSettings) {
    next.goals = backup.goals;
    if (backup.preferences) next.preferences = backup.preferences;
    else delete next.preferences;
  }
  if (backup.celebratedOn && (!next.celebratedOn || next.celebratedOn < backup.celebratedOn) &&
      (!local.days[backup.celebratedOn] || replace)) next.celebratedOn = backup.celebratedOn;
  return next;
}

const exportPath = () => wx.env.USER_DATA_PATH + "/daily-backup.json";
function removeExport() {
  // Also called at cold start in case WeChat closed during file sharing.
  try {
    const fs = wx.getFileSystemManager?.();
    if (!fs?.unlinkSync) return true;
    fs.unlinkSync(exportPath());
    return true;
  } catch (error) { return /no such file|not exist|ENOENT/i.test(error.errMsg || error.message); }
}

module.exports = { MAX_BYTES, parseBackup, serializeBackup, previewBackup, mergeBackup, exportPath, removeExport };
