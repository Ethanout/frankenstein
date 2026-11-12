# 实体 tag

## 总览

```mcfunction
tag @s add demo
tag @s add demo.my_class
tag @s add demo.my_class.sub
```

这三个 tag 分别标明实体属于哪个包、哪个类和哪个子类。需要哪个标记，就分别添加对应的 tag。

## 命名

实体 tag 使用命名空间本身，或以 `命名空间.` 开头。如 `demo`、`demo.my_class`。

从资源位置构造 tag 时，将 `:`、`/` 换成点号。如：

```text
demo:my_class/sub → demo.my_class.sub
```

命名转换遵守[字段的重名规则](../general/fields.md#不同写法不能撞名)。

## smithed 约定

数据包创建的实体添加 `smithed.entity`；希望由本包独占修改的实体，再添加 `smithed.strict`。如：

```mcfunction
summon minecraft:marker ~ ~ ~ {Tags:["smithed.entity","smithed.strict","demo.my_class"]}
```

不得修改其他包带有 `smithed.strict` 的实体。

## 多实体对象

一个对象由多个实体组成时，乘客实体的 tag 在根实体的字段名后加上继承名称。例如，载具由根实体和座位实体组成：

```text
demo.vehicle         根实体
demo.vehicle.seat    座位实体
```

删除整组对象时，调用根字段的删除方法 `demo:vehicle/__del__`。调用 `demo:vehicle.seat/__del__` 时，只删除座位部分。怎样引用某一组对象，由子项目决定，可以使用分数 ID、UUID 或其他方式。

## 有效期与操作范围

实体 tag 随实体保存，什么时候保留、什么时候移除，由用途决定。编写筛选、移除 tag 或销毁实体的命令时，要明确指定操作范围。

跨包读写按接口约定，见[协作](../general/collaboration.md)。文件中的标签见[资源标签](../backend/hard/resource-tags.md)。

---

严格条文：[C16、C17、N3、S14](../reference/rules.md)
