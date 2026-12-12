const { dateKey, readHabits, saveHabits } = require("../../utils/habits");
const { MAX_BYTES, parseBackup, serializeBackup, previewBackup, mergeBackup, exportPath, removeExport } = require("../../utils/habit-backup");

const backupView = { backupPanel: "", backupError: "", preview: null, fileBusy: false };

const backupActions = {
  resetBackup(panel = "") {
    this.backupText = "";
    this.pendingRestore = null;
    this.fileRequest = null;
    this.setData({ ...backupView, backupPanel: panel });
  },
  toggleBackup(event) {
    if (this.data.fileBusy) return;
    const panel = event.currentTarget.dataset.panel;
    this.resetBackup(this.data.backupPanel === panel ? "" : panel);
    if (this.data.backupPanel) wx.pageScrollTo({ selector: "#backup", duration: 180 });
  },
  exportData() {
    if (!this.state) return;
    let data;
    try { data = serializeBackup(this.state); }
    catch (_) { return this.setData({ backupError: "未复制，请检查记录内容和设备日期。" }); }
    wx.setClipboardData({ data, success: () => {
      this.setData({ notice: "已复制 JSON，可粘贴到文件留存", backupError: "" });
    }, fail: () => this.setData({ backupError: "复制失败，请重试或导出文件。" }) });
  },
  exportFile() {
    if (!this.state || this.data.fileBusy) return;
    if (!wx.shareFileMessage) return this.setData({ backupError: "当前微信不能发送文件，请复制 JSON 留存。" });
    const state = this.state;
    wx.showModal({ title: "导出日常记录？", content: "文件含有未加密的个人记录和目标。请在微信中选择自己的文件传输助手，避免发给他人。", confirmText: "选接收人", success: ({ confirm }) => {
      if (!confirm || this.state !== state || this.data.backupPanel !== "export" || this.data.fileBusy) return;
      this.setData({ fileBusy: true, backupError: "" });
      const finish = (error) => {
        const clean = removeExport();
        const failed = error && !/cancel/i.test(error.errMsg || "");
        this.setData({ fileBusy: false, backupError: !clean ? "临时文件未能清理，请重新打开小程序。" :
          failed ? "文件导出失败，请重试或复制 JSON。" : "" });
      };
      try {
        wx.getFileSystemManager().writeFileSync(exportPath(), serializeBackup(state), "utf8");
        wx.shareFileMessage({ filePath: exportPath(), fileName: "日常记录-" + dateKey() + ".json",
          success: () => finish(), fail: finish });
      } catch (error) { finish(error); }
    } });
  },
  chooseBackup() {
    if (this.data.fileBusy) return;
    if (!wx.chooseMessageFile) return this.setData({ backupError: "当前微信不能选文件，请改用粘贴 JSON。" });
    this.setData({ fileBusy: true, backupError: "" });
    const request = this.fileRequest = {};
    const finish = error => {
      if (this.fileRequest !== request) return;
      this.fileRequest = null;
      this.setData({ fileBusy: false, backupError: error || "" });
    };
    try {
      wx.chooseMessageFile({ count: 1, type: "file", extension: ["json"],
        fail: error => finish(/cancel/i.test(error.errMsg) ? "" : "选取文件失败，请重试或粘贴 JSON。"),
        success: ({ tempFiles }) => {
          if (this.fileRequest !== request) return;
          const file = tempFiles?.[0];
          if (!file?.path || !/\.json$/i.test(file.name)) return finish("请选择 JSON 备份文件。");
          if (!Number.isFinite(file.size) || file.size > MAX_BYTES) return finish("请选择 2 MB 以内的备份文件。");
          try {
            const text = wx.getFileSystemManager().readFileSync(file.path, "utf8");
            finish();
            this.previewRestore(text);
          } catch (_) { finish("文件无法读取，请重试或粘贴 JSON。"); }
        },
      });
    } catch (_) { finish("选取文件失败，请重试或粘贴 JSON。"); }
  },
  inputBackup(event) {
    this.backupText = event.detail.value;
    if (this.data.backupError) this.setData({ backupError: "" });
  },
  previewPaste() { this.previewRestore(this.backupText); },
  previewRestore(text) {
    if (!this.state || this.data.tab !== "settings") return;
    this.pendingRestore = null;
    try {
      const backup = parseBackup(text);
      const preview = previewBackup(this.state, backup);
      this.pendingRestore = { backup, base: this.state };
      this.backupText = "";
      wx.hideKeyboard();
      this.setData({ preview, backupError: "" }, () => wx.pageScrollTo({ selector: "#backup", duration: 180 }));
    } catch (error) { this.setData({ backupError: error.message, preview: null }); }
  },
  setRestoreOption(event) {
    const key = event.currentTarget.dataset.key;
    const preview = this.data.preview;
    if (!preview || !["restoreSettings", "replace"].includes(key)) return;
    this.setData({ preview: { ...preview, [key]: event.detail.value === true } });
  },
  cancelRestore() { this.resetBackup("import"); },
  confirmRestore() {
    const pending = this.pendingRestore;
    const p = this.data.preview;
    if (!pending || !p || (!p.added && !(p.replace && p.conflicts) && !p.restoreSettings)) return;
    const changes = [`新增 ${p.added} 天。`];
    if (p.conflicts) changes.push(p.replace ? `替换 ${p.conflicts} 天的整日记录，原内容将丢失。` : `保留本机 ${p.conflicts} 天的不同记录。`);
    changes.push(p.restoreSettings ? "使用备份中的目标和常用杯。" : "保留本机目标和常用杯。");
    wx.showModal({ title: "确认恢复日常记录？", content: changes.join(""), confirmText: "恢复", success: ({ confirm }) => {
      if (!confirm || pending !== this.pendingRestore || p !== this.data.preview) return;
      const current = readHabits();
      if (!current.state) return this.setData({ backupError: "本机记录暂时读不出来，没有写入。请稍后重试。" });
      if (pending.base !== this.state || JSON.stringify(current.state) !== JSON.stringify(pending.base)) {
        this.load();
        this.setData({ backupPanel: "import", backupError: "本机记录有变化，请重新选择备份并预览。" });
        return;
      }
      const next = mergeBackup(current.state, pending.backup, p);
      if (!saveHabits(next)) return this.setData({ backupError: "恢复失败，原记录未改动。请检查本机空间后重试。" });
      this.load();
      wx.showToast({ title: "已恢复日常记录", icon: "success" });
    } });
  },
};

module.exports = { backupView, backupActions };
