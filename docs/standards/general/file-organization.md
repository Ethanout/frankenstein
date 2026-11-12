# 文件组织

## 总览

```text
pack.mcmeta
frank.txt                                  包版本、检查配置和补充接口声明
data/demo/
├── function/
│   ├── __load__.mcfunction                 包的初始化入口
│   ├── __tick__.mcfunction                 包的 tick 入口
│   └── my_class/
│       ├── method.mcfunction               方法
│       ├── method/
│       │   └── process.mcfunction          中间过程
│       ├── __private.mcfunction            私有方法
│       └── __hurt__.mcfunction             由进度触发的自动方法
├── advancement/my_class/hurt.json
├── predicate/my_class/is_sneaking.json
└── tags/function/my_class/method.json      封装接口
```

## 资源位置

`data/<命名空间>/` 下的文件统称为数据包资源。资源属于某个字段时，在资源名称中先写字段名，再写具体名称，形式为 `模块:字段/名称`。例如：

```text
demo:my_class/method        function/my_class/method.mcfunction
demo:my_class/hurt          advancement/my_class/hurt.json
demo:my_class/is_sneaking   predicate/my_class/is_sneaking.json
demo:my_class/set_damage    item_modifier/my_class/set_damage.json
demo:my_class/sword         loot_table/my_class/sword.json
#demo:my_class/tools        tags/item/my_class/tools.json
demo:my_class/sword         recipe/my_class/sword.json
```

上面的文件路径都从 `data/demo/` 开始。各资源类型目录下先建立字段文件夹，再放入具体资源。例如，`my_class` 的函数放在 `function/my_class/`，进度放在 `advancement/my_class/`。函数文件夹称为类；字段也可以只有其他类型的资源。

没有类归属的函数放在 `function/` 根目录，如 `__load__.mcfunction`、`__tick__.mcfunction`。

资源类型、命名空间和路径共同确定文件位置。

## 其他资源

其他资源也按“类型目录、字段名、资源名”的顺序存放。例如，附魔 `demo:my_class/lightning` 对应的文件是：

```text
data/demo/enchantment/my_class/lightning.json
```

资源类型目录的名称按项目支持的 Minecraft 版本选择。例如，1.21 之前的函数目录名为 `functions/`，函数标签目录名为 `tags/functions/`。

覆盖原版资源或扩展公共标签时，在包文档中写明覆盖范围和用途。

## 生成文件

构建工具生成的函数由工具命名。函数正文排版、性能方案和实例 ID 分配方式由各子项目决定。

手写函数的内部组织见[函数](../backend/hard/functions.md)。

---

严格条文：[N19](../reference/rules.md)
