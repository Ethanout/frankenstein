# Bossbar

bossbar 的值、显示状态和玩家集合属于前台运行数据，虽然它的 ID 使用资源位置格式。

## 通用规范

ID 使用本包命名空间，例如 `demo:player/energy`。显示给玩家的文字与 ID 分开，文本遵守[玩家文本约定](core.md#面向玩家的文本)。

## 项目规范

建议使用 `<module>:<class>/<名称>`，例如 `demo:player/energy`。bossbar 可以与维护它的函数属于同一字段，例如 `demo:player/energy` 与函数 `demo:player/update_energy` 都属于 `player` 字段。各名称仍须满足目标游戏版本的格式限制。

bossbar 按用途保存，不在 tick 结束时失效，也不使用后台假玩家分数的双下划线标记。

## 与其他类型的关系

将实体分数或后台计算结果写进 bossbar 时，需要明确数值范围、单位和缩放。接口如修改玩家可见的值或显示集合，按 C6 说明；卸载入口清理本包拥有的 bossbar。
