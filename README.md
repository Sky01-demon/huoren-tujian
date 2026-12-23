# 活人图鉴 · HUOREN TUJIAN

> 你的 MBTI 是出厂设置，活人图鉴是你后来的样子。

一个「评价不写死」的人格图鉴：标签、金句、叙事、五维雷达、户口本全部由真实数据实时算出来，不是提前写好的模板。同一套分析引擎支持三种证据源——本地真实记录、24 道情境题（含答题耗时与回看次数）、粘贴文本。

另附 **PayTI 26 型 → 活人 16 型** 的非官方可视化对照，以及灵光 App 的原版入口介绍。

## 在线预览

https://sky01-demon.github.io/huoren-tujian/

## 本地运行

直接用浏览器打开 `index.html` 即可，仓库自带的 `evidence.js` 是三份**虚构演示样本**，不含任何真实个人记录。

重新生成发布目录（`dist/` 与 GitHub Pages 用的 `docs/`）：

```bash
node build-deploy.js --with-payti-art
```

想接入自己的真实记录，可以准备一份符合 `analyzer.js` 输入格式的 `evidence.js`（`window.HR_EVIDENCE = { slices: [...] }`）。

## 目录结构

```
index.html          单文件 H5 主应用（hash 路由）
analyzer.js         证据分析引擎：22 项指标、参考区间换算、样本量加权、低置信收缩
evidence.js         三份虚构演示样本（演示数据）
build-deploy.js     生成 dist/ 与 docs/
dist/               发布成品
docs/               与 dist/ 一致（GitHub Pages 源目录）
assets/payti/       26 张 PayTI 角色插画 + 总览封面
```

## 版权与声明

- PayTI 的 26 个人格名称、标签、金句与插画来自 **灵光 App** 的「PayTI 你的人生上下文」，著作权归其权利人所有。想测自己的原版：打开灵光 App → 首页「十年攒了个自己」。
- 本仓库为**非官方二创对照**，与灵光、支付宝、MBTI® 官方均无隶属关系。仅供娱乐，非心理诊断。
- MBTI® 为其权利人的商标。
