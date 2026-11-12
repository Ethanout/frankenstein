# 文件组织

```text
pack.mcmeta
frank.txt                                  包版本与检查配置
data/demo/
├── function/
│   ├── __load__.mcfunction                 初始化入口
│   ├── __tick__.mcfunction                 tick 入口
│   └── player/
│       ├── add_exp.mcfunction              方法
│       └── add_exp/
│           └── check.mcfunction            中间过程
├── advancement/player/level_up.json
├── predicate/player/is_sneaking.json
└── tags/function/player/add_exp.json       封装接口
```

## 资源位置

`data/<命名空间>/` 下的文件统称数据包资源。属于某个字段的资源放在对应字段目录下，ID 写成 `模块:字段/名称`。以下路径都从 `data/demo/` 开始：

| 资源 ID | 文件路径 |
| --- | --- |
| `demo:player/add_exp` | `function/player/add_exp.mcfunction` |
| `demo:player/level_up` | `advancement/player/level_up.json` |
| `demo:player/is_sneaking` | `predicate/player/is_sneaking.json` |
| `demo:item/set_damage` | `item_modifier/item/set_damage.json` |
| `demo:item/sword` | `loot_table/item/sword.json` |
| `demo:item/sword` | `recipe/item/sword.json` |
| `#demo:item/tools` | `tags/item/item/tools.json` |
| `demo:player/lightning` | `enchantment/player/lightning.json` |

其他资源使用相同的组织方式。函数的字段目录称为类；没有类归属的函数放在 `function/` 根目录，如 `__load__`、`__tick__`。字段含义见[字段](fields.md)，函数内部的目录层级见[函数](../backend/hard/functions.md)。

## 其他资源

类型目录使用目标 Minecraft 版本的名称。例如，1.21 之前使用 `functions/` 和 `tags/functions/`。

覆盖原版资源或扩展公共标签时，在包文档中说明范围和用途。

## 生成文件

构建工具生成的函数由工具命名。函数正文排版、性能方案和实例 ID 分配方式由各子项目决定。

---

严格条文：[N19、C23](../reference/rules.md)
