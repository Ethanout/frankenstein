# 资源标签

本页所说的**资源标签**，指除函数标签（`tags/function/`）以外的各类数据包标签，如物品标签、方块标签、实体类型标签和谓词标签。资源标签用于将多个同类资源归为一组。

（函数标签用于实现封装接口与事件钩子，详见[函数 · 封装接口](functions.md#封装接口)；直接添加在实体上的字符串标记见[实体 tag](../../frontend/entity-tags.md)。）

## 总览

```text
data/demo/tags/item/my_class/tools.json           #demo:my_class/tools
data/demo/tags/block/my_class/breakable.json      #demo:my_class/breakable
data/demo/tags/entity_type/my_class/hostile.json  #demo:my_class/hostile
data/demo/tags/predicate/player/is_ready.json     #demo:player/is_ready
```

## 文件与使用

资源标签文件存放在 `data/<模块>/tags/<类型>/` 目录下，在命令或 JSON 中引用时在资源 ID 前加 `#`：

```text
#demo:my_class/tools  →  data/demo/tags/item/my_class/tools.json
```

标签的目录层级约定如下：
- **推荐按字段归类**：资源标签可以直接放在 `tags/<类型>/` 根目录下（如 `#demo:tools`），也可以放在字段目录下（如 `#demo:my_class/tools`），一般推荐后者。
- **最多三层路径**：资源标签的 ID 路径按斜杠 `/` 计算最多不超过三层（命名空间和 `tags/<类型>/` 目录本身不计入层数，例如 `#demo:player/check/is_ready` 为三层）。
- **作为方法的中间过程**：仅供某一个方法内部使用的资源标签，应放在该方法的同名子目录下作为中间过程。例如方块标签 `#demo:ray/step/intangible`（对应 `tags/block/ray/step/intangible.json`）属于方法 `demo:ray/step` 的中间过程，只允许 `demo:ray/step` 及其中间过程使用。

## 作为接口

资源标签可以作为公开接口提供给外部使用。例如，基础库公开方块标签 `#fn:can_pass_through` 表示允许射线穿过的方块，调用方即可直接用该标签判断方块，而无需自行维护方块列表：

```mcfunction
execute at @s if block ~ ~ ~ #fn:can_pass_through run say yes
```

公开资源标签时，应在接口文档中说明该标签包含哪些资源，以及是否允许其他数据包向其中追加内容。

## 公共标签

向原版标签（`#minecraft:...`）或其他公共库的标签中添加资源时，必须遵守标签提供者的约定；如果本包约定与提供者约定发生冲突，以提供者的约定为准。

本包对外公开哪些资源标签，应在包文档中列出。如果某些公开标签无法按默认命名规则被检查工具识别，可在 `frank.txt` 中[补充声明](../../frank/config/README.md#补充接口声明)。

---

严格条文：[C23、C24、N19、N24、N30](../../reference/rules.md)
