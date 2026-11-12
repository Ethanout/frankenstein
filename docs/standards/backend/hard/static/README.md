# 加载前的资源定义

本页集中说明进入游戏前加载的维度、世界生成、密度函数和实体变种等定义。附魔的回调组织见[附魔](../callbacks/enchantments.md)。

## 总览

```text
data/demo/dimension/world/arena.json                   维度
data/demo/dimension_type/world/arena.json              维度类型
data/demo/worldgen/biome/world/ash_fields.json         生物群系
data/demo/worldgen/density_function/world/terrain.json 密度函数
```

命名与引用范围见[统一规则](../README.md#命名与调用范围)。各类型的目录和 JSON 使用目标版本格式。

## 维度与世界生成

`dimension/`、`dimension_type/`、`worldgen/biome/` 分别是资源类型目录。如：

```text
demo:world/arena      → dimension/world/arena.json
demo:world/arena      → dimension_type/world/arena.json
demo:world/ash_fields → worldgen/biome/world/ash_fields.json
```

同一维度使用的资源可以集中放在各类型目录下的 `world/` 中。

在包文档中写明支持的游戏版本、依赖哪些注册表资源，以及会怎样影响存档。更新这些资源时，也要处理旧存档中相关数据的迁移。

## 实体变种

实体变种以对象及变种命名。类型目录和定义内容按目标版本选择。

---

严格条文：[N19](../../../reference/rules.md)
