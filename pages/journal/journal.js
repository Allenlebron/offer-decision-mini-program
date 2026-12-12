const { dateKey, validDate, readHabits, weeklyJournal, shiftDate, summary } = require("../../utils/habits");
const { enableShareMenu, scenarioShare } = require("../../utils/share");

function journalView(state, date) {
  const journal = weeklyJournal(state, date);
  const days = Array.from("一二三四五六日", (weekday, index) => {
    const key = shiftDate(journal.start, index);
    return { date: key, weekday, number: Number(key.slice(-2)), recorded: summary(state, key).recorded };
  });
  const facts = [];
  if (journal.waterDays) facts.push({ label: "饮水记录", value: journal.waterDays, unit: "天" });
  if (journal.sleepDays) facts.push({ label: "平均睡眠", note: `已记 ${journal.sleepDays} 天`, value: journal.sleepAverageShort, unit: "" });
  if (journal.minutes) facts.push({ label: "运动时长", value: journal.minutes, unit: "分钟" });
  if (journal.strengthDays) facts.push({ label: "力量训练", note: `共 ${journal.strength} 次`, value: journal.strengthDays, unit: "天" });
  return { ...journal, days, rows: facts };
}

function paintPostcard(canvas, coast, title, journal, includeFacts) {
  canvas.width = 1000; canvas.height = 800;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, 1000, 800);
  if (coast) ctx.drawImage(coast, 0, 0, 1000, 370);
  else { ctx.fillStyle = "#DDF3EE"; ctx.fillRect(0, 0, 1000, 370); }
  ctx.fillStyle = "#102F35"; ctx.font = "600 54px sans-serif";
  ctx.fillText("这一周，", 60, 108);
  ctx.fillText(`${title}。`, 60, 184);
  if (includeFacts) {
    ctx.fillStyle = "#006D66"; ctx.font = "600 31px sans-serif";
    ctx.fillText(`${journal.start}  —  ${journal.end}`, 60, 446);
    ctx.fillStyle = "#102F35"; ctx.font = "32px sans-serif";
    const facts = journal.facts.length ? journal.facts : ["这一周还没有记录。"];
    facts.forEach((fact, index) => ctx.fillText(fact, 60, 512 + index * 54));
  } else {
    ctx.fillStyle = "#006D66"; ctx.font = "600 43px sans-serif";
    ctx.fillText("练一点，喝够水，睡好觉。", 60, 498);
    ctx.fillStyle = "#526C70"; ctx.font = "36px sans-serif";
    ctx.fillText("做一件，也很好。", 60, 578);
  }
  ctx.fillStyle = "#DFEAE7"; ctx.fillRect(60, 710, 880, 2);
  ctx.fillStyle = "#006D66"; ctx.font = "600 28px sans-serif";
  ctx.fillText("三件小事 · 生活周刊", 60, 763);
  ctx.fillStyle = "#526C70"; ctx.textAlign = "right"; ctx.font = "26px sans-serif";
  ctx.fillText(includeFacts ? "个人记录，不作健康评价" : "薄肌 · 大水 · 大睡", 940, 763);
}

Page({
  data: { status: "ready", journal: {}, titles: ["给自己留了些时间", "练一点，睡好一点", "按自己的节奏来"],
    titleIndex: 0, includeFacts: false, preview: "", generating: false, error: "" },
  onLoad(options = {}) {
    enableShareMenu();
    this.date = validDate(options.date) && options.date <= dateKey() ? options.date : dateKey();
    this.load();
  },
  load() {
    const result = readHabits();
    this.invalidatePreview();
    this.setData({ status: result.status, journal: result.state ? journalView(result.state, this.date) : {} });
  },
  invalidatePreview() {
    this.revision = (this.revision || 0) + 1;
    this.setData({ preview: "", generating: false, error: "" });
  },
  chooseTitle(event) {
    const index = Number(event.detail.value);
    if (!Number.isInteger(index) || !this.data.titles[index]) return;
    this.invalidatePreview(); this.setData({ titleIndex: index });
  },
  chooseFacts(event) { this.invalidatePreview(); this.setData({ includeFacts: event.detail.value === true }); },
  onUnload() { this.revision = (this.revision || 0) + 1; },
  showPreview(event) {
    if (this.data.preview && event.currentTarget.dataset.src === this.data.preview) {
      wx.pageScrollTo({ selector: "#share-preview", duration: 200 });
    }
  },
  createPreview() {
    if (this.data.status !== "ready" || this.data.generating) return;
    const revision = this.revision = (this.revision || 0) + 1;
    const { journal, includeFacts, titles, titleIndex } = this.data;
    this.setData({ generating: true, preview: "", error: "" });
    const fail = () => { if (this.revision === revision) this.setData({ generating: false, error: "分享卡未能生成，请重试。" }); };
    wx.createSelectorQuery().in(this).select("#journal-canvas").fields({ node: true }).exec((result) => {
      if (this.revision !== revision) return;
      const canvas = result[0]?.node;
      if (!canvas) return fail();
      const render = (coast) => {
        if (this.revision !== revision) return;
        try {
          paintPostcard(canvas, coast, titles[titleIndex], journal, includeFacts);
          wx.canvasToTempFilePath({ canvas, fileType: "png", success: (result) => {
            if (this.revision !== revision) return;
            this.setData({ preview: result.tempFilePath, generating: false });
          }, fail }, this);
        } catch (_error) { fail(); }
      };
      if (!canvas.createImage) return render(null);
      try {
        const coast = canvas.createImage();
        coast.onload = () => render(coast);
        coast.onerror = () => render(null);
        coast.src = "/images/coast.jpg";
      } catch (_error) { render(null); }
    });
  },
  onShareAppMessage(event) {
    if (event?.from === "button" && this.data.preview && !this.data.generating) {
      return { title: `这一周，${this.data.titles[this.data.titleIndex]}。`, path: "/pages/habits/habits", imageUrl: this.data.preview };
    }
    return scenarioShare("habits");
  },
  onShareTimeline() { const share = scenarioShare("habits"); return { title: share.title, imageUrl: share.imageUrl }; },
});
