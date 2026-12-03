# 真实库存、补货清单与删除恢复 · 1.3 源码研究

研究日期：2026-12-03。比较基线是已发布 Pixel Beads v1.2.0，提交 `8d712b127307423dfae24f33582e3e0f66c33cc1`。本文区分已经读到的源码行为与本产品的设计建议，不代表 1.3 已实现或通过验收；实施范围见 [1.3 计划](iteration-1.3-plan.md)，最终交付以更新日志和实际验证记录为准。

本轮尝试了网页搜索和仓库页面读取，本子任务未取得可读正文。随后通过公开 Git 读取新对象的提交，并从 GitHub 下载该提交的源码归档；另外两项使用 1.2 已固定的归档，重新核对本轮涉及的实现和调用。没有安装或运行竞品，也没有执行它们的测试。下文引用测试仅说明存在相应断言，不表示测试已通过。没有复制竞品代码、数据、图纸或素材。

## 比较对象与结论

| 对象与固定提交                                                                                                                     | 本轮重新确认的实现                                                                                                                       | 不能据此推断的能力                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| [Aswellle/Pindou-Studio](https://github.com/Aswellle/Pindou-Studio/tree/1151e5398d8ec42b20cf461fe185a67d1f1ee8f7) · `1151e5398d8e` | 数量可以为 `null`；缺口只在库存已知时计算；色卡有豆径信息；个人色卡及库存备份；用户可开启导出后扣库存。A1–A6。                           | 尺寸匹配检查不等于库存键包含尺寸；导出后逐条扣减不保证整批原子提交；个人色卡备份不包含作品集；删除不是回收站。                   |
| [xigua03/pindou-studio](https://github.com/xigua03/pindou-studio/tree/5b59b467aee90c7182ef2b40f5b9b3336c1d8b1a) · `5b59b467aee9`   | 按色卡和色号登记数量，整图需求减已有数量，清单按缺口排序；详情页调用打印和 CSV；另存图纸历史版本。X1–X5。                                | 未登记与 0 被合并；`noData` 类型未在购物计算中产生；购物清单不扣除拼制进度；图纸版本不等于完整回收站。                           |
| [qiuyue97/pindou-helper](https://github.com/qiuyue97/pindou-helper/tree/28fda688cc2fdac0cb8e330f313c3b92d37b14a3) · `28fda688cc2f` | 本轮新增独立核查对象。库存变更记为操作，删除也是操作；撤销/恢复操作后重算库存；界面先预览撤销影响。库存核对与扣减是两个明确动作。Q1–Q6。 | 使用 Python/API/数据库，不是纯前端；核对时未登记按 0，扣减可形成负数；库存没有豆径维度；可撤销库存删除不代表可恢复全部文件删除。 |

qiuyue97 的数据模型是库存行与操作流水，前端通过接口读写，结构与前两项的本地色卡/图纸仓库不同；本轮没有发现它在所读 README 中声明基于前两项二次开发。把它作为独立实现对照，不将“未发现声明”当作全面的代码血缘鉴定。本产品只借鉴操作语义，不引入它的账号、服务器、数据库或识别服务。

## v1.2 的实际差距

基线的 [availableColors.ts](https://github.com/lazySir/Pixel-Beads/blob/8d712b127307423dfae24f33582e3e0f66c33cc1/src/lib/availableColors.ts) 保存的是“此色可用于匹配”的色号数组，没有每色数量。已有 [PalettePanel.tsx](https://github.com/lazySir/Pixel-Beads/blob/8d712b127307423dfae24f33582e3e0f66c33cc1/src/components/PalettePanel.tsx) 能统计整图用量和完成数，按每色总量增加损耗并估价；没有库存登记、缺口表、份数或按未完成部分备料的入口。因此不能把现有候选色开关称为数量库存。

基线 [backup.ts](https://github.com/lazySir/Pixel-Beads/blob/8d712b127307423dfae24f33582e3e0f66c33cc1/src/lib/backup.ts) 的 v1 容器只包含项目。它已经严格导出作品库和草稿、预览后以新身份追加导入，但不能迁移尚不存在的独立库存。新增库存不能悄悄塞进旧格式并继续宣称格式完全相同。

基线 [storage.ts](https://github.com/lazySir/Pixel-Beads/blob/8d712b127307423dfae24f33582e3e0f66c33cc1/src/lib/storage.ts) 的 `deleteProject` 直接过滤后写库，没有回收站；常规保存仍依赖容错列表，损坏条目可能被遗漏后写回；`loadDraft` 对解析失败返回空稿。备份路径严格，不等于所有保存和删除入口都严格。已有导入前后字符串比较也只是冲突检测，两个标签页仍可能同时读到旧值，不能声称拥有事务锁。

## 1. 未知、零和不足必须分开

Aswellle 的 `setInventory` 保留 `quantity: null`，空输入对应未登记数量；匹配结果使用独立的库存状态，已知 0 是缺货，未知的 `shortageCount` 仍是 `null`（A1）。这一点由实际分支确认，不是只读到了注释。

xigua 的 `ownedCount` 使用 `?? 0`，写入 0 又删除该项；购物计算只产生 `enough/short/none`，从不产生类型中列出的 `noData`（X1、X2）。qiuyue97 的核对接口也用 `inv.get(code, 0)`，但操作差异模型仍用缺失值与 0 区分“移除记录”和“设置零”（Q1、Q2）。三项实现对未知的处理并不一致。

建议本产品采用下列可见语义，不把未盘点误写成确定缺货：

| 用户状态                         | 保存含义                     | 缺口显示                                 |
| -------------------------------- | ---------------------------- | ---------------------------------------- |
| 从未登记，或清空输入后保存       | 未知；无库存条目或数量为空   | “待盘点”，缺口为未知，不合入确定缺口总数 |
| 明确输入 `0`                     | 已盘点，确认没有可用豆       | 显示完整计划需求作为确定缺口             |
| 明确输入正整数                   | 盒内实际可用数量             | `max(0, 计划需求 − 可用库存)`            |
| 非整数、负数、非有限值或超过上限 | 拒绝提交，保留输入并说明原因 | 沿用上次已保存结果，不把错误输入变为 0   |

建议数量范围为 0–999999 整数，与 [1.3 计划](iteration-1.3-plan.md) 一致。未知与不足应分别筛选；“确定还缺 40 颗，另有 2 色待盘点”比把未知也相加成一个总数更可靠。需求为 0 时即使库存未知，也不产生当前计划的采购需求；表格仍可保留“库存未登记”信息。

候选色许可与数量保持独立：0 库存不自动禁止配色，未知库存不自动允许或禁止配色，输入数量不改变现有图纸。

## 2. 整图、剩余需求、份数与损耗的计算顺序

xigua 的 `computeShoppingList` 调用整图的 `computeColorUsage(pattern)`，计算 `max(0, count - owned)`；详情页传入的也是完整图纸，没有传入拼制进度（X2）。Aswellle 的扣减从整个 `canvasData` 收集色数（A3），qiuyue97 的核对使用用户提交的需求文本（Q1）；本轮三个已核查入口均不能作为“自动按未完成豆格计算”的实现证据。

建议在 Pixel Beads 使用已有 `completed` 明确提供两种范围：整图用量与未完成部分。库存定义为**盒内可用豆，不含已经放在底板上的豆**。拼制打卡只是图纸进度，不代表系统核实了取料；打卡、编辑和导出都不改库存。若用户持续拼制但没有重新盘点，界面中的库存仍是上次登记值，不能承诺自动准确。

每个物料身份按以下顺序计算：

1. 汇总这个身份对应的所有颜色/别名的整图数量与完成数量。
2. 整图模式取总量；未完成模式取 `max(0, 总量 − 完成量)`。
3. 乘以份数，再增加损耗：`ceil(基础量 × 份数 × (100 + 损耗百分比) / 100)`。
4. 已知库存只减一次；未知库存不计算确定缺口。

同一物料的两个别名各需 5 颗，损耗 10%，应先合计为 10，再得到 11；不能各自取整后变成 12，也不能两行分别扣同一份库存。整数百分比采用先乘整数再除 100 的写法，避免 `50 * 1.1` 浮点尾差让向上取整误报 56；该例应为 55。

例：整图某色 50 颗，已完成 20，库存 10，损耗 10%，1 份。整图计划为 55、缺 45；剩余计划为 33、缺 23。若选择 2 份剩余，表示重复两份相同的未完成区域，计划为 66、缺 56；**不是**“把当前这份做完，再做一份全新图纸”。界面需解释该含义，或限制剩余模式的份数，不能让乘法语义隐含变化。

建议 CSV 除完整色号、名称、参考色外，还带豆径、来源/身份说明、范围、份数、损耗、基础需求、计划需求、库存状态、已知库存和确定缺口。未知值写“未登记/待盘点”，不能悄悄输出数值 0。仅导出缺货时，应另说明有多少色仍待盘点，避免“没有缺货行”被误认为已备齐。

## 3. 物料身份不能只看色号或画面颜色

Aswellle 的库存键区分 `builtin:<paletteId>:<colorId>` 与 `user:<paletteId>:<colorId>`，匹配服务另检查要求豆径与候选豆径（A2）。实际键不含豆径，所以只能证明“存在尺寸检查”，不能证明同一色号的 2.6 mm 与 5 mm 库存可独立记账。xigua 的模型为 `paletteId → code → number`；qiuyue97 的库存唯一键为 `user_id + code`，同样没有豆径列（X1、Q4）。

建议身份至少包含规范豆径、可验证来源、规范色号和 RGB。豆径指物理豆子大小，不能与图纸格数或底板 29 格大小混淆。不同豆径、不同品牌/来源、同 ID 异 RGB，均不能共享库存；相同 RGB 的不同真实色号也不能仅凭看起来一样就合并。

v1.2 没有逐色来源字段，只有项目级 `paletteId`、颜色 ID/名称/RGB，以及 `clip_…` 别名。因此：

- 可核对到内置 MARD 原始色号与原始 RGB 的颜色，才可按受限规则跨作品复用物料身份；项目级 `mixed-mard` 和可任意导入的 `clip_` 字符串都不能单独证明品牌身份。
- Studio 48/64/96 内相同原色可以共享工具内部物料身份，但仍须说明 PB 编号不是实物品牌色号。
- 无法可靠核对的自定义、修改色或导入色，先按作品身份隔离；不要凭名字或相近色猜测成品牌库存。颜色被修改后应进入不同身份，旧库存不能被重新解释成新颜色。
- 新作品副本有新 ID，无法验证的私有库存不自动迁移。若未来要共享，应显式建立物料关联，而不是把“复制图纸”当作“复制一盒豆”。

这些规则是基于现有数据结构的保守产品取舍，不能把身份识别称为实物颜色校准或品牌真伪认证。

## 4. 核对、导出与扣库存是三个动作

Aswellle 的 `handleExportComplete` 在开关启用时调用 `runInventoryDeduction`。未知库存跳过，扣至最低 0；写回逐条执行并返回成功/失败计数，调用方会提示部分失败（A3）。这确实是实现了的“导出后记账”，不是假定；但重复导出同一图纸仍可能重复扣减，且部分失败不满足本轮整批一致的要求。

qiuyue97 把只读核对 `/inventory/check` 与真正写入 `/inventory/batch` 分开；前端 `CheckDialog` 分别提供 `run` 与 `deduct`，扣减进入操作历史（Q1、Q5）。这是更清楚的动作边界。它的重算允许负数，表示账面欠量，本产品首版采用非负实际可用库存，不照搬负库存语义。

1.3 建议仅做盘点登记和补货计划。重复打印、CSV 导出、作品备份、查看预览、切换范围、拼制打卡均为库存零写入；不增加“导出即取料”。将来若做领料，应另有确认、影响清单、可撤销记录和重复提交保护，不能借一次下载暗中更新数量。

## 5. 本地并发与备份的边界

Aswellle 的本地 store 在创建时加载一次状态，`commit` 把下一个快照写入存储，成功后才替换内存值（A4）。它提供个人色卡/库存备份，合并时保留现有同 ID/同库存键并统计跳过数（A5）。这些路径能证明失败反馈与保留冲突项，不能据此声称跨标签页写入有锁。

xigua 本地库存使用响应式状态和深度监听持久化；云合并对同色数量取最大值（X3）。最大值是它的实际策略，却不能用于本产品的库存导入：一份旧备份有 100，另一页已盘点为 20，取最大值会把已经消耗的 80“补回来”；直接相加也会重复计算同一盒豆。

qiuyue97 使用数据库唯一键、操作序号及事务提交；操作流水可重算，但 `next_seq` 是查询最大序号后加一（Q3、Q4）。本轮没有并发压力验证，不能把有数据库推断为所有并发路径必然成功，更不应把服务端实现直接搬到纯前端。

建议本产品库存采用独立带版本的本地数据与备份，保存时读取最新状态并检查该项的期望版本；不同物料的更新合并保留，同项冲突明确提示重新读取。批量导入则检查预览时的整体版本，一次提交全部合法条目。所有读改写路径在同源排他锁内完成；不支持所需锁能力时保留读取/导出并明确拒绝写入，不以两次字符串比较代替锁保证。具体技术约定见实施计划。

库存备份包含完整身份、明确数量、格式版本和导出时间，严格检查全部条目、重复键、数量和文件上限。预览应显示新增、相同和冲突数量，默认保留本地已有，用户可明确选择用备份替换；两种方式都不相加。重复导入同一文件不应增加任何数量。损坏末项或配额失败时整批不写，保留原始数据和用户输入。

作品备份和库存备份的范围应分别列明。恢复图纸可能改变作品 ID，不能承诺私有物料库存自动随之绑定。备份的导出成功也不代表浏览器已经成功把文件长期保存到另一设备。

## 6. 删除是否真的能恢复

| 对象                         | 已确认的删除路径                                                                                          | 恢复边界                                                                                                                                                                                                                |
| ---------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Aswellle 库存、个人颜色/色卡 | `removeInventory` 过滤记录；删除颜色/色卡同时移除关联库存；作品 `deleteWorkRecord` 使用存储删除。A4、A6。 | 所读路径没有回收记录或库存撤销记录。个人色卡/库存可依靠事先导出的备份合并回来；这不是即时撤销，也不覆盖作品恢复。迁移备份与损坏原文备份不能当作每次删除前自动快照。                                                     |
| xigua 库存与图纸             | 库存设为 0 时删除数量项；作品删除过滤收藏，但保留历史版本表。X1、X4。                                     | `restorePatternVersion` 确实可在原作缺失时重建，但仅在已有版本快照时，且快照不是完整原作品状态。界面恢复入口依赖打开的 `working` 图纸（X5），本轮未找到面向已删除作品的独立回收站入口。不能宣称任意删除均可由用户恢复。 |
| qiuyue97 库存与识别记录      | 库存删除记录为 `delete` 操作，可将该操作 `void` 后重放；前端有影响预览和恢复操作按钮。Q1–Q3、Q5。         | 库存删除可撤销这一结论有函数与界面链路支持；后续操作仍按序重放，因此撤销结果应看影响预览。识别任务删除则直接删除数据库记录和原图文件（Q6），不能把库存历史能力扩大为全站回收站。                                        |

建议 Pixel Beads 将作品删除改为可见回收站。活动作品与回收记录在同一个持久化容器内一次变更，避免“已经从作品库移除，但回收区写失败”。采用明确容量、满时阻止新删除、不自动过期的策略；恢复遇到同 ID 在用时保留为新副本，不能覆盖现有作品。永久删除使用产品内二次确认，只有确实永久删除才改变这一承诺。

删除还要核对用户看到的作品快照，旧标签页的旧卡片不能删除另一页刚更新的作品。库存“清空登记”表示回到未知，不是归零，更不是返还已用豆；作品删除、恢复或复制都不自动增加或减少库存。

## 可验收建议

以下是 1.3 建议，不是本次研究已经执行的产品测试：

1. 未登记、明确 0、正数分别显示；空白回到未知；负数、小数、非有限值和超限保留输入并拒绝保存。
2. 50 颗、10% 损耗得到 55；相同身份别名先合计再取整，库存只减一次；份数 1 与上限均正确。
3. 总量 50、完成 20、库存 10 的整图/剩余示例分别得到缺 45/23；全完成的剩余需求为 0；透明格不计数；进度撤销重做只改需求。
4. 未知与确定缺货分开筛选和汇总；CSV 保留未知、范围、份数、损耗、身份/豆径说明，内容与当前预览一致。
5. 同号异色、同色异号、不同品牌、不同豆径隔离；MARD 与 Studio 仅在验证规则满足时共享；伪造前缀和项目标签不能合并库存。
6. 重复 CSV/PNG/PDF/备份导出、预览和拼制打卡均不写库存；需求范围切换不改已保存数量。
7. 两页改不同物料都保留；改同一物料触发冲突；过时导入预览拒绝写；无锁能力和配额不足明确报错，原始数据不变。
8. 库存备份末项损坏、未知版本、重复键和超限整批拒绝；保留/替换策略明确；重复导入不相加；作品 v1 和作品库 v1 仍可读。
9. 删除后刷新能从回收站恢复；恢复碰到同 ID 不覆盖；满额不丢最旧记录；过期卡片不能删新版本；永久删除需二次确认。
10. 损坏作品库和损坏草稿不因自动保存被覆盖；提供保留原文的恢复路径；手机、键盘和深浅色均能完成盘点、导入预览及删除恢复。

## 固定源码索引

- **A1 未知库存：** [本地数量保存](https://github.com/Aswellle/Pindou-Studio/blob/1151e5398d8ec42b20cf461fe185a67d1f1ee8f7/src/services/beads/localBeadStore.js#L311-L342)；[库存状态与缺口](https://github.com/Aswellle/Pindou-Studio/blob/1151e5398d8ec42b20cf461fe185a67d1f1ee8f7/src/services/beads/inventoryMatch.js#L173-L205)。
- **A2 身份和尺寸：** [库存键](https://github.com/Aswellle/Pindou-Studio/blob/1151e5398d8ec42b20cf461fe185a67d1f1ee8f7/src/services/beads/personalPalette.js#L203-L210)；[尺寸不兼容判断](https://github.com/Aswellle/Pindou-Studio/blob/1151e5398d8ec42b20cf461fe185a67d1f1ee8f7/src/services/beads/inventoryMatch.js#L121-L154)。
- **A3 导出记账：** [整图扣减计划](https://github.com/Aswellle/Pindou-Studio/blob/1151e5398d8ec42b20cf461fe185a67d1f1ee8f7/src/services/beads/inventoryDeduction.js#L32-L77)；[逐条写回和关闭开关的零写入](https://github.com/Aswellle/Pindou-Studio/blob/1151e5398d8ec42b20cf461fe185a67d1f1ee8f7/src/services/beads/inventoryDeduction.js#L99-L135)；[导出完成回调](https://github.com/Aswellle/Pindou-Studio/blob/1151e5398d8ec42b20cf461fe185a67d1f1ee8f7/src/App.jsx#L1181-L1209)。
- **A4 本地写入与删除：** [加载与提交](https://github.com/Aswellle/Pindou-Studio/blob/1151e5398d8ec42b20cf461fe185a67d1f1ee8f7/src/services/beads/localBeadStore.js#L126-L145)；[删除色卡及关联库存](https://github.com/Aswellle/Pindou-Studio/blob/1151e5398d8ec42b20cf461fe185a67d1f1ee8f7/src/services/beads/localBeadStore.js#L222-L235)；[删除颜色与库存项](https://github.com/Aswellle/Pindou-Studio/blob/1151e5398d8ec42b20cf461fe185a67d1f1ee8f7/src/services/beads/localBeadStore.js#L300-L350)。
- **A5 备份合并：** [容器字段](https://github.com/Aswellle/Pindou-Studio/blob/1151e5398d8ec42b20cf461fe185a67d1f1ee8f7/src/services/beads/backup.js#L37-L79)；[同键保留与跳过计数](https://github.com/Aswellle/Pindou-Studio/blob/1151e5398d8ec42b20cf461fe185a67d1f1ee8f7/src/services/beads/backup.js#L184-L221)；[单次合并提交](https://github.com/Aswellle/Pindou-Studio/blob/1151e5398d8ec42b20cf461fe185a67d1f1ee8f7/src/services/beads/localBeadStore.js#L353-L380)。
- **A6 作品删除：** [直接删除及旧存储降级路径](https://github.com/Aswellle/Pindou-Studio/blob/1151e5398d8ec42b20cf461fe185a67d1f1ee8f7/src/services/project/worksStore.js#L215-L227)。
- **X1 库存模型：** [色卡和色号的数量映射](https://github.com/xigua03/pindou-studio/blob/5b59b467aee90c7182ef2b40f5b9b3336c1d8b1a/src/types.ts#L37-L38)；[缺失按零、零即删除](https://github.com/xigua03/pindou-studio/blob/5b59b467aee90c7182ef2b40f5b9b3336c1d8b1a/src/composables/useStore.ts#L315-L327)。
- **X2 购物清单：** [整图缺口计算与排序](https://github.com/xigua03/pindou-studio/blob/5b59b467aee90c7182ef2b40f5b9b3336c1d8b1a/src/utils/export.ts#L703-L733)；[界面数据调用](https://github.com/xigua03/pindou-studio/blob/5b59b467aee90c7182ef2b40f5b9b3336c1d8b1a/src/views/PatternDetailView.vue#L70-L75)；[打印与 CSV 调用](https://github.com/xigua03/pindou-studio/blob/5b59b467aee90c7182ef2b40f5b9b3336c1d8b1a/src/views/PatternDetailView.vue#L218-L229)。
- **X3 持久化与合并：** [初始化与深度监听](https://github.com/xigua03/pindou-studio/blob/5b59b467aee90c7182ef2b40f5b9b3336c1d8b1a/src/composables/useStore.ts#L95-L125)；[云库存取最大值](https://github.com/xigua03/pindou-studio/blob/5b59b467aee90c7182ef2b40f5b9b3336c1d8b1a/src/composables/useAuth.ts#L177-L203)。
- **X4 作品版本与删除：** [最多八个版本、缺失作品可由版本重建、删除作品](https://github.com/xigua03/pindou-studio/blob/5b59b467aee90c7182ef2b40f5b9b3336c1d8b1a/src/composables/useStore.ts#L255-L312)。
- **X5 恢复入口：** [依赖当前 working 的版本恢复](https://github.com/xigua03/pindou-studio/blob/5b59b467aee90c7182ef2b40f5b9b3336c1d8b1a/src/views/EditorView.vue#L538-L559)。
- **Q1 库存接口：** [设值和删除均记操作](https://github.com/qiuyue97/pindou-helper/blob/28fda688cc2fdac0cb8e330f313c3b92d37b14a3/backend/app/routers/inventory.py#L47-L75)；[整批先验证再写入](https://github.com/qiuyue97/pindou-helper/blob/28fda688cc2fdac0cb8e330f313c3b92d37b14a3/backend/app/routers/inventory.py#L78-L138)；[只读核对与阈值预警](https://github.com/qiuyue97/pindou-helper/blob/28fda688cc2fdac0cb8e330f313c3b92d37b14a3/backend/app/routers/inventory.py#L141-L180)。
- **Q2 重算规则：** [删除、允许负值的扣减、跳过撤销操作及差异](https://github.com/qiuyue97/pindou-helper/blob/28fda688cc2fdac0cb8e330f313c3b92d37b14a3/backend/app/replay.py#L25-L55)。
- **Q3 操作保存与撤销：** [序号、记录及重算](https://github.com/qiuyue97/pindou-helper/blob/28fda688cc2fdac0cb8e330f313c3b92d37b14a3/backend/app/service.py#L19-L66)；[撤销和恢复端点](https://github.com/qiuyue97/pindou-helper/blob/28fda688cc2fdac0cb8e330f313c3b92d37b14a3/backend/app/routers/operations.py#L144-L162)；[测试断言，未执行](https://github.com/qiuyue97/pindou-helper/blob/28fda688cc2fdac0cb8e330f313c3b92d37b14a3/backend/tests/test_operations.py#L17-L26)。
- **Q4 数据身份：** [库存唯一键与操作流水模型](https://github.com/qiuyue97/pindou-helper/blob/28fda688cc2fdac0cb8e330f313c3b92d37b14a3/backend/app/models.py#L36-L59)。
- **Q5 用户操作入口：** [核对与显式扣减分开](https://github.com/qiuyue97/pindou-helper/blob/28fda688cc2fdac0cb8e330f313c3b92d37b14a3/frontend/src/components/CheckDialog.tsx#L66-L89)；[撤销预览、确认与恢复](https://github.com/qiuyue97/pindou-helper/blob/28fda688cc2fdac0cb8e330f313c3b92d37b14a3/frontend/src/components/OperationsPanel.tsx#L38-L66)。
- **Q6 识别记录删除：** [删除数据库记录和原图文件](https://github.com/qiuyue97/pindou-helper/blob/28fda688cc2fdac0cb8e330f313c3b92d37b14a3/backend/app/routers/patterns.py#L241-L257)。

新增对象的许可文件为 [MIT](https://github.com/qiuyue97/pindou-helper/blob/28fda688cc2fdac0cb8e330f313c3b92d37b14a3/LICENSE)。本轮仍只借鉴可见行为与边界，不导入其实现或色卡；竞品许可不能替代 Pixel Beads 既有 MARD 数据的 CC BY 4.0 署名要求。没有因为某项目有备份说明就认定原图文件也一定包含在数据库备份里，本轮不对它的完整灾难恢复作出承诺。
