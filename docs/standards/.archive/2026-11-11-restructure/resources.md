# 数据包资源

函数、进度、谓词、配方等由 `data/<命名空间>/` 下的文件定义，属于后台硬编码。本页汇总共用的路径规则，各类型约定见下表。

## 通用规范

资源位置表明命名空间归属。公开资源的用途和使用方式写在包的接口文档中；覆盖原版资源或扩展公共标签时，说明所依赖的资源及用途。

## 项目规范

**N19 · 应该** 数据包资源统一按 `<module>:<class>/<name>` 组织。函数、进度、谓词、物品修饰器、战利品表、类型标签、配方、维度和世界生成资源都使用这一归属顺序。〔检测 2〕

| 类型 | 资源位置示例 | 1.21+ 文件位置示例 |
| --- | --- | --- |
| 函数 | `demo:player/update` | `data/demo/function/player/update.mcfunction` |
| 进度 | `demo:player/hurt` | `data/demo/advancement/player/hurt.json` |
| 谓词 | `demo:player/is_sneaking` | `data/demo/predicate/player/is_sneaking.json` |
| 物品修饰器 | `demo:item/set_damage` | `data/demo/item_modifier/item/set_damage.json` |
| 战利品表 | `demo:item/sword` | `data/demo/loot_table/item/sword.json` |
| 物品标签 | `#demo:item/tools` | `data/demo/tags/item/item/tools.json` |
| 配方 | `demo:item/sword` | `data/demo/recipe/item/sword.json` |

字段名从类型目录之后开始。战利品表和配方可以同为 `demo:item/sword`，由资源类型区分。旧版本使用对应的目录名。

## 按类型查找

| 类型 | 详细约定 |
| --- | --- |
| 函数 | [function.md](function.md) |
| 进度 | [advancement.md](advancement.md) |
| 谓词 | [predicate.md](predicate.md) |
| 物品修饰器 | [item-modifier.md](item-modifier.md) |
| 战利品表 | [loot-table.md](loot-table.md) |
| 资源标签 | [resource-tag.md](resource-tag.md) |
| 配方 | [recipe.md](recipe.md) |
| 维度与世界生成 | [worldgen.md](worldgen.md) |

资源类型、命名空间和路径共同确定实际文件。名称转为点号后的冲突约束见[字段与共同命名](fields.md#不同写法不能丢失归属)。

## 其他数据包资源

未单列类型也遵守 N19。资源类型目录由目标版本决定，目录之后的路径保留字段和名称。例如附魔 `demo:player/lightning` 对应 `data/demo/enchantment/player/lightning.json`；它触发的函数按[自动入口对应规则](advancement.md#与触发函数对应)命名。

其他 `data/<命名空间>/` 注册表资源也遵守同一规则。
