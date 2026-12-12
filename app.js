const { removeExport } = require("./utils/habit-backup");

App({
  onLaunch() { removeExport(); },
  globalData: {
    productName: "真涨薪",
  },
});
