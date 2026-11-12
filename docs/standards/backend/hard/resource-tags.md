# 资源标签

本规范中的资源标签，指除函数标签以外的其他标签，如物品标签、方块标签和谓词标签。标签文件用于把多个资源归为一组。

## 总览

```text
data/demo/tags/item/my_class/tools.json           #demo:my_class/tools
data/demo/tags/block/my_class/breakable.json      #demo:my_class/breakable
data/demo/tags/entity_type/my_class/hostile.json  #demo:my_class/hostile
data/demo/tags/predicate/player/is_ready.json     #demo:player/is_ready
```

## 文件与使用

标签文件放在 `tags/类型/` 下，使用标签时在 ID 前加 `#`。例如：

```text
#demo:my_class/tools → tags/item/my_class/tools.json
```

资源标签可以直接放在根目录，也可以放在 `my_class/` 这样的字段目录中，一般建议后者。例如：

```text
tags/item/tools.json           #demo:tools
tags/item/my_class/tools.json  #demo:my_class/tools
```

标签路径最多三层，按 `/` 分层。命名空间和 `tags/类型/` 不计入层数，例如 `#demo:player/check/is_ready` 是三层。

只供某个方法使用的资源标签，可以作为该方法的中间过程。例如，`#demo:ray/step/intangible` 只供 `demo:ray/step` 及其中间过程使用，组织方式见[函数 · 中间过程](functions.md#中间过程)。

实体上的字符串标记见[实体 tag](../../frontend/entity-tags.md)。

函数标签见[封装接口与事件](functions.md#封装接口)。

## 作为接口

有些标签主要用作接口。例如，约定 `#fn:can_pass_through` 表示实体可以穿过的方块，就可以这样判断：

```mcfunction
# 使用者通过标签判断方块，不需要逐一列出方块 ID
execute at @s if block ~ ~ ~ #fn:can_pass_through run say yes
```

标签包含哪些资源、允许其他包添加哪些内容，由接口说明约定。

## 公共标签

向原版或公共库的标签添加资源时，遵守提供者的约定。约定冲突时，优先使用提供者的约定。

哪些标签供外部使用，写在包文档中。检查器无法按命名约定识别的接口标签，可在 `frank.txt` 中[补充声明](../../frank/config/README.md#补充接口声明)。

---

严格条文：[N19、N24、N30](../../reference/rules.md)
