---
name: "真涨薪 · 晴海日历"
description: "用沿海版画标出日期与去向，用清楚的数字记录生活、比较选择。"
colors:
  accent: "#006d66"
  accent-strong: "#005e59"
  accent-soft: "#ddf3ee"
  water: "#0878a2"
  sleep: "#6554a6"
  exercise: "#b54725"
  water-action: "#06769c"
  water-arc: "#168dbc"
  sleep-arc: "#8770c8"
  exercise-arc: "#e8774f"
  water-track: "#d7eef6"
  sleep-track: "#eae4f7"
  exercise-track: "#fbe4d9"
  danger: "#af3438"
  surface-error: "#ffefef"
  surface-page: "#f3f8f7"
  surface-raised: "#fff"
  surface-muted: "#e8f1ef"
  text-primary: "#102f35"
  text-secondary: "#526c70"
  border-light: "#dfeae7"
  border-medium: "#c8d9d6"
typography:
  display:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"PingFang SC\", \"Helvetica Neue\", sans-serif"
    fontSize: "28px"
    fontWeight: 650
    lineHeight: 1.3
  headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"PingFang SC\", \"Helvetica Neue\", sans-serif"
    fontSize: "26px"
    fontWeight: 650
    lineHeight: 1.36
    letterSpacing: "-0.02em"
  title:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"PingFang SC\", \"Helvetica Neue\", sans-serif"
    fontSize: "18px"
    fontWeight: 650
    lineHeight: 1.4
    letterSpacing: "-0.015em"
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"PingFang SC\", \"Helvetica Neue\", sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"PingFang SC\", \"Helvetica Neue\", sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.5
  meta:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"PingFang SC\", \"Helvetica Neue\", sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.5
  action:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"PingFang SC\", \"Helvetica Neue\", sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.45
rounded:
  field: "8px"
  choice: "10px"
  action: "12px"
  offer-action: "13px"
  sheet: "16px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  gutter: "16px"
  offer-gutter: "18px"
  decision-gutter: "20px"
  section: "24px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.surface-raised}"
    typography: "{typography.action}"
    rounded: "{rounded.action}"
    padding: "11px 16px"
  button-secondary:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent}"
    typography: "{typography.action}"
    rounded: "{rounded.action}"
    padding: "11px 16px"
  offer-input:
    backgroundColor: "transparent"
    textColor: "{colors.text-primary}"
    height: "44px"
    padding: "0 4px"
  day-tabs:
    backgroundColor: "transparent"
    textColor: "{colors.text-secondary}"
    padding: "9px 2px"
  plan-selected:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent}"
    rounded: "{rounded.action}"
    padding: "10px 12px"
  log-list:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.sheet}"
    padding: "0 16px"
  ring-figure:
    width: "108px"
    height: "108px"
---

# Design System: 真涨薪 · 晴海日历

## Overview

**Creative North Star: "晴海日历"**

把每天打开的小程序做成一本沿海旅行日历。灯塔旁的天空留给日期和今天能做的事，海边列车驶向要比较的去处。插画只负责引路，翻到记录和计算，眼前就是纸白的清单。

在家里记一杯水，或通勤时比较两份工作，都能顺着同一条线读下去：先看项目，再看数值和单位，最后决定要不要改。文字说清事实，留给用户自己判断。

**Key Characteristics:**

- 画面左侧留给可操作的文字，右侧安放灯塔、松枝或列车。
- 饮水、睡眠、运动各有一色；圆环、周历和记录行相互照应。
- 同类项目共用一张白纸，数字对齐，说明紧跟数据。

## Colors

### Primary

深海松绿用于保存、计算、确认分享及领先项；墨绿用于选中的文字，薄荷浅滩托住次操作和说明。只有日常记录行沿用项目本色。

### Secondary

饮水用晴空蓝，睡眠用鸢尾紫，运动用珊瑚橙。浅色画轨道，亮色画进度和日期下的点，深色写历史数值。饮水快捷按钮用更深的蓝底配白字。决策里赭橙标出还差多少，必须写清比较对象。

**The 三色归类 Rule.** 颜色标项目，文字标周期。橙色内环是当周力量训练天数，周历橙点只表示当天有运动。

### Tertiary

砖红只用于错误和危险操作。无效输入配红粉底或红色边线，紧跟可修正的范围。

### Neutral

海盐白铺满页面，纸白承载清单、表单和结果。浅青灰用于表头、未选分段底板；松墨写正文，礁灰写说明。行间用薄雾线，输入底线加深一级。

## Typography

全程使用系统无衬线。周统计主数值最醒目，结果首句次之；日期和 Offer 入口使用 25px 半粗字。分组标题略收字距，字段名称常驻，附注只放单位、口径或短提示。

**The 读得出单位 Rule.** 金额、时长和次数用系统字体的等宽数字，单位紧随数值；长值换行，不截断有效位。

## Layout

单列居中。日常与决策首页最大宽度 580px，左右各留 16px；周刊 540px、Offer 流程 560px，左右各留 18px；其余决策页 640px，左右各留 20px。固定操作栏上方保留可滚动的末行空间，并计入底部安全区。

日历插画高 33vw（115–196px），列车插画高 36vw（124–198px）。图上文字独立排版，背景裁切不能带走操作信息。七日横排，周统计两列，历史记录三列；长结论自然换行，三份工作遇到长数值时指标名另起一行。

日常与 Offer 在宽度不超过 360px 时把侧距收至 12px，三环缩到 87px；决策首页和其他决策页在 350px 收紧，周刊在 364px 收紧。小屏允许滚动，保持记录入口和返回路径可达。

## Elevation & Depth

**The 纸面平放 Rule.** 普通分组靠留白和细线分层，只有遮住下层内容的弹框需要投影。

底部操作栏用白底和上分隔线。达成弹框暗化背景，锁住底层滚动并隐藏底部 Tab；内容独立滚动，关闭和分享始终可见，退出后恢复。减少动态效果时关闭弹框入场和彩屑，保留文字反馈。

## Shapes

白纸分组统一大圆角，图与正文在同一外框内裁切。按钮比外框收一级，日常输入框再收一级。分隔线细至 1px；线描图标圆头圆角，箭头向右表示进入、向下表示展开。圆形留给进度、日期标记和状态点。

## Components

### 操作与选项

决策主按钮深绿底白字，次按钮浅绿底绿字，最小高度 50px；周刊按钮至少 48px。按压降低不透明度，加载时保留位置并防止重复提交。训练与恢复用并排选项，已选项加内边线和“已选”文字，再点可撤销。

### 输入与比较

日常展开后使用 48px 高输入框，聚焦换绿边。Offer 每次填写一份工作，切换栏显示进度，字段左侧常驻标签与提示，右侧保留 44px 高的数字输入、单位与清除位。错误与对应字段关联。五险一金按需展开，底栏显示估算与下一步。

结果先写结论，再列收入、时间和已填保障。年综合价值与综合时薪用细条辅助比较，保留数值与领先文字。税前保证收入和公司公积金分列，48 个工作周、240 个通勤日的口径可查。反超滑杆只改临时假设，核对项用原生三态选择器。

### 导航与清单

原生 Tab 默认进入「日常」，「决策」保留 Offer 直达入口和其余六个场景；旧分享路径仍直达录入。日常页内的「今天／回顾／我的节奏」用加粗文字和短下划线标识当前项。切到过去改为「补记」，展示日期和「回到今天」。

记录行左侧展开明细，右侧记一杯水或打开对应编辑区。饮水明细按记入顺序倒排，默认三杯；有时间显示时间，没有时间显示杯序。睡眠归到醒来日期，睡前准备不计时长，安排不计运动。修改饮水或运动时标清正在修改的条目并允许取消；切日、换页签时退出编辑。最近运动只填表，不自动提交。

「我的节奏」中备份与恢复并列，展开后收起清除入口。恢复预览把新增、相同和不同的日期分开，明确说明整日替换与目标设置的影响；默认不替换本机已有记录。每次恢复均需二次确认。

### 三环与周刊

三环从外到内依次是当天饮水、当天睡眠、自然周内去重的力量训练日。圆心只画日出和潮线。未设目标留空轨，超过目标最多画一圈；实际值、目标和单位另列。只有已设的每日目标全部满足时，今天成功保存记录才触发达成弹框，每日自动展示至多一次，可主动回看。

回顾点日期可以补记，周刊按所选自然周汇总。分享默认只带封面心情，不带日期或记录；用户主动开启记录、生成预览并确认后，图片才可带本周日期与汇总。达成分享始终用独立静态封面。

## Do's and Don'ts

### Do:

- Do 保留微信导航、返回手势、原生选择器和底部安全区；在 320px 窄屏检查每个触控区至少 44 × 44px。
- Do 保持正文高对比，选中态同时使用文字与形状提示，给读屏提供项目、周期、数值和状态。
- Do 明示本机保存与保存失败；清除前说明范围并确认，修改失败保留原记录和输入。
- Do 在分享前展示接收者能看见的内容；选项变化立即作废旧预览。

### Don't:

- Don't 用断签、排名、额外奖励或健康评分解释进度；未记录的睡眠不按零小时统计。
- Don't 把占位提示当作标签，把未知值当作零，或把示例数据当作真实记录。
- Don't 用不透明的总分替用户选方案，把税前估算说成税后收入，或把临时试算写回原账。
- Don't 在分享链接、标题或静态达成封面中携带薪资、个人记录或核对状态。
