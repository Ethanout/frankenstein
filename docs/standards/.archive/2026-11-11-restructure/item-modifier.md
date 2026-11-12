# 物品修饰器（item_modifier）

物品修饰器定义属于后台硬编码，应用到物品后的数据属于前台 NBT。

## 通用规范

使用本包命名空间。公开接口说明它修改哪些物品数据，避免在调用者不知情时覆盖其他包的自定义内容。

## 项目规范

按 N19 使用 `<module>:<class>/<操作名>`，例如 `demo:item/set_damage`。1.21+ 文件位置为 `data/demo/item_modifier/item/set_damage.json`。

资源名描述操作；应用后写入的自定义键遵守 [NBT 命名](nbt.md)。游戏原有组件键保持原名。资源文件格式和可用函数按目标版本填写。
