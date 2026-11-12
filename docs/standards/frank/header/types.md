# 类型补充与自定义检查

Python 调用与类型注册的完整语法见[指令与调用参考](../syntax.md#py--python)。本页说明类型和检查函数的用法。

## 总览

```text
int n = storage(demo:io my_class.count)             精确整数
real speed = storage(demo:data my_class.speed)      精确实数
minecraft_int hp = score(@s demo.my_class.health)   游戏整数
float32 x = py(np.float32(0.5))                     NumPy 类型
```

类型写在名称前，用来说明数据的含义。需要检查时，工具按该类型核对值和运算。

## 类型声明

省略类型时按 `any` 处理。以下写法任选一种：

```text
x = storage(a:b 12)
any x = storage(a:b 12)
```

省略类型只表示不预先限制值的类型，不会跳过检查。工具知道具体的值或运算时，仍会报告不适用的运算。

## 内置类型

数学类型、全部 NBT 类型以及 Python、NumPy 类型可用于声明。常用名称如下：

| 类型 | 含义 |
| --- | --- |
| `any` | 值的类型自由 |
| `int` | 精确数学整数 |
| `real` | 精确数学实数，包含整数 |
| `bool` | 布尔值 |
| `str`、`string` | 字符串，两种名称等价 |
| `float`、`complex` | Python 浮点数、复数 |
| `list`、`tuple`、`dict` 等 | Python 容器 |
| `float32`、`float64`、`int32`、`int64` 等 | NumPy 数值类型 |
| `ndarray` | NumPy 数组或矩阵，按需说明形状和元素类型 |
| `quaternion` | 四元数 |
| `minecraft_*` | NBT 类型，如 `minecraft_byte`、`minecraft_int`、`minecraft_list`、`minecraft_int_array` |

含义相同的类型共用名称。NumPy 类型名没有冲突时，可以省略 `np.`，例如 `float32` 和 `np.float32` 表示同一种类型。嵌入的 Python 代码中，仍按 Python 的写法使用这些名称。

`int`、`real` 使用精确数学值。Python、NumPy 类型使用各自的精度和运算规则；`minecraft_*` 使用对应游戏机制，见[数值运算](expressions.md#数值运算)。

`minecraft_` 后面写 NBT 类型名，使用小写字母，单词之间用下划线连接。检查时，工具会核对数据实际使用的标签类型。例如，`minecraft_int n = storage(a:b n)` 要求这个位置原本就是 `Int` 标签，不会把其他标签转换成 `Int`；需要转换时，由数据操作完成。记分板整数也可以用 `minecraft_int` 描述。

复数、四元数的 NBT 布局由项目说明。混合运算见[待补充项](questions.md#混合类型运算)。

## 自定义类型

内置类型不足以说明项目的数据格式时，可以注册自定义类型。先提供一个 Python 检查函数，用它判断值是否符合要求，再用 `add_type 类型名 检查函数` 注册。例如，把“正整数”注册为一种类型：

```frank
add_type positive_integer py(lambda x: x > 0 and x % 1 == 0)
positive_integer n = storage(a:b n)
```

本例把待检查的值交给函数，判断它是否为正整数。如果传入的值无法参与比较或取模，工具会报告检查函数错误，具体处理见下文的[检查函数约定](#python-检查函数)。

自定义类型名遵守[名称规则](lexical.md#名称)。在同一个环境中，类型名不能重名，也不能与内置类型及其别名重名。

### Python 表达式

`py`、`python` 等价，可以带括号，也可直接接表达式。以下写法与上例等价，任选一种：

```text
add_type positive_integer python(lambda x: x > 0 and x % 1 == 0)
add_type positive_integer py lambda x: x > 0 and x % 1 == 0
add_type positive_integer python lambda x: x > 0 and x % 1 == 0
```

带括号时解析括号内的 Python 表达式；省略括号时解析到当前逻辑行末。

### 多行检查函数

检查函数需要分多行定义时，用 `py_def(...)`。最后一个表达式给出要返回的检查函数。下面在末尾写 `f`，返回上面定义的函数：

```frank
add_type tensor py_def(
    def f(data):
        return isinstance(data, list) and all(
            isinstance(value, (int, float)) for value in data
        )
    f
)
tensor t = storage(a:b tensor)
```

本例将 `tensor` 定义为一维数值 list。其他维度、元素类型和结构由检查函数定义；`isinstance` 也接受下节所述的 nbtlib 数值标签和列表。

## Python 检查函数

检查函数接收一个待检查值，返回 Python `bool`。`True` 表示符合类型，`False` 表示不符合。

Python 代码在检查环境中按 Python 语法执行。注册类型时，工具取得这个函数；有具体值需要检查时，再把值传给函数。

函数定义失败、调用失败，或返回了非 `bool` 值时，工具报告检查函数错误。缺少 Python、所需依赖或待检查值时，则报告“未检查”。

## NBT 与 nbtlib

NBT 使用 [nbtlib](https://github.com/vberlier/nbtlib) 解析。检查函数接收读取位置对应的标签对象，如 `Int`、`String`、`List`、`Compound`，保留标签类型。

检查函数可自行读取或转换标签值。记分板值以 Python `int` 传入。

检查环境需要说明 Python、nbtlib、NumPy 的版本、有哪些名称可以使用，以及怎样支持项目的自定义类型。缺少所需依赖时，结果为“未检查”。

