# GitHub 同类项目复核与有限迭代建议

核查日期：2026-12-03。本文以 Pixel Beads 基线 `d0e316d70fd30e340824ba7216d0303edb798432` 为对照；后续交付以代码与测试为准，不把建议记为已实现。

本轮读取了六个真实 GitHub 项目的 README 和指定源码。源码通过公开原始文件或源码归档读取，关键证据再次用固定提交地址核对。没有运行竞品完整应用、购买服务、验证全部端到端流程，也没有复制它们的代码、图纸、图标或色卡。GitHub 星数和“免费”“完整”等宣传不作为质量依据。

## 核查对象与证据层级

| 项目 / 固定提交                                                                                                         | README 声明                                                        | 本轮源码确认                                                                                     | 边界                                                                             |
| ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| [xingxingmofashu/pindou](https://github.com/xingxingmofashu/pindou/tree/a2707b5d18070a9596efba8603e3dc3e2acb2995)       | 浏览器图片转换、排除颜色、四边坐标 PNG、用豆统计；另有社区与桌面端 | Worker 在量化前过滤排除色；工图绘制四边坐标、主网格与用量图例                                    | 本次只借鉴浏览器创作能力，不引入其账户、数据库、社区或 Electron                  |
| [goney-gy/pindou](https://github.com/goney-gy/pindou/tree/0c38290ea96b8a9d5e185b9bf43018f4f5c46157)                     | 纯静态图片转换、图纸识别、坐标、统计、PNG/Excel、双指缩放          | `index.html` 用双触点距离比和中心点缩放，单指平移，并清理取消的触点                              | 未验证 OCR 准确率；复杂识别与模型下载不进入本轮                                  |
| [fffonion/pdd](https://github.com/fffonion/pdd/tree/e4d04bdd81c1612fc777e4ee789724e38e5e4ca9)                           | Rust/WASM 检测、编辑、跟拼、带元数据 PNG、选框                     | `editor-utils.ts` 的工具类型包含 `crop`，有 `CanvasCropRect`、`cropEditableCells`                | 本轮证据只支持矩形裁切，不据“选框”推断具备复制、剪切、粘贴等完整选区编辑         |
| [527520/beadhue](https://github.com/527520/beadhue/tree/d76cd9ef85cfdc1673033f8c259d586bf36b3827)                       | 按板/行跟拼、下一未完成、双指导航、PNG/PDF/项目文件；另有社区服务  | 跳过空格的下一目标、当前板局部行完成、手势状态与笔画回滚均有明确实现                             | 本轮不验证其云同步、采购、社区或所有规格；其 README 明确跟拼进度不随项目导出迁移 |
| [cheese0920/pindou-beads](https://github.com/cheese0920/pindou-beads/tree/b6afcccb096c331c2f9e34b48c64ada37c90ff48)     | 色数预算、颜色排除自动重算、坐标图例 PNG、采购清单                 | PNG 绘制坐标、每十格分线、图例；“排除”只改变预览颜色，见下文                                     | README 与所核查源码对排除行为有差异，不将该声明当作真实候选色过滤                |
| [MXBraisedFish/pindou-draw](https://github.com/MXBraisedFish/pindou-draw/tree/028e8e0a1c68749a5892fc6c0004e6a4d15c7d1f) | 简短 README 声明本地运行、免费、无水印                             | `selection.ts` 明确实现矩形/椭圆/直线/套索掩码、复制/剪切/粘贴、边界裁切与历史记录；另有选区测试 | 源码存在这些能力不等于所有交互经过本轮实测；本轮仅建议矩形选区                   |

## 五项高价值改进

### 1. 让“我有这些颜色”真正约束生成 — 优先级 P0

**当前差距：** 基线的图片转换接收所选整套色卡；色数上限控制“用了多少种”，不等于控制“只使用我手里有的色号”。仅提供整色替换，需要生成后反复修补。

**源码证据：** [PINDOU Worker 第 40–45 行](https://github.com/xingxingmofashu/pindou/blob/a2707b5d18070a9596efba8603e3dc3e2acb2995/apps/web/src/workers/transform.worker.ts#L40) 先过滤 `excludedCodes`，无剩余颜色时报错，最后向 `Transform` 传入过滤后的色卡。这才是生成约束。

**需避免的误判：** [cheese0920 的 App 第 59–117 行](https://github.com/cheese0920/pindou-beads/blob/b6afcccb096c331c2f9e34b48c64ada37c90ff48/src/App.tsx#L59) 中，生成流程依赖不含 `excluded`；排除后的格子仍保留原色号，只把显示 HEX 改为灰色；采购清单仍使用原始网格。该实现不能证明“缺货色会匹配到剩余颜色”。

**建议范围：** 色卡中搜索并勾选可用色，显示已启用数量；生成前过滤候选色，禁止空集合；切换品牌时隔离选择。已完成作品不因一次勾选立即被覆盖，重新生成或重映射需要明确入口。编辑、自定义色、保存恢复与导出也应保持色号真实。

**验收：** 排除一个最近色后生成结果改用允许色；抖动和量化都不得重新引入排除色；只剩一个颜色可正常处理；空集合给出可读说明；图纸、统计、PNG 与 JSON 不出现被禁止色。

### 2. 增加可直接照着拼的 PNG — 优先级 P0

**当前差距：** 基线 PNG 有图案、标题、格数、用豆总数与署名，但没有行列坐标和完整色号图例；这些信息在打印版中更完善。手机相册打开 PNG 后仍要数格或另找材料清单。

**源码证据：** [PINDOU export.ts 的四边坐标绘制](https://github.com/xingxingmofashu/pindou/blob/a2707b5d18070a9596efba8603e3dc3e2acb2995/packages/core/src/export.ts#L1039)、[主网格步长](https://github.com/xingxingmofashu/pindou/blob/a2707b5d18070a9596efba8603e3dc3e2acb2995/packages/core/src/export.ts#L907)、[用量区](https://github.com/xingxingmofashu/pindou/blob/a2707b5d18070a9596efba8603e3dc3e2acb2995/packages/core/src/export.ts#L1080) 均有实际绘制逻辑；尺寸计算也为图例预留空间。cheese0920 的 [exportImage.ts](https://github.com/cheese0920/pindou-beads/blob/b6afcccb096c331c2f9e34b48c64ada37c90ff48/src/algorithms/exportImage.ts) 则展示较小范围的顶部/左侧坐标与底部图例实现。

**建议范围：** 导出时明确区分成品预览与施工图；施工图固定色号、1 起始行列坐标、每五或十格辅助线、29 格板缝、每色数量与色块。透明格有可辨识空格，颜色深浅不影响色号可读性；保留已有色卡署名。

**验收：** 8×8、非方形、128×128、多色长图例均不裁切；透明格不计用量；右下角坐标准确；长中文标题和 MARD 署名换行；导出数据与当前项目一致。继续标明不是经过校准的 1:1 实物底板。

### 3. 跟拼提供“下一处”和当前板行 — 优先级 P1

**当前差距：** 基线有逐色聚焦、逐颗打卡、整色完成、自动保存；没有按底板导航、当前行完成和跳到下一处未完成。大图或中途续拼时需要自行找位置。

**源码证据：** [BeadHue stitchProgress.ts 第 99 行](https://github.com/527520/beadhue/blob/d76cd9ef85cfdc1673033f8c259d586bf36b3827/src/lib/progress/stitchProgress.ts#L99) 按板优先扫描未完成目标，跳过透明及外部空格；[第 128 行](https://github.com/527520/beadhue/blob/d76cd9ef85cfdc1673033f8c259d586bf36b3827/src/lib/progress/stitchProgress.ts#L128) 只完成当前板的局部行。[panel-stitch.tsx 第 132 行起](https://github.com/527520/beadhue/blob/d76cd9ef85cfdc1673033f8c259d586bf36b3827/src/components/editor-workspace/panel-stitch.tsx#L132) 将能力接到定位、上一行、下一行与完成按钮。

**建议范围：** 使用现有 29×29 板定义；显示每板总数与完成数；定位上一/下一颗未完成豆并滚动居中；可选当前板局部行，完成该行尚未完成的格子。与当前聚焦色一致，空板、空行、当前色已完成均有明确说明。沿用现有项目进度保存与 JSON 迁移。

**验收：** 非 29 整倍数边缘板；透明行；目标色在别的板；最后目标循环；全完成；整行操作只增加未完成格，不反转已完成格；返回的是全图索引；撤销与重做后统计正确。

### 4. 双指缩放不应留下笔迹或进度 — 优先级 P1

**当前差距：** 基线画布记录单笔操作；拼制在按下时立即打卡，没有多触点状态。若直接补充双指缩放而保留这条路径，第一根手指可能先修改画面或进度。

**源码证据：** [BeadHue editor-canvas.tsx 第 361–390 行](https://github.com/527520/beadhue/blob/d76cd9ef85cfdc1673033f8c259d586bf36b3827/src/components/editor-workspace/editor-canvas.tsx#L361) 在第二指加入时取消并回滚笔画；[第 429 行](https://github.com/527520/beadhue/blob/d76cd9ef85cfdc1673033f8c259d586bf36b3827/src/components/editor-workspace/editor-canvas.tsx#L429) 用中心与距离控制视图；松指和取消分开处理。其 [stitch.test.tsx](https://github.com/527520/beadhue/blob/d76cd9ef85cfdc1673033f8c259d586bf36b3827/src/components/editor-workspace/stitch.test.tsx#L210) 还针对第二指和取消后的零写入定义了测试。goney-gy 的 [index.html 第 2399–2432 行](https://github.com/goney-gy/pindou/blob/0c38290ea96b8a9d5e185b9bf43018f4f5c46157/index.html#L2399) 是单指平移/双指缩放的另一项实现证据。

**建议范围：** 两指始终导航；一指手形平移；编辑手势以完整手势为一次历史记录；跟拼轻点在抬指且位移未越阈值时才打卡；取消事件丢弃预览。先保证状态正确，再扩展平滑缩放。

**验收：** 第二指介入、双指松开顺序变化、系统取消、画布失去捕获均不能残留编辑或完成标记；缩放围绕手势中心；单指画笔和桌面鼠标仍可用。

### 5. 小范围矩形选区编辑 — 优先级 P2

**当前差距：** 基线矩形工具只绘边框；复制重复花纹、移动主体或删除大片区域仍需重画。

**源码证据：** [MXBraisedFish selection.ts](https://github.com/MXBraisedFish/pindou-draw/blob/028e8e0a1c68749a5892fc6c0004e6a4d15c7d1f/src/stores/selection.ts#L314) 以格子掩码保存剪贴内容，具备复制、剪切、删除和粘贴；粘贴裁切到画布并保留历史。对应 [selection.spec.ts](https://github.com/MXBraisedFish/pindou-draw/blob/028e8e0a1c68749a5892fc6c0004e6a4d15c7d1f/src/__tests__/selection.spec.ts) 检查选择及复制粘贴。这是源码证据，不依赖 README 对高级编辑的模糊宣传。

**建议范围：** 先做矩形选区、取消、复制、剪切、粘贴与删除；显示选择尺寸和粘贴预览。每次最终编辑进入现有撤销链；透明格语义与越界裁切明确。套索、多选区布尔操作、图层和自由旋转暂不纳入。

**验收：** 正反方向框选；1 格选区；透明格；四边越界；复制后换图；粘贴前取消；一次撤销恢复整个操作；编辑后仅移除实际变化格的跟拼进度。

## 本轮取舍和许可记录

首先补齐可用色与施工 PNG，再改善跟拼导航与手机手势；矩形选区在共同画布交互稳定后加入。无需为这些能力增加后端、账号、模型下载或竞品数据库。

核查到 [PINDOU LICENSE](https://github.com/xingxingmofashu/pindou/blob/a2707b5d18070a9596efba8603e3dc3e2acb2995/LICENSE) 为 Apache-2.0；[fffonion LICENSE](https://github.com/fffonion/pdd/blob/e4d04bdd81c1612fc777e4ee789724e38e5e4ca9/LICENSE) 为 GPL-3.0；[BeadHue LICENSE](https://github.com/527520/beadhue/blob/d76cd9ef85cfdc1673033f8c259d586bf36b3827/LICENSE) 为 AGPL-3.0。cheese0920 README 写 MIT，但本轮未在所核查提交的根目录 `LICENSE`、`LICENSE.md`、`LICENSE.txt` 取得文件；goney-gy 与 MXBraisedFish 这些路径也未取得。不能把 README 的“开源”“数据不受版权保护”等话语当成已经核实的数据再分发许可。本轮独立实现行为，继续使用 Pixel Beads 已固定版本、已署名的 MakeBead MARD 221 数据。

上述结论只覆盖链接中的源码和核查日。未执行竞品测试，因此不宣称竞品测试通过、不评价整站可靠性，也不声称本项目已覆盖这些竞品全部功能。
