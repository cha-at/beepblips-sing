# beepblips-sing

beepblips-sing 是一个纯前端的单声部歌声合成工作台。在钢琴卷帘上为每个音符写好音高、时值与歌词，挑一个 `.bbvb` 音色，交给 [beepblips-ext](https://monoiar.github.io/beepblips/) 引擎（默认；可逐工程切回 classic `beepblips`）在 Web Worker 里渲染，导出 WAV；已有的 UTAU 工程（`.ust`）也可以导入后继续编辑。

![beepblips-sing 界面：示例工程的钢琴卷帘、音符检查器与状态栏](docs/screenshot.png)

## 特性

- **钢琴卷帘**：480 PPQ 时间轴；双击添加、拖动移动、拖边缘改时值；支持框选、多选、吸附、循环区间与跟随播放头；力度条与检查器同步编辑。
- **双引擎**：逐工程在 `beepblips-ext`（默认，日语 25 辅音音素 + 可唱音高）与 `beepblips`（原版引擎）之间切换；切换不删除任何数据，旧 `.bbsong` v1 自动升级。
- **音高曲线**：每个音符支持多点音高曲线（拖动/双击增删、检查器表格、滑入、试听）；一次拖动一步撤销；多选时只读查看选中音符的曲线（单选后可编辑）；classic 下保留但只读并提示。
- **逐音符歌词**：双击音符或按 Enter 内联编辑，支持中文/日文 IME；批量填词按空格或换行依次分配。官方支持假名（含拗音、促音、ー、ん、VCV 前缀）、中文拼音与日文罗马音。检查器显示 ext 的音素符号、部位、方式、清浊、腭化、促音、拨音同化与元音清化。
- **音色**：内置 10 个只读音色（`reso`、`warm`、`robot`、`squeak`、`ghost`、`giant`、`radio`、`8bit`、`cat`、`villain`）；可从任意音色复制并编辑全部 `Voice` 参数，导入/导出 `.bbvb`。
- **UST 导入**：自动探测 Shift-JIS / UTF-8（含 BOM）/ UTF-16，保留 tempo map、休止、`+` 延续音与音高曲线（Mode 1 / Mode 2 的滑音数据 → 每音符曲线，超过 32 点自动简化）；导入前显示完整报告，其余表情字段明确列为“未导入”。
- **播放与导出**：Plan 构建与 `render()` 在 Web Worker 中执行（ext 为 Plan v2，classic 为 v1）；Web Audio 播放、循环、试听；WAV 为单声道 16-bit PCM，固定 seed 下相同输入输出一致。
- **本地优先**：无后端、无账号、无遥测。工程与自定义音色存放在 IndexedDB，编辑后自动保存并保留一个“上一工程”备份槽；应用加载完成后不发起运行时网络请求。
- **键盘与无障碍**：核心编辑流程可只用键盘完成，提供音符列表作为 Canvas 的等价入口，模态框有焦点管理，并通过 axe 无障碍扫描。

## 快速开始

需要 Node.js ≥ 22 与 pnpm ≥ 11。

```bash
pnpm install
pnpm dev
```

打开 http://localhost:5173 。首次启动是空工程：可以点“载入示例”，或直接双击卷帘添加音符。

构建并预览静态产物：

```bash
pnpm build      # 产物在 dist/
pnpm preview    # http://localhost:4173
```

## 使用

界面分四块：

| 区域 | 作用                                                                                                                             |
| ---- | -------------------------------------------------------------------------------------------------------------------------------- |
| 顶栏 | 工程标题（可直接改）、保存状态、新建/打开/保存、导入 UST、导出 WAV，以及“更多”菜单（音符列表、最近导入报告、恢复上一工程、帮助） |
| 左栏 | 当前音色、试听/切换音色，以及默认折叠的工程设置（BPM 与速度标记、拍号、终点、采样率、归一化、主增益、歌词语言）                  |
| 中央 | 钢琴卷帘、标尺与播放头、运输条（播放/循环/跟随/吸附/缩放）、力度条                                                               |
| 右栏 | 音符检查器：起点、时值、MIDI/音名、歌词、力度，以及解析出的元音、onset、鼻音、moras 与问题原因                                   |

一个典型流程：

1. 双击卷帘空白处添加音符（默认 480 ticks、力度 1、歌词 `a`），拖动调整位置与音高。
2. 双击音符或按 Enter 填歌词；多选后可用“批量填词”一次分配。
3. 在左栏选音色，或打开音色库复制、编辑、导入 `.bbvb`。需要更“哔哔化”的听感时在工程设置把“合成引擎”切到 `beepblips`。
4. 选中一个音符，点运输条的“音高曲线”开关，在卷帘里拖动控制点、双击参考带加点；也可在检查器表格里精确编辑、设置滑入或试听此音符。多选时开关仍可用，此时只读显示选中音符的曲线（先框选查看、再单击单个音符即可编辑）。
5. 按空格播放，`L` 开关循环；需要留档时“保存”导出 `.bbsong`。
6. 满意后“导出 WAV”；存在缺失音色或问题音符时会先汇总确认。

### 快捷键

| 按键                             | 行为                                   |
| -------------------------------- | -------------------------------------- |
| `Space`                          | 播放 / 停止                            |
| `Enter`                          | 编辑选中音符的歌词                     |
| `Esc`                            | 取消编辑 / 关闭对话框 / 清除选择       |
| `Delete` / `Backspace`           | 删除选中音符                           |
| 方向键                           | 移动选中音符（上下改音高、左右改时间） |
| `Shift` + 左右                   | 修改时值                               |
| `Ctrl/Cmd` + `Z`                 | 撤销                                   |
| `Ctrl/Cmd` + `Shift` + `Z` / `Y` | 重做                                   |
| `Ctrl/Cmd` + `A`                 | 全选                                   |
| `Ctrl/Cmd` + `C` / `V` / `D`     | 复制 / 粘贴 / 复制副本                 |
| `N`                              | 在播放头新建音符                       |
| `Home`                           | 播放头回到开头                         |
| `L`                              | 循环开关                               |
| `+` / `-`                        | 水平缩放                               |
| `?`                              | 打开帮助                               |

鼠标与触控板：

| 操作                                                            | 行为                |
| --------------------------------------------------------------- | ------------------- |
| 双击空白 / 双击音符                                             | 新建音符 / 编辑歌词 |
| 拖动音符主体 / 左右边缘                                         | 移动 / 改变时值     |
| 在空白处拖动                                                    | 框选                |
| 滚轮 / `Shift` + 滚轮                                           | 纵向 / 横向滚动     |
| `Ctrl/Cmd` + 滚轮 / `Alt` + 滚轮                                | 水平 / 垂直缩放     |
| 中键拖拽                                                        | 平移卷帘            |
| `Alt` + 拖拽标尺                                                | 设置循环区间        |
| Tab 到滚动条后按方向键 / `PageUp` / `PageDown` / `Home` / `End` | 键盘滚动            |

### 歌词支持范围

- 官方支持：平假名/片假名、中文拼音（可带调号数字，也可不带）、日文罗马音。
- 汉字、英文单词等会回退到引擎默认读音，并标记为问题音符；汉字元音不可控。
- 一个工程使用一种歌词语言（`auto` / `ja` / `zh`），可在工程设置切换；UST 导入会自动检测并允许手动覆盖。
- `+` 沿用前一音符的元音（延续音），`-` 在导入时合并进前一音符，`R` 为休止，`i R` 按 VCV 休止处理。

## 文件格式

### `.bbsong`：工程

JSON，2 空格缩进；上限 10 MiB、10,000 个音符、15 分钟（超过 10 分钟给出警告）。工程只保存音色 barcode，不内嵌音色参数。

```json
{
  "format": "bbsong",
  "version": 2,
  "title": "示例：きらきら",
  "voicebank": "reso",
  "ppq": 480,
  "timeSignature": { "numerator": 4, "denominator": 4 },
  "tempoMap": [{ "tick": 0, "bpm": 120 }],
  "endTick": 7680,
  "notes": [
    {
      "id": "n-0",
      "start": 0,
      "length": 480,
      "midi": 60,
      "lyric": "き",
      "velocity": 1,
      "pitchCurve": [
        [0, 0],
        [0.5, 1],
        [1, 0]
      ],
      "glideIn": 0.06
    }
  ],
  "settings": {
    "engine": "beepblips-ext",
    "sampleRate": 44100,
    "normalize": true,
    "masterGain": 1,
    "lyricLanguage": "auto"
  },
  "app": { "name": "beepblips-sing", "version": "1.1.0" }
}
```

`midi` 是绝对音高（0–127），`velocity` 为 0–2（0 表示静音），`pitchCurve` 的 progress 相对本音符时值、半音相对 `midi`（±24、最多 32 点），`glideIn` 为 0–0.5 秒。打开时会做严格校验：非法 JSON、未知版本、原型污染键与超限文件都会被拒绝，当前工程不会被替换；v1 文件会迁移为 v2 并按默认 `beepblips-ext` 打开（有 info 提示）。

### `.bbvb`：音色

JSON，上限 256 KiB。`barcode` 是稳定、可读的身份标识：3–48 个小写字母/数字/连字符，至少包含一个字母，不能占用内置 barcode 或以 `builtin-` 开头。

```json
{
  "format": "bbvb",
  "version": 1,
  "barcode": "my-voice",
  "name": "My Voice",
  "engine": { "name": "beepblips-ext", "version": "0.1.0" },
  "voice": {
    "register": 74,
    "tempo": 7,
    "formantScale": 1.18,
    "tilt": 0.45,
    "breath": 0.05,
    "jitter": 0.1,
    "vibrato": { "rate": 5.6, "depth": 0.009, "onset": 0.09 },
    "source": "saw",
    "pulseWidth": 0.3,
    "articulation": { "consonant": 1, "attack": 0.006, "release": 0.026 },
    "drive": 2,
    "gain": 0.45,
    "reverb": 0
  }
}
```

工程只保存 `voicebank` barcode。音色缺失时界面会显示横幅，试听/播放用 `reso` 占位，导出前再次确认；导入匹配的 `.bbvb` 后自动恢复。未知 barcode 按缺失音色处理。`engine.name` 可以是 `beepblips-ext` 或 `beepblips`（只记录来源，不限制使用）。`register`、`tempo`、`contours` 在本工具的绝对音高/手写 Plan 模式下不影响听感，编辑器会明确标注。

### `.ust`：UTAU 工程（仅导入）

支持 `[#VERSION]`、`[#SETTING]`、数字音符段与 `[#TRACKEND]`；文件 ≤ 5 MiB，音符段 ≤ 10,000，时长上限 15 分钟（10 分钟警告）。解析 `Length`、`Lyric`、`NoteNum`、`Intensity`、局部 `Tempo`，以及 UTAU 的两种音高表示：Mode 2 的 `PBS`（毫秒位置 + 10 音分高度）、`PBW`（毫秒间隔）、`PBY`（10 音分）、`PBM`，Mode 1 的 `PitchBend`/`Pitches`/`Piches`（音分、5 tick 步进）与 `PBStart`（毫秒起点）。音高按音符时长换算成每音符 `pitchCurve`（progress 0–1、半音 ±24）；超过 32 点自动简化，越界钳制并聚合提示，Mode 2 跨度与音符时长相符时优先、异常时回退 Mode 1。`PBM` 的曲线形状按直线近似，`-` 合并段自身的音高不导入，静音音符（促音、孤立延续音、力度 0）不写曲线。VBR、Envelope、Flags、PreUtterance 等表情字段仍会忽略，并在报告里按字段汇总。不支持 UST 回导出，也不导入 `.ustx`、MIDI 或多轨。

## 数据与隐私

- 工程自动保存到 IndexedDB 数据库 `beepblips-sing`（`projects` / `voicebanks` / `meta`）。新建、打开或导入 UST 前，会把当前工程写入备份槽。
- 不使用 Cookie、账号、分析或遥测；加载完成后不发起外部请求，页面带 CSP，禁止连接外部域。
- 歌词只参与本地渲染，不写日志、不上传。数据只存在于当前浏览器，清理站点数据会一并删除；重要工程请导出 `.bbsong` 留档。

## 开发

技术栈：React 19 + TypeScript + Vite，钢琴卷帘为自研 Canvas 2D 渲染，测试用 Vitest（jsdom）与 Playwright。

### 常用命令

| 命令                                | 说明                                           |
| ----------------------------------- | ---------------------------------------------- |
| `pnpm dev`                          | Vite 开发服务器（:5173）                       |
| `pnpm build`                        | 校验内置音色后构建到 `dist/`                   |
| `pnpm preview`                      | 预览构建产物（:4173）                          |
| `pnpm typecheck`                    | `tsc --noEmit`（应用与 Node 配置）             |
| `pnpm lint`                         | ESLint                                         |
| `pnpm format` / `pnpm format:check` | Prettier                                       |
| `pnpm test`                         | Vitest：单元 + 组件测试                        |
| `pnpm test:coverage`                | 覆盖率（domain / audio / store / persistence） |
| `pnpm e2e`                          | Playwright：自动构建并用 preview 起服务        |
| `pnpm generate:builtins`            | 从引擎 `VOICES` 重新生成内置 `.bbvb`           |
| `pnpm check:builtins`               | 校验内置 `.bbvb` 未漂移                        |
| `pnpm check:bundle`                 | 初始 JS gzip ≤ 600 KiB（在 `dist/` 上运行）    |

### 目录结构

```text
src/
  app/           会话编排、文件读取、快捷键与卷帘动作
  audio/         Worker 渲染协议、渲染客户端、Web Audio 播放、WAV 切片、引擎错误文案
  components/    React 界面：编辑器外壳、钢琴卷帘、检查器、对话框
  domain/        纯逻辑：工程与校验、卷帘几何/交互/绘制、歌词解析、音高曲线、UST、音色、Plan
  engine/        引擎适配层：beepblips-ext（默认）/ beepblips（经典）与能力表
  persistence/   IndexedDB：自动保存、备份槽、自定义音色
  store/         外部 store、撤销栈、警告派生
  ui/            中文文案、深色主题、格式化
  voicebanks/    构建期生成的内置 .bbvb
tests/
  unit/          领域与音频测试
  components/    组件测试
  e2e/           Playwright 端到端与无障碍/性能检查
  fixtures/      测试夹具
scripts/         构建包装、内置音色生成、包体门禁、截图
```

### 测试说明

- `pnpm test` 在 Node + jsdom 环境中运行领域逻辑与组件测试，音频用例直接调用真实引擎（两个引擎都有契约与渲染用例）。
- `pnpm e2e` 覆盖真实浏览器中的播放/下载、键盘编辑、UST 导入、引擎切换/音高曲线、无障碍与性能；Playwright 会先构建再用 `vite preview` 在 4173 端口启动服务。
- 真实歌曲 UST 夹具不随仓库分发。把它们放进 `tests/fixtures/ust-real/` 后，对应的 golden 与 E2E 用例会自动启用；缺失时自动跳过。
- CI 依次执行内置音色检查、类型检查、Lint、格式检查、单元/组件测试、构建、包体预算与 E2E。

## 浏览器支持

支持最新两个桌面版 Chrome / Edge / Firefox / Safari。运行需要 `TextDecoder('shift_jis')`、Web Worker、Web Audio、IndexedDB 与 Canvas 2D；界面按 1280×720 及以上设计，窗口窄于 1024 px 时只提示改用桌面浏览器。v1 不承诺移动端编辑。

## 限制

- 单声部、单轨、一音符一音节；没有多轨、音高曲线之外的自动表情、自动断句或 PV 画面。
- 音高曲线为音符内单段折线（最多 32 点、±24 半音），不是逐采样编辑；classic 引擎下曲线/滑入保留但不生效，并有明确警告。
- 单独促音（`っ`）仍按静音处理，不跨音符吸收到后一辅音；`particles` 等 ext 逐词读音规则未暴露（一音符一音节下无稳定语义）。
- 界面仅有中文（简体）。
- 不做 UST 回导出，也不支持 `.ustx` / MIDI 导入。
- 工程列表 / 多工程管理不在范围内：一个当前工程 + 自动保存 + 文件存档。

## 许可

应用源码以 **AGPL-3.0-or-later** 发布，完整条款见 [LICENSE](LICENSE)。合成引擎与内置音色来自 [beepblips](https://monoiar.github.io/beepblips/)（`@monoiar/beepblips@1.0.0` 与 `@monoiar/beepblips-ext@0.1.0`），按 **MIT** 许可归属，详见 [NOTICE](NOTICE)。

(c) 2026 MIAR STAFF.
