# 文件组织

```text
pack.mcmeta
frank.txt                                  包版本与检查配置
data/demo/
├── function/
│   ├── __load__.mcfunction                初始化入口
│   ├── __tick__.mcfunction                每 tick 入口
│   └── player/
│       ├── add_exp.mcfunction             方法
│       └── add_exp/
│           └── check.mcfunction           中间过程
├── advancement/player/level_up.json
├── predicate/player/is_sneaking.json
└── tags/function/player/add_exp.json      封装接口
```

## 资源位置

`data/<命名空间>/` 下的所有文件统称为**数据包资源**。属于某个字段的资源统一放在该类型目录的对应字段文件夹下，资源 ID 写成 `模块:字段/名称`。

以下示例的文件路径均从 `data/demo/` 开始计算：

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

其他资源类型也按相同方式组织。在 `function/` 目录下，代表字段的文件夹称为**类**；不属于任何类的全局入口函数（如 `__load__`、`__tick__`）直接放在 `function/` 根目录下。关于字段的详细概念见[字段](fields.md)，函数内部的目录层级规则见[函数](../backend/hard/functions.md)。

## 其他资源

资源类型目录的名称以项目所支持的 Minecraft 版本为准（例如 1.21 之前使用复数形式的 `functions/` 和 `tags/functions/`）。

如果数据包覆盖了原版资源，或者向原版及公共标签中添加了内容，应当在包文档中说明覆盖或扩展的范围与用途。

## 生成文件与项目细则

由构建工具自动生成的函数，其名称由构建工具自行决定。函数正文内部的命令排版、性能优化方案以及实体实例 ID 的分配方式，由各子项目根据自身需要决定。

---

严格条文：[N19、C23](../reference/rules.md)
