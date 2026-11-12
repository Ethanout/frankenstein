# 头文档

全部调用和声明的语法见[指令与调用参考](../syntax.md#头文档)，包括数据位置、条件、返回值、宏参数和 Python 检查。

## 总览

```mcfunction
#> demo:my_class/add_exp
#   给执行者增加经验。
# @input
#   storage(demo:io my_class.exp)
# @output
#   score(@s demo.my_class.exp)
# @usage
#   data modify storage demo:io my_class.exp set value 10
#   execute as @p run function demo:my_class/add_exp
```

## 头文档

函数开头以 `#> ` 起始的连续注释被称为头文档。

`#> ` 后面可以写函数名。后续文档行都以 `#` 开头；需要在文档中空一行时，就在这一行只写 `#`。出现没有 `#` 的空行，或开始写命令时，头文档结束。例如：

```mcfunction
#> demo:my_class/method
#   说明函数的用途。
#
# @input
#   storage(demo:io my_class.field)
```

建议 `#` 后首级缩进 3 个空格，每深一级增加 4 个空格。

作为接口供人调用的函数要写头文档，中间过程和内部函数按需添加。

## 文档标签

`@input` 等名称被称为文档标签，用来划分内容。如：

```text
@input         读取的数据及要求，取调用前的值
@output        产生或修改的结果，取调用后的值
@usage         可直接运行的调用命令
@limitation    合法输入范围等限制，取调用前的值
@side_effect   输出以外的状态变化，取调用后的值
@deprecated    替代接口和预计删除版本
```

这些标签都可以按需选用，排列顺序也可以调整。还可以添加 `@perf` 这样的自定义标签。写了标签，就要在下面写对应内容；没有内容时，整个标签一起省略。

## 写多少

通常写一句用途说明，或者用 `@usage` 给出调用方式，就足够了。参数较多，或读者不容易看出数据放在哪里时，再用 `@input` 和 `@output` 说明输入和输出。例如：

```mcfunction
#> demo:my_class/add_exp
#   给 @s 增加经验，输入为 demo:io my_class.exp。
```

头文档正文也可以留空。公开接口的执行条件、数据结构、输出和重要副作用写在包文档、函数说明或示例中，见[协作](../../general/collaboration.md#接口要说明什么)。

输入默认只供函数读取。如果函数还会修改输入，就在文档中说明改动，例如“处理 items 列表并删除已处理的条目”。同类私有方法可以按内部约定读取类内变量。

## 调用示例

`@usage` 填写可以直接运行的 mcfunction 命令，准备好输入并设置执行者。如：

```mcfunction
#> demo:my_class/add_exp
# @usage
#   data modify storage demo:io my_class.exp set value 10
#   execute as @p run function demo:my_class/add_exp
```

本例假设游戏中有玩家，且方法所需记分板已经创建。

## 用 frank 写数据位置

在 `@input`、`@output` 或 `@limitation` 中需要写伪代码时，优先使用 frank。例如，只想说明输入放在哪里，可以直接写：

```frank
storage(demo:io my_class.exp)
```

后面需要引用这个值时，可以起名；需要说明类型时，在名称前加类型。以下两种写法任选一种：

```text
exp = storage(demo:io my_class.exp)
minecraft_int exp = storage(demo:io my_class.exp)
```

给一个值起名后，这个名称始终表示定义时的值。在同一个片段中，先定义名称，再使用它，每个名称只定义一次。例如：

```mcfunction
#> demo:math/square
#   将非负整数 x 的平方写回原记分项。
# @input
#   minecraft_int x = score(math.x demo)
# @output
#   score(math.x demo) == x * x
# @limitation
#   0 <= x <= 46340
```

`x` 表示调用前的值，`@output` 中的数据位置表示调用后的值。自然语言说明可以和表达式写在同一标签中。完整写法见 [frank](quickstart.md)。

## 返回值、宏与回调

需要说明函数返回值时，把它写在 `@output` 中；宏参数则写在 `@input` 中。接口要求特定执行上下文，或会改变回调的执行上下文时，用 `context(...)` 描述。

详细格式和例子见[返回值、宏与回调](../../misc/function-contracts.md)。

## 给工具实现者

提取头文档时，去掉每行开头的 `#` 和各行共有的缩进。自动识别与明确检查的解析规则见 [frank 形式化检查](checking.md#自动识别与明确检查)。

自定义标签的取值时机由使用方约定。

## 继续查阅

frank 表达式：[快速入门](quickstart.md)、[书写规则](lexical.md)、[表达式](expressions.md)、[类型](types.md)。

形式化检查：[检查规则](checking.md)、[待补充的运算规则](questions.md)。

---

严格条文：[D1–D16](../../reference/rules.md#d--头文档)
