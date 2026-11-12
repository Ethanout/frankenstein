# 资源标签（tags）

资源标签文件属于后台硬编码；实体身上的 tag 属于前台，见 [entity-tag.md](entity-tag.md)。

## 通用规范

使用本包命名空间。扩展原版或库提供的公共标签时，遵守标签提供者的用途约定。函数标签是否允许外部登记，由接口说明确定。

## 项目规范

按 N19 使用 `#<module>:<class>/<名称>`。`#` 是使用标签时的前缀，不写进文件名。

| 标签类型 | 使用时的名称 | 1.21+ 文件位置 |
| --- | --- | --- |
| 物品 | `#demo:item/tools` | `data/demo/tags/item/item/tools.json` |
| 方块 | `#demo:block/breakable` | `data/demo/tags/block/block/breakable.json` |
| 实体类型 | `#demo:entity/hostile` | `data/demo/tags/entity_type/entity/hostile.json` |
| 函数 | `#demo:player/update` | `data/demo/tags/function/player/update.json` |

函数标签分为封装入口和事件／钩子：封装入口不允许其他包追加，事件标签使用 `__name__` 形式并允许按接口登记，具体规则见[函数](function.md#封装接口与事件) N17、N18。

`api.txt` 的 `tag` 条目仅用于函数标签，如 `tag demo:player/update`；`#` 只作注释。
