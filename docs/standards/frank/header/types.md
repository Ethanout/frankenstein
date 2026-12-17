# 类型与自定义检查

本页说明头文档表达式中的内置类型、基于 Python 的自定义类型检查，以及目前尚待补充的跨类型运算规则。关于 `py`、`py_def` 和 `add_type` 的语法格式，可参阅[完整指令与调用参考](../syntax.md#py--python)。

## 总览

在定义名称时，可以把类型写在名称前面，用来声明该数据的预期类型并让检查工具核对取值与运算：

```text
int n = storage(demo:io my_class.count)             精确数学整数
real speed = storage(demo:data my_class.speed)      精确数学实数
minecraft_int hp = score(@s demo.my_class.health)   游戏 32 位整数
float32 x = py(np.float32(0.5))                     NumPy 数值类型
```

## 类型声明

定义名称时如果省略类型，默认按 `any` 处理。以下两种写法等价：

```frank
x = storage(a:b 12)
any x = storage(a:b 12)
```

`any` 表示不限制该值本身的类型；但如果在后续表达式中对它执行了已知不支持的运算，检查工具仍会报告错误。

## 内置类型

类型声明支持数学类型、Minecraft NBT 类型以及 Python 和 NumPy 中的常见类型：

| 类型名称 | 含义 |
| --- | --- |
| `any` | 不限制值的类型 |
| `int` | 精确数学整数（无位数上限） |
| `real` | 精确数学实数（包含整数、有限小数与有理分数） |
| `bool` | 布尔值（`true` / `false`） |
| `str`、`string` | 字符串（两种写法等价） |
| `float`、`complex` | Python 标准浮点数、复数 |
| `list`、`tuple`、`dict` 等 | Python 标准容器类型 |
| `float32`、`float64`、`int32`、`int64` 等 | NumPy 数值类型（无命名冲突时可省略 `np.` 前缀） |
| `ndarray` | NumPy 数组或矩阵（可在说明中补充形状和元素类型要求） |
| `quaternion` | 四元数 |
| `minecraft_*` | Minecraft NBT 标签类型，如 `minecraft_byte`、`minecraft_int`、`minecraft_list`、`minecraft_int_array` |

使用内置类型时的注意事项：
- **NumPy 类型前缀**：在类型声明位置，只要不发生名称冲突，`float32` 与 `np.float32` 等价；但在 `py(...)` 内部编写 Python 代码时，仍需按 Python 语法使用 `np.float32`。
- **`minecraft_*` 类型核对**：`minecraft_` 后接小写蛇形格式的 NBT 标签名。声明为 `minecraft_*` 时，检查工具会严格核对实际的 NBT 标签类型，**不会自动做类型转换**（例如 `minecraft_int n = storage(a:b n)` 要求该路径下确实是 `Int` 标签，如果是 `Byte` 标签则会报错）。记分板分数同样可以用 `minecraft_int` 描述。
- **运算规则**：各类型在算术和比较中的计算方式见[表达式语法与运算 · 数值运算](expressions.md#数值运算)。复数与四元数在 NBT 中的具体存储结构由项目自行说明。

## 自定义类型

当内置类型不足以描述项目特有的数据结构时，可以编写一个返回布尔值的 Python 检查函数，并通过 `add_type` 将其注册为自定义类型。

例如，将“正整数”注册为自定义类型 `positive_integer`：

```frank
add_type positive_integer py(lambda x: x > 0 and x % 1 == 0)
positive_integer n = storage(a:b n)
```

检查工具在检查 `positive_integer n` 时，会把读取到的值传给该 `lambda` 函数：返回 `True` 表示类型符合，返回 `False` 表示类型不符；如果传入的值根本无法参与 `>` 或 `%` 运算而抛出异常，工具则会报告“检查函数错误”。

自定义类型的名称同样需要遵守[名称字符与保留字规则](expressions.md#名称)，在当前检查环境中不能重复注册，也不能覆盖已有的内置类型名。

### Python 表达式

调用单行 Python 表达式时，`py` 与 `python` 等价，既可以加括号写成 `py(...)`，也可以省略括号直接写到行尾（详见 [py / python](../syntax.md#py--python)）。

### 多行检查函数

如果检查逻辑较复杂、需要分多行编写，可以使用 `py_def(...)`。在 `py_def(...)` 内部先用 `def` 定义函数，并在括号内的**最后一行写出要返回的函数名**。

例如，下面先定义函数 `f` 来检查数据是否为一维数值列表，最后一行写 `f` 将该函数作为检查函数返回，并注册为 `tensor` 类型：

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

## Python 检查函数

打开数据包或运行常规检查时，frank 不执行头文档中的 Python 代码。使用命令行的 `expressions` 检查时，需用 `--python-checks` 指定解释器，并用 `--allow-project-code` 授权执行。详见[检查工具说明](../../../../projects/frankenstein-lint/docs/m6-maintenance.md)。

编写 Python 检查函数时需遵循以下约定：
1. **函数签名**：接收一个待检查的值作为参数，并返回一个 Python `bool` 值（`True` 代表通过，`False` 代表不通过）。
2. **执行时机**：工具在解析到 `add_type` 时会先保存该检查函数；等到后续需要对某个具体值做类型核对时，再将该值传入函数执行。
3. **错误与未检查处理**：如果函数定义失败、调用时抛出异常，或者返回值不是 `bool` 类型，工具会报告**检查函数错误**；如果运行环境缺少 Python 解释器、缺少第三方依赖库，或者当前缺少待检查的具体游戏数据，工具则会将其标记为**未检查**。

## NBT 与 nbtlib

当检查的数据来自 `storage`、实体 NBT 或方块 NBT 时，工具使用 [nbtlib](https://github.com/vberlier/nbtlib) 解析 NBT 数据，并将对应的 `nbtlib` 标签对象（如 `Int`、`String`、`List`、`Compound`）保留原始标签类型直接传给 Python 检查函数；记分板分数则作为普通 Python `int` 传入。检查函数内部可以自行读取或转换标签的值（且 `nbtlib` 的数值标签和列表本身即可与 Python 的 `int`、`float`、`list` 配合使用）。

工具的检查环境应明确说明所提供的 Python、`nbtlib` 和 NumPy 版本以及预置可用的名称范围。

## 待补充的运算规则

以下跨类型转换与高阶匹配规则目前尚待进一步确定（在相关规则确定前，工具遇到此类情况会按“未检查”处理）：

### 数值读取与写回

`minecraft_byte`、`minecraft_long`、`minecraft_float` 等类型反映的是 NBT 的底层存储格式，而在游戏中对它们做运算通常需要先读取到记分板（乘上缩放系数并取整）、在记分板中计算，最后再写回 NBT。如何在表达式中简明地声明这套“读取—记分板计算—写回”的完整转换过程，尚待后续补充。

### 混合类型运算

以下两类混合运算的类型提升与精度转换规则尚待确定：
- 不同的 `minecraft_*` 数值类型之间的直接混合运算。
- `minecraft_*` 类型与数学类型（`int`、`real`）或 Python / NumPy 数值类型之间的直接混合运算。

### 正则表达式

头文档表达式内部如何支持字符串正则匹配尚待确定（`frank.txt` 配置文件中的 `re(...)` 匹配规则已确定，见[指令与调用参考 · re](../syntax.md#re)）。

---

严格条文：[E4–E8](../../reference/rules.md#e--frank-表达式与形式化检查)
