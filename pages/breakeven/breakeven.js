const { calculateJob, analyzeResults } = require("../../utils/offer-analysis");
const { getMetrics, updateMetrics } = require("../../utils/storage");
const { loadOfferResult } = require("../../utils/offer-session");
const { buildSharePath, enableShareMenu, SHARE_IMAGE } = require("../../utils/share");

function toNumber(value) {
  return Number.parseFloat(value);
}

function shortJobTitle(job) {
  return {
    current: "当前",
    offerA: "A",
    offerB: "B",
  }[job.id] || job.title;
}

// Native sliders operate on integer ticks. Keep the original hundredths if
// present; otherwise use tenths for both the stated threshold and the slider.
function tickScale(value) {
  return Math.round(value * 100) % 10 ? 100 : 10;
}

function minimumTicks(delta, scale) {
  const ticks = delta * scale;
  return Math.max(1, Math.ceil(ticks - 1e-8));
}

function tickText(ticks, scale) {
  return (ticks / scale).toFixed(scale === 100 ? 2 : 1);
}

function buildScenario(leftJob, rightJob, index) {
  const rawJobs = [leftJob, rightJob];
  const results = rawJobs.map(calculateJob);
  const analysis = analyzeResults(results);
  if (!analysis.breakEven) return null;

  const { winner, challenger, extraBonusMonths, weeklyHoursReduction } =
    analysis.breakEven;
  const challengerJob = rawJobs.find((job) => job.id === challenger.id);
  const originalBonus = toNumber(challengerJob.guaranteedBonusMonths);
  const originalWeeklyHours = toNumber(challengerJob.weeklyHours);
  const bonusScale = tickScale(originalBonus);
  const hoursScale = tickScale(originalWeeklyHours);
  const extraTicks = minimumTicks(extraBonusMonths, bonusScale);
  const reductionTicks = weeklyHoursReduction === null ? null : minimumTicks(weeklyHoursReduction, hoursScale);
  const originalBonusTicks = Math.round(originalBonus * bonusScale);
  const originalHoursTicks = Math.round(originalWeeklyHours * hoursScale);
  const targetBonusTicks = originalBonusTicks + extraTicks;
  const targetHoursTicks = reductionTicks === null ? null : originalHoursTicks - reductionTicks;
  const canReduceHours = targetHoursTicks !== null && targetHoursTicks >= hoursScale;

  return {
    id: `${leftJob.id}-${rightJob.id}`,
    index,
    label: `${shortJobTitle(leftJob)} vs ${shortJobTitle(rightJob)}`,
    title: `${challenger.title} 要追平 ${winner.title}`,
    winner,
    challengerJob: { ...challengerJob },
    extraBonusText: `+${tickText(extraTicks, bonusScale)}个月`,
    canReduceHours,
    hoursReductionText: canReduceHours ? `−${tickText(reductionTicks, hoursScale)}小时` : "仅靠工时无法追平",
    bonusScale, hoursScale, originalBonusTicks, originalHoursTicks, targetBonusTicks, targetHoursTicks,
    bonusMin: 0,
    bonusMax: Math.max(6, Math.ceil(targetBonusTicks / bonusScale + 1)),
    hoursMin: canReduceHours ? Math.max(1, Math.floor(targetHoursTicks / hoursScale - 5)) : 1,
    hoursMax: Math.min(168, Math.max(60, Math.ceil(originalWeeklyHours + 5))),
  };
}

function evaluateScenario(scenario, bonusTicks, hoursTicks) {
  const bonusValue = bonusTicks / scenario.bonusScale;
  const weeklyHoursValue = hoursTicks / scenario.hoursScale;
  const simulatedJob = {
    ...scenario.challengerJob,
    guaranteedBonusMonths: String(bonusValue),
    weeklyHours: String(weeklyHoursValue),
  };
  const simulated = calculateJob(simulatedJob);
  const delta = scenario.winner.hourlyValue - simulated.hourlyValue;
  const caughtUp = delta <= 0.01;

  return {
    bonusTicks, hoursTicks,
    draftBonusText: tickText(bonusTicks, scenario.bonusScale),
    draftWeeklyHoursText: tickText(hoursTicks, scenario.hoursScale),
    caughtUp,
    statusText: caughtUp ? "已经追平" : "还未追平",
    statusDelta: caughtUp ? "当前假设已达到目标" : `差 ¥${Math.ceil(delta)}/时`,
  };
}

Page({
  data: {
    empty: false,
    scenarios: [],
    activeScenarioIndex: 0,
    activeScenario: null,
    bonusTicks: 0,
    draftBonusText: "0.0",
    hoursTicks: 0,
    draftWeeklyHoursText: "0.0",
    statusText: "",
    statusDelta: "",
    caughtUp: false,
  },

  onLoad(options = {}) {
    if (options.source === "timeline_breakeven") { wx.redirectTo({ url: "/pages/calculator/calculator" }); return; }
    enableShareMenu();
    this.loadScenarios();
  },

  onShow() {
    const payload = loadOfferResult();
    if (JSON.stringify(payload?.jobs) !== this.resultSnapshot) this.loadScenarios();
  },

  loadScenarios() {
    const payload = loadOfferResult();
    this.resultSnapshot = JSON.stringify(payload?.jobs);
    if (!payload) {
      this.setData({ empty: true });
      return;
    }

    const pairs = [];
    for (let left = 0; left < payload.jobs.length - 1; left += 1) {
      for (let right = left + 1; right < payload.jobs.length; right += 1) {
        pairs.push([payload.jobs[left], payload.jobs[right]]);
      }
    }

    const scenarios = pairs
      .map(([leftJob, rightJob], index) =>
        buildScenario(leftJob, rightJob, index),
      )
      .filter(Boolean)
      .map((scenario, index) => ({
        ...scenario,
        index,
        selected: index === 0,
      }));

    if (!scenarios.length) {
      this.setData({ empty: true });
      return;
    }

    this.setData({ scenarios, empty: false });
    this.syncScenario(0);
  },

  syncScenario(index) {
    const activeScenario = this.data.scenarios[index];
    if (!activeScenario) return;
    const evaluation = evaluateScenario(
      activeScenario,
      activeScenario.originalBonusTicks,
      activeScenario.originalHoursTicks,
    );

    this.setData({
      activeScenarioIndex: index,
      activeScenario,
      scenarios: this.data.scenarios.map((scenario, scenarioIndex) => ({
        ...scenario,
        selected: scenarioIndex === index,
      })),
      ...evaluation,
    });
  },

  switchScenario(event) {
    const index = Number(event.currentTarget.dataset.index);
    if (!Number.isInteger(index)) return;
    this.syncScenario(index);
  },

  applyTarget(event) {
    const scenario = this.data.activeScenario;
    const target = event.currentTarget.dataset.target;
    if (target === "bonus") this.setData(evaluateScenario(scenario, scenario.targetBonusTicks, scenario.originalHoursTicks));
    if (target === "hours" && scenario.canReduceHours) this.setData(evaluateScenario(scenario, scenario.originalBonusTicks, scenario.targetHoursTicks));
  },

  changeBonus(event) {
    const value = Number(event.detail.value);
    const scenario = this.data.activeScenario;
    if (!Number.isInteger(value) || value < 0 || value > scenario.bonusMax * scenario.bonusScale) return;
    this.setData(evaluateScenario(scenario, value, this.data.hoursTicks));
  },

  changeWeeklyHours(event) {
    const value = Number(event.detail.value);
    const scenario = this.data.activeScenario;
    if (!Number.isInteger(value) || value < scenario.hoursMin * scenario.hoursScale || value > scenario.hoursMax * scenario.hoursScale) return;
    this.setData(evaluateScenario(scenario, this.data.bonusTicks, value));
  },

  resetScenario() {
    this.syncScenario(this.data.activeScenarioIndex);
  },

  backToResult() {
    const pages = getCurrentPages();
    if (pages.length > 1) wx.navigateBack();
    else wx.reLaunch({ url: "/pages/result/result" });
  },

  onShareAppMessage() {
    const metrics = getMetrics();
    updateMetrics({ shares: metrics.shares + 1 });
    return {
      title: "算清收入和时间，看看哪个 Offer 更值",
      path: buildSharePath("breakeven"),
      imageUrl: SHARE_IMAGE,
    };
  },

  onShareTimeline() {
    return {
      title: "真涨薪｜关键反超条件",
      query: "source=timeline_breakeven",
      imageUrl: SHARE_IMAGE,
    };
  },
});
