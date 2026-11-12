# 实体、方块和物品 NBT

本页只说明非 storage 的 NBT，归为前台。命令存储另见 [storage](storage.md)。

## 通用规范

自建键应能看出所属包；不重命名 `Items`、`SelectedItem` 等游戏原有键，不占用其他包的自定义键。各位置的可写性由 Minecraft 决定。

由资源文件定义的物品组件或 NBT 模板仍是[数据包资源](resources.md)；实际实体或物品身上保存的值属于本页。

## 项目规范

**S13 · 应该** 自定义数据按层级嵌套，使用 `{demo:{item:{id:"sword"}}}`，不使用 `{"demo.item":{id:"sword"}}` 这样的平铺键。〔检测 2〕

例如，下列位置都可以保存 `demo.player.level`，只需选择实际需要的一种：

```text
entity @s data.demo.player.level
entity @s SelectedItem.components."minecraft:custom_data".demo.player.level
block ~ ~ ~ Items[0].components."minecraft:custom_data".demo.player.level
```

第一行以 marker 为执行者；后两行采用 Minecraft Java 1.21.5 的物品组件路径。玩家实体 NBT 不能直接用 `data modify` 修改。

NBT 中的点号表示层级。名称本身含点号时，用引号包住整个名称，例如模块 `my.demo` 对应 `"my.demo".player.level`。已有的 `Items`、`SelectedItem`、`components` 等路径保持原样。

### 有效期

前台 NBT 按对象和数据用途保留，不在 tick 结束时一律失效，也不要求用双下划线包围长期数据的键名。

同一字段换位置保存时，遵守[字段的数据约定](fields.md#跨位置的数据约定)；节点类型冲突的处理见 [NBT 路径冲突](storage.md#nbt-路径冲突)。
