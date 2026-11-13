# 命令存储（storage）

## 总览

```text
storage demo:io    my_class    接口输入、输出和回调数据
storage demo:temp  my_class    方法内部的临时数据
storage demo:data  my_class    跨 tick 保存的动态数据
storage demo:ins   my_class    按调用层级保存数据的调用栈
storage demo:stat  my_class    只读模板、默认参数和静态常量
```

## 角色

在本规范中，`storage` ID 冒号后面的名称称为**角色**（Role），用于区分不同用途和生命周期的数据；NBT 路径的第一层统一写完整的类名（含继承层级），其后再写具体的数据项名称：

```text
storage demo:data my_class.sub.level
        模块 角色 完整类名     数据项
```

规范内置了 `io`、`temp`、`data`、`ins`、`stat` 五种角色，可直接使用。如果项目需要自定义其他角色名，可在 `frank.txt` 中通过 `special <角色名>` 声明。为避免混淆，类的名称不应与内置或自定义的 storage 角色重名。

## io

`demo:io` 用于存放方法的输入参数、输出返回值以及供回调读取的数据，内部路径以完整类名开头：

```mcfunction
data modify storage demo:io my_class.input set value 1
function demo:my_class/method
data get storage demo:io my_class.result
```

如果某个接口使用同一个键接收输入并返回输出，允许输出值直接覆盖原来的输入值。应在函数的头文档中写明哪些键是输入、哪些键是输出，以及输出是否会覆盖输入。供回调函数读取的 NBT 数据也存放在 `io` 中，其有效期见[返回值、宏与回调 · 回调中的变量](../hard/contracts.md#回调中的变量)。

调用宏函数时，同样可以将 `demo:io` 下对应类的复合标签（compound）直接作为宏参数源传入：

```mcfunction
function demo:my_class/method with storage demo:io my_class
```

## temp

`demo:temp` 用于存放方法内部计算所需的临时 NBT 数据，路径以完整类名开头。

`temp` 的有效范围与 `#a` 临时分数完全一致：在当前方法、本方法的中间过程以及同类私有方法内部保持有效；一旦调用了其他方法，`temp` 中的旧数据即视为失效，调用返回后不可继续读取：

```text
#> demo:my_class/method
data modify storage demo:temp my_class.inv set from entity @s Inventory
function demo:my_class/method/process    调用中间过程，temp 仍然有效
function demo:my_class/__private         调用同类私有方法，temp 仍然有效
function demo:my_class/other_method      调用其他方法，temp 失效
```

`temp` 数据不可跨 tick 使用。如果同类的私有方法需要修改调用方仍需保留的 `temp` 路径，应先保存原值并在私有方法返回前恢复。

## data

`demo:data` 用于存放需要跨 tick 保存、且在运行过程中会动态变化的持久化数据，路径以完整类名开头：

```mcfunction
data modify storage demo:data my_class.state set value "charging"
```

`data` 中的数据具体保留多久、何时重置或清理，由该数据项的实际用途决定。

## ins

`demo:ins` 用于实现按调用层级保存数据的**调用栈**。每个类在 `demo:ins` 下的路径对应一个复合标签列表（compound list）。

当某个方法需要在调用其他方法（或递归调用自身）前后保留自己的临时状态时，按以下步骤操作：
1. 调用前，在 `demo:ins <类>` 列表末尾追加一个空复合标签 `{}`，并把需要保留的数据写入列表最后一项 `[-1]` 中。
2. 执行方法调用。
3. 调用返回后，从 `[-1]` 中读回原先保存的数据，并删除 `[-1]` 这一项：

```mcfunction
data modify storage demo:ins my_class append value {}
execute store result storage demo:ins my_class[-1].a int 1 run scoreboard players get #a demo
function demo:my_class/other_method
execute store result score #a demo run data get storage demo:ins my_class[-1].a
data remove storage demo:ins my_class[-1]
```

发生多层嵌套或递归调用时，每一层都在入栈时追加自己的末尾项，并在返回时移除自己的末尾项，从而互不覆盖。需要注意，函数中如果存在提前 `return` 退出的分支，也必须在退出前移除本次调用压入的栈项。

单次调用的栈项内部可以使用 `temp`、`data` 或自定义键名来组织本次调用的数据；但整个类的调用栈本身和静态数据仍应分别放在 `demo:ins` 和 `demo:stat` 中，不要把它们嵌套进单次调用的栈项里。

## stat

`demo:stat` 用于存放默认参数模板、静态配置和查找表等只读数据。封装接口补齐默认输入时，也从 `demo:stat` 读取默认模板。

运行期间不应直接修改 `stat` 中的静态数据。如果需要基于模板做修改，应先将其复制到 `data` 或 `temp` 中，再修改副本：

```mcfunction
data modify storage demo:stat my_class.default set value {level:1}
data modify storage demo:data my_class set from storage demo:stat my_class.default
data modify storage demo:data my_class.level set value 10
```

## 路径冲突

同一个 NBT 节点不能同时既是列表（list）又是复合标签（compound）。例如，如果既要保存“全部实体的 UUID 列表”，又要保存子字段“全部玩家的 UUID 列表”，直接按下面这样写会产生类型冲突：

```text
storage demo:data entity           要求 entity 是一个列表
storage demo:data entity.player    要求 entity 是一个包含 player 键的复合标签
```

遇到这种冲突时，应为父级数据增加一层子键（如 `default`、`value` 或其他含义明确的名称），使 `entity` 节点统一作为复合标签：

```text
storage demo:data entity.default   全部实体的 UUID 列表
storage demo:data entity.player    全部玩家的 UUID 列表
```

所选用的子键名称应在数据布局文档中注明。只有在确实发生父子路径冲突时才需要增加这一层子键，没有冲突的普通路径直接按短路径书写即可。

## 其他

- **跨包访问**：公开接口应说明允许外部读写的 `storage` 路径、数据格式和有效期。
- **跨位置命名**：当同一项数据改存到记分板或前台实体 NBT 时，名称转换规则见[字段 · 同一数据换位置保存](../../general/fields.md#同一数据换位置保存)。

---

严格条文：[S1、S4、S7–S9、S11、S12、S16–S21](../../reference/rules.md)
