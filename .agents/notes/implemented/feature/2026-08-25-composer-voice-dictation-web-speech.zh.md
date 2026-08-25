# Agent Note: Composer voice dictation over the Web Speech API

Status: implemented

[English](2026-08-25-composer-voice-dictation-web-speech.md) | 中文

## Problem

此前 composer 只接受键入输入。在 Web 界面上想口述提示词的用户必须先在外部工具里听写，再粘贴文本，失去了实时反馈、标点处理，以及原生控件应有的保留草稿的追加行为。

## Decision

composer 尾行在 ContextMeter 圆环与发送/停止控件之间新增一个常驻听写按钮。按钮位于 `ui-conversation` 的 `skeleton` 域（`DictateButton.tsx`），由包内的识别器 hook（`speech-dictation.ts`）驱动，该 hook 封装了 Web Speech API 带厂商前缀的构造函数对。

hook 拥有识别器的完整生命周期：continuous 模式加中间结果；引擎因静默结束会话后自动重启（用户的意愿跨越单次识别会话）；除 `no-speech` 和 `aborted` 之外的错误码进入终态；卸载时释放麦克风。已定稿的片段通过 ref 稳定的回调流向按钮；组件把每个片段经 `inputActions.setDraft`（输入机的唯一公开写入路径）追加到当前草稿，以单个空格连接并留下一个尾随空格，供下一段或继续键入使用。

没有该 API 的引擎（Firefox）完全不渲染按钮；能力检查是模块级函数而非构建期开关。引擎故障通过四个新的双语 `conversation` locale 键（`input.dictate`、`.listening`、`.interim`、`.error`）呈现在按钮 tooltip 中；权限拒绝在下一次启动尝试前保持粘性。聆听时胶囊字形填充，按钮周围有脉冲圆环动画，因此状态不依赖颜色也能读出。

只有会话输入机处于 live 状态时控件才渲染（InputBar 的 `live` 门控），因此 inert 的 hero/无工作区状态不会出现新内容。它放在已有的尾行 flex 行内而不是新建 slot：这是拥有该行的同一个包所拥有的产品 chrome，不是第三方扩展点，而 slot 会为一个只有一个消费者的控件增加组合面。

## Alternatives considered

**注册 `conversation.input.right` 的动态 Cordis 插件。** 动态原型最先验证了交互，但作为发布形态，它会让听写无法进入任何静态 bundle，依赖跨重建即失效的 CSS-module 哈希选择器（`uV2eYG_trailing`）把自己定位到 context 图标与发送之间，并且为一个纯客户端功能维护常驻的 host 侧 RPC 面。放进源码内一次性删除这三项成本。

**独立的 `ui-dictation` client 包。** 仓库惯例是一个 UI 功能一个包，但这个控件只是它所扩展的 composer 内的两个文件，共享 composer 的样式表和 locale 命名空间，自身没有 service、store 或 slot。为一个离开 InputBar 就无法存在的代码引入包级 manifest、tsconfig、invariant、bundle 行和 README 开销并不划算。

**录音并服务端转写。** 浏览器本地转写让音频完全不出本机——没有上传同意流程、没有 provider key、没有网络延迟。相比托管模型，它在嘈杂输入下的准确率较低，这对提示词起草场景可以接受。

## Consequences

凡浏览器自带 Web Speech API 的环境（Chrome、Edge、Safari）现在都能使用听写：零新依赖，harness 代码零网络调用——转写由浏览器自己的语音服务在其既有权限模型下完成。该功能直接继承 composer 自身的测试和样式约定，不再另立一套。

重启循环意味着麦克风被静音时，聆听中的识别器可能停在 start/end 循环里；此时引擎会上报 `audio-capture`，与其他失败一样进入 tooltip。hook 重启分支的覆盖率依赖 jsdom 友好的打桩：spec 直接驱动识别器事件处理器，不依赖引擎时序。
