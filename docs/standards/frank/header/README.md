# 头文档

头文档是函数开头以 `#> ` 起始的连续注释。它用来说明函数的用途和调用方式。

## 头文档

`#> ` 后可以写函数名，后续各行以 `#` 开头。文档内空行写成单独的 `#`；真正的空行或命令行结束头文档。

作为接口供人调用的函数要写头文档，中间过程和内部函数按需添加。函数名和正文均可省略。建议 `#` 后首级缩进 3 个空格，每深一级增加 4 个空格。

## 写多少

通常写一句用途说明，或用 `@usage` 给出调用方式即可。参数较多、数据位置不直观时，再补充 `@input`、`@output`：

```mcfunction
#> demo:player/add_exp
#   给 @s 增加经验，输入为 demo:io player.exp。
```

公开接口的执行条件、输入输出和重要副作用可以写在包文档、函数说明或示例中，内容要求见[接口要说明什么](../../general/collaboration.md#接口要说明什么)。

## 文档标签

| 标签 | 内容 | 数据位置的取值时机 |
| --- | --- | --- |
| `@input` | 读取的数据及要求 | 调用前 |
| `@output` | 产生或修改的结果 | 调用后 |
| `@usage` | 可直接运行的调用命令 | — |
| `@limitation` | 合法输入范围等限制 | 调用前 |
| `@side_effect` | 输出以外的状态变化 | 调用后 |
| `@deprecated` | 替代接口和预计删除版本 | — |

标签按需选用，顺序可以调整，也可以添加自定义标签。写了标签，就必须在下面写对应内容；没有内容时，整个标签一起省略。自定义标签的取值时机由使用方约定。

输入默认只读。函数会修改输入时，在文档中说明，例如“处理 items 列表并删除已处理的条目”。同类私有方法可以按内部约定读取类内变量。

## 调用示例

`@usage` 使用 mcfunction 命令，准备输入、设置执行者并调用函数：

```mcfunction
#> demo:player/add_exp
#   给执行者增加经验。
# @input
#   storage(demo:io player.exp)
# @output
#   score(@s demo.player.exp)
# @usage
#   data modify storage demo:io player.exp set value 10
#   execute as @p run function demo:player/add_exp
```

本例假定游戏中有玩家，所需记分板已经创建。

## 用 frank 写数据位置

`@input`、`@output`、`@limitation` 中需要写伪代码时，优先使用 frank。只需说明位置时，直接写 `storage(demo:io player.exp)`；需要引用这个值时，再起名。

例如，用调用前的 `x` 表达调用后的平方结果：

```mcfunction
#> demo:math/square
#   将非负整数 x 的平方写回原分数。
# @input
#   minecraft_int x = score(math.x demo)
# @output
#   score(math.x demo) == x * x
# @limitation
#   0 <= x <= 46340
```

名称保留定义时的值，先定义后使用，且只定义一次。自然语言可以和表达式写在同一标签中。入门例子见[快速入门](quickstart.md)，组合规则见[常用写法](expressions.md)。

## 返回值、宏与回调

返回值写在 `@output`，宏参数写在 `@input`。调用或回调对执行者、位置等有要求时，用 `context(...)` 描述。使用方式见[返回值、宏与回调](../../misc/function-contracts.md)，完整语法见[指令与调用参考](../syntax.md#头文档)。

## 给工具实现者

提取头文档时，去掉每行开头的 `#` 和共有缩进。自动识别与明确检查见[形式化检查](checking.md#自动识别与明确检查)。

## 继续查阅

| 内容 | 页面 |
| --- | --- |
| 从数据位置逐步写到条件 | [快速入门](quickstart.md) |
| 数据位置、名称和运算 | [常用写法](expressions.md) |
| 注释、续行、名称和字面量 | [注释与换行](lexical.md) |
| 内置类型和自定义检查 | [类型补充](types.md) |
| 检查结果与诊断 | [形式化检查](checking.md) |
| 数值转换与混合运算 | [待补充的运算规则](questions.md) |

---

严格条文：[D1–D20](../../reference/rules.md#d--头文档)
