# 命令存储（storage）

## 总览

```text
storage demo:io    my_class    接口输入、输出和回调数据
storage demo:temp  my_class    方法内部的临时数据
storage demo:data  my_class    跨 tick 的动态数据
storage demo:ins   my_class    按调用保存数据的栈
storage demo:stat  my_class    模板和常量
```

## 角色

storage ID 冒号后的部分被称为角色，用来说明这一份 storage 保存什么用途的数据。ID 后面的 NBT 路径从完整类名开始。例如，下面的 `data` 表示长期动态数据，`my_class.sub` 是完整类名，`level` 是数据项：

```text
storage demo:data my_class.sub.level
        模块 角色 完整类名     数据项
```

内置角色可以直接使用。需要其他角色时，在 `frank.txt` 中声明 `special <角色>`。类名应与角色名区分，避免给类取 `io`、`temp` 等与角色相同的名称。

## io

方法的输入和输出都放在 `demo:io` 中，以类名作为路径的开头。如果接口使用同一个键接收输入和返回输出，输出可以覆盖原来的输入。例如，下面先写入输入，调用方法，再读取结果：

```mcfunction
data modify storage demo:io my_class.input set value 1
function demo:my_class/method
data get storage demo:io my_class.result
```

在头文档中说明哪些键是输入、哪些键是输出，以及输出会覆盖哪些输入。供回调读取的数据也放在 `io` 中，并说明有效期，例子见[回调变量](../../misc/callback-variables.md)。

调用宏函数时，用对应字段下的 compound（复合标签）提供参数。例如，下面从 `demo:io` 的 `my_class` 路径读取宏参数：

```mcfunction
function demo:my_class/method with storage demo:io my_class
```

## temp

方法内部使用的临时数据放在 `demo:temp` 中，以类名作为路径的开头。和 `#a` 一样，调用中间过程或同类私有方法后，这些值仍然有效；调用其他方法后，不可继续读取旧值。例如：

```text
#> demo:my_class/method
data modify storage demo:temp my_class.inv set from entity @s Inventory
function demo:my_class/method/process    中间过程，temp 有效
function demo:my_class/__private         同类私有方法，temp 有效
function demo:my_class/other_method      其他方法，temp 失效
```

这些临时值不可跨 tick 使用。同类私有方法要改写调用者仍需保留的 `temp` 数据时，先保存原值，并在返回前恢复。

## data

需要跨 tick 保存、运行时还会变化的数据，放在 `demo:data` 中对应类的路径下。例如，保存当前的充能状态：

```mcfunction
data modify storage demo:data my_class.state set value "charging"
```

路径写明字段和数据项。数据保存多久、何时重置或删除，由具体用途决定。

## ins

`demo:ins` 中每个类的路径保存一个 compound 列表，用来按调用顺序暂存数据。需要在调用后恢复某个值时，先在列表末尾追加一个 compound，再把要保存的值写入其中。调用返回后，取回保存的值，并移除这一项。例如：

```mcfunction
data modify storage demo:ins my_class append value {}
execute store result storage demo:ins my_class[-1].a int 1 run scoreboard players get #a demo
function demo:my_class/other_method
execute store result score #a demo run data get storage demo:ins my_class[-1].a
data remove storage demo:ins my_class[-1]
```

列表最后一项用 `[-1]` 访问。发生递归调用时，每层调用都先追加一项，返回时取回并移除自己的那一项。开发者需要在函数中编写保存、恢复和删除这些数据的命令，也要处理函数中途退出时的清理。

每一项内可以用 `temp`、`data` 或自定义键保存本次调用的数据。调用栈和静态数据仍分别放在 `demo:ins`、`demo:stat` 中，不嵌入单次调用的列表项。

## stat

默认值、模板和查找表放在 `demo:stat` 中，作为静态数据使用。需要基于这些数据进行修改时，先复制到 `data` 或 `temp`，再修改副本。例如：

```mcfunction
data modify storage demo:stat my_class.default set value {level:1}
data modify storage demo:data my_class set from storage demo:stat my_class.default
data modify storage demo:data my_class.level set value 10
```

封装接口从 `stat` 读取默认输入。

## 路径冲突

一个 NBT 节点不能同时保存两种类型的数据。例如，既要保存全部实体的 UUID 列表，又要保存全部玩家的 UUID 列表时，下面的布局会冲突：

```text
storage demo:data entity           全部实体的 UUID 列表
storage demo:data entity.player    全部玩家的 UUID 列表
```

第一行要求 `entity` 是列表，第二行要求 `entity` 是 compound。改为两个子路径后，父节点统一为 compound：

```text
storage demo:data entity.default   全部实体的 UUID 列表
storage demo:data entity.player    全部玩家的 UUID 列表
```

保存父类型数据的路径可以取名为 `default`、`entity` 或其他含义明确的名称；保存字段自身值的路径可以取名为 `value`。选定的名称写进数据布局说明。只有实际发生冲突时，才需要增加这一层。

## 其他

- 公开接口说明可读写位置、格式和有效期，跨包访问按接口约定。
- 类内变量按字段约定访问。
- 同一数据改存分数或前台 NBT 时，沿用[字段的数据名称](../../general/fields.md#同一数据换位置保存)。

---

严格条文：[S1、S4、S7–S9、S11、S12、S16](../../reference/rules.md)
