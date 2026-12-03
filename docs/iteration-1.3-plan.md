# 备料与长期保存迭代 · 1.3

> **For agentic workers:** Use superpowers:subagent-driven-development to implement each independently verifiable task. Check completed steps only after observed verification.

**Goal:** 让用户知道还缺多少豆，并防止损坏数据、误删除和并行页面操作造成作品丢失。

**Architecture:** 备料是纯函数，库存是独立的本地数据与备份。作品库在新版键 `pixel-beads:library:v2` 不存在时读取旧版数组；首次修改将活动作品与回收站作为一个容器写入新版键，保留 `pixel-beads:projects:v1` 原文，隔离旧页面继续写入。库存和作品库的异步修改分别持有同源 Web Locks 独占锁，在锁内读取并检查期望版本，再一次写入。

**Tech Stack:** 既有 React、TypeScript、Vite、Vitest、Playwright，不增加运行时依赖。

**Spec:** 下方设计约定；研究证据见 `research-materials-1.3.md`，代码审计复现在忽略目录 `test-results-files-13/storage-audit-results.json`。

## 设计约定

- 纯前端、本地处理、无账户或上传接口；已有项目 v1、作品备份 v1 继续可读。
- 库存表示盒内可用豆，不包含底板上已经拼好的豆。导出、编辑、拼制打卡均不自动扣库存。候选颜色开关与库存数量互相独立。
- 未填写库存是未知，不能视为 0；输入 0 才表示确认无库存。数量为 0–999999 的整数。
- 范围可选整图或未完成部分；份数 1–100，损耗为整数百分比。相同物料身份先合并需求，再执行 `Math.ceil(base * copies * (100 + sparePercent) / 100)`，最后只减一次库存。50 颗加 10% 必须等于 55。
- 身份包含豆子直径、来源、规范色号与 RGB。可验证的 MARD 引用跨作品共享，Studio 48/64/96 相同原色共享；无法验证的颜色按作品 ID 隔离。`clip_` 字符串或 `mixed-mard` 标记不能单独证明品牌身份。自定义作品副本有新 ID，其私有库存不自动猜测迁移。
- 库存单项更新检查该项原版本，其他项的新变化保留；备份导入检查整体预览版本，一次写入。导入预览显示新增和冲突，默认保留已有，用户可明确选择用备份替换，不相加。
- 无 Web Locks 的浏览器保留读取/导出能力，写操作清楚报错，不假称并发安全。本站 HTTPS 与 localhost 可用。
- 回收站最多 20 件、不自动过期。满时拒绝新的删除；永久删除须在产品内二次确认。删除检查卡片期望快照，恢复时同 ID 已占用则恢复为独立副本。全部作品备份包含回收作品副本，恢复后作为普通收藏。
- 损坏存稿读取明确抛错，所有自动保存保留原文。持久提示提供原文下载、当前作品下载和明确替换操作；替换必须核对原始字符串。
- 已打开旧版本页面依照现有 Service Worker 等待策略保持原资源组合；升级说明提示关闭旧页面后重新打开。
- 旧版收藏迁移后不混入日常备份，避免永久删除的作品被旧库再次带回；「旧版作品」提供单独备份，损坏时下载原文。保留旧数据占用空间，不自动删除。
- 等待库写入期间的编辑、转换参数、较新的文件/切换请求优先保留。只有成功打开收藏后才接受目标卡片基线；新建图纸在第一次收藏前保持未保存身份。

## 任务与验收

### 1. 物料模型与本地库存（core）

文件：`src/core/materials.ts`、`src/core/materials.test.ts`、`src/lib/inventory.ts`、`src/lib/inventory.test.ts`。

接口：`materialIdentity(project,color)`、`planMaterials(project,options,entries)`；`loadInventory()`、`setInventoryQuantity(identity,quantity,expected)`、`serializeInventoryBackup`、`parseInventoryBackup`、`importInventoryBackup(incoming,expected,mode)`。数量 null 删除记录并回到未知；保存返回完整最新快照。独立库存备份包含身份和数量，严格验证字段、版本、重复键、大小和所有条目。

- [x] RED：先断言 `planMaterials(fiftyBeads,{scope:'whole',copies:1,sparePercent:10},[]).rows[0].required === 55`，以及未知库存的 shortage 为 null。
- [x] 实现身份、整图/剩余需求、份数、损耗、缺豆汇总，覆盖相同身份多个别名。
- [x] RED/GREEN：覆盖同项冲突、不同项并行、配额失败、损坏存储原文保留、输入边界、备份末项损坏全批拒绝、重复导入不累加。
- [x] 输出确认的 API 类型供 UI 集成，运行独立单测。

### 2. 严格保存与回收站（files）

文件：`src/lib/storage.ts` 与单测、`src/components/LibraryBackup.tsx`、新 `RecycleBin.tsx` / CSS。

接口：`saveProject`、`deleteProject(id,expected)`、`importBackupProjects` 转 Promise；`listDeletedProjects()`、`restoreDeletedProject(deletionId,expected)`、`purgeDeletedProject(deletionId,expected)`；`CorruptDraftError.raw`、`replaceCorruptDraft(project,expectedRaw)`。主程序负责接入。

- [x] RED：保存 A 时库里包含坏 B，操作拒绝且 localStorage 原文完全相同；较新同 ID 重复记录不能被容错列表静默丢掉。
- [x] RED：损坏 draft 启动及 500ms 自动保存后原文不变；旧卡片不能删除另一页更新的作品。
- [x] 实现严格写、锁内并发检查、单键回收/恢复、20件上限与确认永久删除、备份包含回收作品。
- [x] 覆盖迁移、配额异常、恢复同 ID 副本、备份完整性及单次写入，运行相关单测。

### 3. 备料 UI 与主程序集成（root）

文件：新 `MaterialsPlanner.tsx` / CSS、`src/lib/materialsExport.ts` 与单测、`PalettePanel.tsx`、`App.tsx`、浏览器测试。

- [x] 增加“库存与缺豆清单”入口；整图/剩余、份数、损耗、库存编辑、全部/缺豆/未知筛选、合计与购物 CSV。
- [x] 库存备份独立导入/导出，显示冲突数量与合并方式；保存错误保留输入，跨页更改提供重新读取。
- [x] 修复旧备料预估的浮点取整；保留现有价格估算，文案明确屏幕参考色。
- [x] 主程序所有异步库写入口等待成功后更新界面；接入回收站与损坏草稿恢复条；更新依赖原数组的浏览器断言。
- [x] 真实浏览器验证手机/桌面、键盘、深浅色、无网络、库存未知/0、多页面更新、备份来回与删除恢复；新增截图。

### 4. 独立审核与交付

- [x] 源码研究文档固定仓库提交，明确借鉴的行为与未采用的后端部分。
- [x] 不同代理复查数据与界面；发现问题先复现、修复后回归。
- [x] 全部单测、浏览器、离线、类型、构建、格式、相对链接、源数据哈希通过。
- [x] README 图文、版本记录、验证记录与使用说明更新。
- [x] 发布版本、校验资源包、GitHub 检查与 Pages 部署、线上新增流程和离线验证。结果见 [验收与发布记录](verification.md)。
