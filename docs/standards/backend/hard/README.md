# 后台硬编码

`data/<命名空间>/` 下的资源文件统称数据包资源。目录顺序见[文件组织](../../general/file-organization.md)。

## 命名与调用范围

资源按 `模块:字段/名称` 命名。命名、调用和引用范围只看命名空间 ID，统一遵循[函数规则](functions.md)。资源类型目录不参与判定。

方法入口和中间过程可以分布在不同资源类型中。例如：

```text
function  demo:player/check           方法入口
predicate demo:player/check/is_ready  check 的中间过程
```

各资源类型目录下的文件夹都可以表示字段，函数文件夹称为类，见[字段](../../general/fields.md)。

## 穷举文件

带引用的文件进行穷举（生成一组结构基本相同、仅参数不同的文件）时，可以增加目录层级；公开、私有和中间过程的范围保持不变。

## 按类型查阅

- [函数](functions.md)
- [资源标签](resource-tags.md)

| 目录 | 内容 |
| --- | --- |
| [带回调的资源](callbacks/README.md) | [进度](callbacks/advancements.md)、[附魔](callbacks/enchantments.md) |
| [运行时资源](runtime/README.md) | [谓词](runtime/predicates.md)、[物品修饰器](runtime/item-modifiers.md)、[战利品表](runtime/loot-tables.md)、[数值提供器](runtime/number-providers.md)、[结构模板](runtime/structures.md)、[配方](runtime/recipes.md) |
| [静态资源](static/README.md) | 维度、世界生成、密度函数、实体变种等 |
