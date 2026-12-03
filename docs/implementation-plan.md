# Pixel Beads Implementation Plan

**Goal:** 完成纯前端中文拼豆工作台并交付可运行、可维护的仓库。
**Architecture:** React 负责交互状态，Canvas 渲染网格，纯函数完成转换/编辑，浏览器存储与文件下载持久化。
**Tech Stack:** TypeScript、React、Vite、Canvas、Vitest、Playwright。
**Spec:** [design.md](design.md)

## Global Constraints

纯前端；无需账号；不询问用户；色卡来源透明；图片不上传；支持手机；中文优先。

## 任务与边界

- [x] 1. 核心算法：`src/core/pattern.ts`、`color.ts`、`convert.ts` 与测试。接口遵循 `src/types.ts`，覆盖透明像素、限色、洪泛填充、旋转矩阵、尺寸验证。
- [x] 2. 导出与本地数据：`src/lib/storage.ts`、`export.ts`、`src/data/templates.ts` 与测试。项目JSON往返、坏数据拒绝、CSV转义、SVG转义、PNG与打印预览。
- [x] 3. 交互界面：`src/App.tsx`、`src/components/`、`src/hooks/`、`src/styles.css`。可用画布、转换参数、色卡、历史、作品集、逐色拼制、模板与指南。
- [x] 4. 品质与交付：真实浏览器操作和响应式验证、故障修复、离线与静态部署、真实截图、图文README、来源文档、审查和最终构建。

## 检查与执行记录

| 边界         | 生产/消费接口                                                | 检查         |
| ------------ | ------------------------------------------------------------ | ------------ |
| 核心→UI      | Pattern 与 Project：行优先 cells；透明为 null，颜色为色号 id | 一致         |
| UI→存储/导出 | Project 含 palette、completed、beadSize、ISO时间             | 一致         |
| 模板→UI      | Template.pattern 为 Pattern，载入时生成新的 Project          | 一致         |
| 核心测试     | 真实矩阵/像素输入与输出断言                                  | 覆盖非UI逻辑 |
| 浏览器测试   | 用户操作后检查图纸/本地恢复/下载                             | 覆盖完整流程 |

每个子模块先编写并运行行为测试，确认缺失功能导致失败，再实现。构建通过后完成浏览器流程与独立代码审查，发现问题修复并回归。进度保存在本文件和 Git 历史中。

最终验收：80 项单元测试、35 项浏览器流程和 4 项离线测试通过；详见 [验证记录](verification.md)。
