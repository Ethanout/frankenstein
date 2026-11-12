# 封装接口检查配置

同一项目统一使用一套封装接口识别规则。接口的职责、命名和调用范围见[函数 · 封装接口](../../backend/hard/functions.md#封装接口)，本页说明检查器如何识别入口。

## 三种预设模式

封装公开方法 `demo:player/add_exp` 时，可以使用以下形式。文件路径从 `data/demo/` 开始：

| 方案 | 调用方式 | 文件 |
| --- | --- | --- |
| `tag` | `function #demo:player/add_exp` | `tags/function/player/add_exp.json` |
| `api` | `function demo:api/add_exp` | `function/api/add_exp.mcfunction` |
| `underscore` | `function demo:player/_add_exp` | `function/player/_add_exp.mcfunction` |

用 `api use` 选择方案，例如：

```text
api use tag
```

`import frankenstein` 已采用 `tag`。自己编写的接口规则用 `api use roles.txt` 引入，见[接口规则文件](README.md#接口规则文件)。

### 函数标签

`tag` 识别函数标签形式的封装入口。函数列表由所属包维护，其他包不得向其中添加函数。前后双下划线标记的标签按[事件标签](../../backend/hard/functions.md#事件标签)处理。

### api 目录

`api` 识别函数根目录 `function/api/` 下的入口。封装函数处理输入，再调用所需的公开方法。

### 单下划线

`underscore` 识别方法名前有单个下划线的入口。双下划线开头的私有方法和自动方法仍按各自规则处理。

## 自定义正则

用整段 `api use re(...)` 按文件夹识别入口。例如：

```text
api use re(^function/public/.*$)
```

| 文件 | 用于匹配的文件夹路径 | 是否匹配 |
| --- | --- | --- |
| `data/demo/function/public/reward.mcfunction` | `function/public/` | 是 |
| `data/other/function/public/player/reward.mcfunction` | `function/public/player/` | 是 |
| `data/demo/tags/function/public/reward.json` | `tags/function/public/` | 否 |

匹配路径从 `data/<命名空间>/` 下开始，以 `/` 结尾，不含命名空间和文件名。检查器只处理 `.mcfunction`、`.json`。完整语法见 [api use](../syntax.md#api-use)。

## 命名与组合

封装接口可以组合多个公开方法。单方法推荐同名、多方法按整体功能命名的规则，见[函数 · 封装接口](../../backend/hard/functions.md#封装接口)。

## 工具支持

当前实现范围见[规则覆盖表](../../../../projects/frankenstein-lint/docs/rule-support.md)。

---

严格条文：[C18、N17、N18](../../reference/rules.md)
