# 实体、方块和物品的 NBT

## 总览

```text
entity @s data.demo.my_class.level                                         marker 实体数据
entity @s SelectedItem.components."minecraft:custom_data".demo.my_class.id  手持物品自定义数据
block ~ ~ ~ Items[0].components."minecraft:custom_data".demo.my_class.id    容器内物品自定义数据
```

（注：上方示例中的物品组件路径采用 Minecraft Java 1.21.5 格式。）

## 自定义数据

在实体、方块或物品上写入自定义 NBT 数据时，应当在原版允许存放自定义数据的节点下，先建立以本包命名空间命名的键，再按类名和数据项逐层嵌套，不要把多个层级拼成一个带点号的平铺键名。

例如，在 `marker` 实体的 `data` 下记录等级：

```mcfunction
# 正确：按模块、类、数据项逐层嵌套
data modify entity @s data.demo.my_class.level set value 10

# 错误：不要将层级平铺写成一个带点号的字符串键名
data modify entity @s data."demo.my_class.level" set value 10
data modify entity @s data.demo."my_class.level" set value 10
```

正确写法对应的 NBT 结构是逐层嵌套的 `{data:{demo:{my_class:{level:10}}}}`，而不是平铺的 `{data:{"demo.my_class.level":10}}` 或 `{data:{demo:{"my_class.level":10}}}`。

`Items`、`SelectedItem`、`components` 等原版固有的 NBT 键保留原名。需要读写其他数据包定义的 NBT 键时，应遵循对方的接口说明。

## 含点号的名称

在 NBT 路径中，点号 `.` 默认表示进入下一层复合标签（compound）。只有当某个单独层级自身的名称内部包含点号（例如附属包的命名空间 `my.demo`）时，才需要用双引号将该层名称括起来：

```text
"my.demo".my_class.level
```

## 存储位置选择

实体、方块和物品上的 NBT 属于前台数据。由于原版不允许通过 `data modify` 直接修改玩家实体的 NBT，玩家 NBT 只能用于读取原版状态；如果需要为玩家保存自定义数据，应根据用途选用[实体分数](entity-scores.md)或物品的 `minecraft:custom_data` 组件。

如果数据仅用于函数传参、内部计算或全局状态，应优先使用后台的 [storage](../backend/soft/storage.md) 或[假玩家分数](../backend/soft/scoreboard.md)。

## 有效期

前台 NBT 数据随其所在的实体、方块或物品一起保存，何时重置或删除由具体玩法用途决定。长期保留的前台 NBT 仍按常规层级命名（如 `demo.my_class.level`），不需要添加跨 tick 的双下划线标记。

## 路径冲突

同一个 NBT 节点不能同时既是列表（list）又是复合标签（compound）。例如，如果 `demo.entity` 已经被用作列表，就不能再在它下面创建 `demo.entity.player` 子键。遇到这类父子路径冲突时，应将父级数据移入 `default` 或 `value` 等子键下，具体做法见 [storage · 路径冲突](../backend/soft/storage.md#路径冲突)。

---

严格条文：[C1、S13](../reference/rules.md)
