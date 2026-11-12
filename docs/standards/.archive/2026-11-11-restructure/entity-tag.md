# 实体 tag

实体 tag 属于前台。它与 [资源标签](resource-tag.md)、函数头文档的 @ 标签分别处理。

## 本页规则

**通用规范**：C16-C17（smithed 约定）

**项目规范**：N3（tag 命名）、S14（多实体对象）

详见下文各节。

## 通用规范

本包创建的 tag 带上所属命名空间，不随意读写其他包私有的 tag。

**C16 · 应该** 数据包创建的实体添加 `smithed.entity`；不希望其他包修改的实体再添加 `smithed.strict`。

**C17 · 不得** 修改其他包带 `smithed.strict` tag 的实体。

## 项目规范

**N3 · 必须** 本包定义的实体 tag 等于所属命名空间，或以 `<module>.` 开头。由资源位置构造 tag 时，将 `:`、`/` 换为点号。〔检测 1〕

```mcfunction
tag @s add demo
tag @s add demo.character
tag @s add demo.character.knight
```

这些 tag 按需分别添加。`smithed.entity`、`smithed.strict` 按通用规范的公共约定使用。

**S14 · 应该** 多实体对象中，乘客的 tag 使用根实体字段的继承名称，例如根实体 `demo.vehicle`、乘客 `demo.vehicle.seat`。这里把乘客视作更具体的类型，不把同一名称同时用作属性。

删除整组时调用根字段的 `__del__`；`demo:vehicle.seat/__del__` 只删除 `vehicle.seat` 对应的实体。实例使用分数 ID、UUID 或其他引用方式，由子项目决定。

### 有效期

实体 tag 按实体和用途保留，不因 tick 结束而失效。筛选、移除和销毁范围由命令明确指定。
