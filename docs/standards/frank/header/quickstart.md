# 快速入门 frank

## 总览

```mcfunction
#> demo:my_class/hurt
#   从执行者的生命值中扣除伤害。
# @input
#   storage(demo:io my_class.damage)
# @output
#   score(@s demo.my_class.health)
```

frank 是一种用于头文档的伪代码写法，用来简洁地说明数据放在哪里、是什么类型，以及需要满足什么条件。它首先是给人看的；需要检查时，再交给工具处理。

## 从一句说明开始

在函数开头写 `#> `，后面写函数名，再写说明。如：

```mcfunction
#> demo:my_class/hurt
#   从执行者的生命值中扣除伤害。
```

函数名和正文都可以省略。作为接口供人调用的函数仍要保留头文档，完整格式见[头文档](README.md)。

每行以 `#` 开头，文档内空行写成单独的 `#`。真正的空行或命令行表示头文档结束。

## 列出数据位置

参数较多，或需要说明数据放在哪里时，可以添加 `@input` 和 `@output`。用 frank 写数据位置时，把各项写在括号里，用空格分开。例如：

```frank
storage(demo:io my_class.damage)
score(@s demo.my_class.health)
```

第一行是 storage 中的伤害，第二行是执行者的生命值。放进头文档后：

```mcfunction
#> demo:my_class/hurt
#   从生命值中扣除伤害，并写回原分数。
# @input
#   storage(demo:io my_class.damage)
#   要扣除的伤害
#   score(@s demo.my_class.health)
#   扣除前的生命值，函数会修改该分数
# @output
#   score(@s demo.my_class.health)
#   扣除后的生命值
```

`@input` 中的数据位置表示调用前的值，`@output` 中的数据位置表示返回后的值。可以在表达式旁直接写自然语言说明。工具自动识别时，会检查完整解析成功的表达式，其余行保留为说明。

## 写调用示例

`@usage` 填写可运行的 mcfunction 命令。如：

```mcfunction
#> demo:my_class/hurt
# @usage
#   data modify storage demo:io my_class.damage set value 3
#   scoreboard players set @p demo.my_class.health 20
#   execute as @p run function demo:my_class/hurt
```

本例假设 `demo.my_class.health` 已创建，且游戏中有玩家。命令依次准备伤害、设置生命值并调用函数。

说明或调用示例已能表达用法时，文档写到这里即可。

## 给值起名

后面需要引用某个值时，用 `名称 = 数据位置` 起名。如：

```frank
damage = storage(demo:io my_class.damage)
```

`damage` 始终表示起名时的那个值。后面需要使用它时，先写这条定义；同一个片段中，每个名称只能定义一次。

需要说明类型时，在名称前加类型：

```frank
minecraft_int damage = storage(demo:io my_class.damage)
```

这两段是同一数据的两种写法，任选一种。`minecraft_int` 表示游戏的 32 位有符号整数，其他类型见[类型补充](types.md)。

## 写条件和关系

用 `>=` 和 `<=` 可以说明数值范围，用 `==` 可以说明两个值相等。例如，伤害需要是非负数，而且不超过当前生命值时，可以写成：

```mcfunction
#> demo:my_class/hurt
#   从生命值中扣除伤害，并写回原分数。
# @input
#   minecraft_int damage = storage(demo:io my_class.damage)
#   minecraft_int health = score(@s demo.my_class.health)
# @output
#   score(@s demo.my_class.health) == health - damage
# @limitation
#   0 <= damage <= health
```

`damage` 和 `health` 保留调用前的值，`@output` 中的数据位置则读取调用后的值。因此，输出中的表达式表示“调用后的生命值，等于调用前的生命值减去伤害”。

## 完整头文档

各部分按用途选用。如：

```mcfunction
#> demo:my_class/method
#   说明函数的用途。
#
# @input
#   storage(demo:io my_class.input)
# @output
#   storage(demo:io my_class.result)
# @usage
#   data modify storage demo:io my_class.input set value 1
#   function demo:my_class/method
# @limitation
#   输入必须是已准备好的数据。
# @side_effect
#   会移除 demo.pending tag。
# @whatever
#   自定义说明。
```

`input`、`output`、`usage`、`limitation`、`side_effect` 是保留标签。可以调整标签的顺序，也可以添加自定义标签。写了标签，就要写对应内容；没有内容时，整个标签一起省略。

建议 `#` 后首级缩进 3 个空格，每深一级增加 4 个空格。表达式后的注释使用 `#`，续行见[注释与换行](lexical.md)。

## 查阅具体写法

- [指令与调用参考](../syntax.md)：完整调用列表、语法和参数。
- [常用写法](expressions.md)：数据位置、名称、类型和条件。
- [注释与换行](lexical.md)：注释、续行、名称和字面量。
- [类型补充](types.md)：内置类型及自定义检查。
- [形式化检查](checking.md)：检查上下文、结果和诊断。
- [待补充的运算规则](questions.md)：数值读写转换和混合运算。

frank 当前为草案。工具支持范围见[当前工具](../config/README.md#当前工具)。
