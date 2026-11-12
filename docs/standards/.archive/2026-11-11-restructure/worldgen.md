# 维度与世界生成资源

维度、维度类型以及 worldgen/ 下各注册表的文件定义属于后台硬编码。

## 通用规范

使用本包命名空间，写明目标版本和所依赖的注册表资源。维度等改动可能影响存档，接口说明和更新迁移应覆盖实际影响。

## 项目规范

按 N19 使用 `<module>:<class>/<名称>`。资源类型目录由 Minecraft 注册表决定，不是字段名的一部分：

| 类型 | 资源位置 | 文件位置示例 |
| --- | --- | --- |
| 维度 | `demo:world/arena` | `data/demo/dimension/world/arena.json` |
| 维度类型 | `demo:world/arena` | `data/demo/dimension_type/world/arena.json` |
| 生物群系 | `demo:world/ash_fields` | `data/demo/worldgen/biome/world/ash_fields.json` |

其他 worldgen 注册表按相同顺序命名，具体目录和 JSON 格式遵守目标游戏版本。
