# 封装接口检查配置

正文用函数标签说明[封装接口](../../backend/hard/functions.md#封装接口)。接口识别指令的完整语法见 [api use](../syntax.md#api-use)，本页说明各方案对应的文件布局。

封装接口识别只处理 `.mcfunction` 和 `.json` 文件。检查器先筛选这两类文件，再按选定模式识别入口。

## 三种预设模式

以公开方法 `demo:player/add_exp` 为例，封装接口可以采用以下形式。表中的文件路径从 `data/demo/` 开始：

| 方案 | 封装入口 | 对应文件 |
| --- | --- | --- |
| `tag` | `function #demo:player/add_exp` | `tags/function/player/add_exp.json` |
| `api` | `function demo:api/add_exp` | `function/api/add_exp.mcfunction` |
| `underscore` | `function demo:player/_add_exp` | `function/player/_add_exp.mcfunction` |

在 `frank.txt` 中引入对应方案。例如：

```text
api use tag
```

`import frankenstein` 已采用 `tag` 方案，无需重复引入。自己编写的接口规则可以放在 `.txt` 文件中，用 `api use roles.txt` 引入，写法见[接口规则文件](README.md#接口规则文件)。

### 函数标签

`tag` 模式识别函数标签形式的封装接口。标签中的函数列表由所属包维护，其他包通过 `function #命名空间:路径` 调用，不得向这个列表添加函数。

前后双下划线标记的事件标签仍按事件处理，见[函数 · 事件标签](../../backend/hard/functions.md#事件标签)。

### api 目录

`api` 模式识别函数根目录 `function/api/` 下的封装入口。例如，`function/api/add_exp.mcfunction` 对应 `demo:api/add_exp`。这里的 `api/` 位于函数根目录下，而不是某个类目录中。

封装函数在自己的正文中处理输入，再调用需要的公开方法。

### 单下划线

`underscore` 模式识别方法名前有单个下划线的封装入口。例如，`demo:player/_add_exp` 是 `demo:player/add_exp` 的一种封装入口写法。

单下划线表示封装接口，双下划线开头的私有方法和自动方法仍按各自规则处理。

## 命名与组合

只封装一个公开方法时，推荐沿用这个方法的名称，再按选定形式添加 `api/` 或单下划线标记；函数标签形式可以直接同名。也可以按封装后的整体功能另取名称。

一个封装接口需要调用多个公开方法时，以整体功能命名。例如，发放奖励需要增加经验和金币，入口可以取名为：

```text
function #demo:player/reward    函数标签
function demo:api/reward        api 目录中的函数
function demo:player/_reward    单下划线函数
```

这三个例子都可以先调用 `demo:player/add_exp`，再调用 `demo:player/add_coins`。接口说明写明这次调用需要的输入、产生的结果和副作用。

## 自定义正则

可以用 `api use re(...)` 按文件夹识别封装入口。例如，把 `function/public/` 及其子文件夹中的函数作为封装入口：

```text
api use re(^function/public/.*$)
```

下面列出各文件用于匹配的文件夹路径：

| 文件 | 用于匹配的文件夹路径 |
| --- | --- |
| `data/demo/function/public/reward.mcfunction` | `function/public/` |
| `data/other/function/public/player/reward.mcfunction` | `function/public/player/` |
| `data/demo/tags/function/public/reward.json` | `tags/function/public/` |

上面的正则匹配前两行。需要匹配函数标签目录时，可以使用 `^tags/function/public/.*$`。同一文件夹中的其他类型文件不参与识别，例如 `.md` 和 `.png` 文件。

正则语法、注释和匹配范围统一见 [re](../syntax.md#re)。

项目统一采用导入配置和 `api use` 声明的识别规则；事件标签仍按事件处理。其他命名方式的接口可在同一文件中[补充声明](README.md#补充接口声明)。包文档说明哪些入口对外公开。

## 工具支持

这里约定检查配置的写法。当前 Lint 的适配情况见[当前工具](README.md#当前工具)。

---

严格条文：[C18、N17、N18](../../reference/rules.md)
