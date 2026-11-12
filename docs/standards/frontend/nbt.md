# 实体、方块和物品的 NBT

## 总览

```text
entity @s data.demo.my_class.level                                         marker 数据
entity @s SelectedItem.components."minecraft:custom_data".demo.my_class.id  手持物品
block ~ ~ ~ Items[0].components."minecraft:custom_data".demo.my_class.id    容器物品
```

物品组件路径采用 Minecraft Java 1.21.5。

## 自定义数据

在实体、方块和物品上保存自定义数据时，把本包的数据放在以命名空间命名的键下，再按类名和数据项逐层存放。例如，在 marker 上保存等级：

```mcfunction
data modify entity @s data.demo.my_class.level set value 10
```

对应结构为 `{data:{demo:{my_class:{level:10}}}}`。模块、类和数据项分别占一层，本包数据集中在 `demo` 键下。

`Items`、`SelectedItem`、`components` 等游戏原有的键保留原名。需要读写其他包的键时，遵循对方的接口约定。

## 点号

NBT 路径中的点号表示层级。名称本身含点号时，用引号包住该名称。如模块 `my.demo`：

```text
"my.demo".my_class.level
```

## 存储位置

根据数据的用途选择存放位置。保存在实体、方块或物品上的值属于前台数据。需要使用命令存储时，见 [storage](../backend/soft/storage.md)；需要在资源文件中定义模板时，见[数据包资源](../backend/hard/README.md)。

可写入的 NBT 位置由游戏决定，不能用 `data modify` 直接修改玩家实体的 NBT。需要读取玩家数据时，可以使用玩家 NBT；需要保存玩家的自定义数据时，可以按用途选择实体分数或物品组件。

## 有效期

前台 NBT 随对象保存，何时重置或删除由用途决定。长期保存的数据仍按层级命名，例如路径 `demo.my_class.level`，不需要另加跨 tick 标记。

## 路径冲突

一个 NBT 节点不能同时保存两种类型的数据。例如，`demo.entity` 已经是列表时，就不能再在它下面放 `player` 子键。需要同时保存全部实体列表和玩家列表时，见 [storage · 路径冲突](../backend/soft/storage.md#路径冲突)中的布局。

---

严格条文：[S13](../reference/rules.md)
