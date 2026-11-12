# 函数（function）

函数文件属于后台硬编码。

## 本页规则

**通用规范**：C5-C8（接口清单与输入输出）

**项目规范**：
- **命名**：N6-N9（函数路径组织）、N11-N18（私有方法、自动方法、封装接口）、N20-N21（接口校验）、N23-N26（保留名、方法数量）
- **变量**：V7-V13（临时变量与调用边界、私有方法副作用）

详见下文各节。

## 通用规范

自建函数使用本包命名空间。公开入口列入接口清单，并按[通用接口约定](core.md#公开接口)说明输入、输出和改动；其他包不得直接调用未公开的函数。

同一项目统一选择封装接口形式，并在 `frank.txt` 中声明 `api_form`。函数标签的文件与命名见[资源标签](resource-tag.md)。

## 项目规范

属于某个字段的函数入口称为方法；例如 `demo:player/update` 是 `demo` 模块中 `player` 字段的 `update` 方法。字段与继承的共同规则见 [fields.md](fields.md)。

### 函数入口与中间过程

**N6 · 应该** 函数按“字段／方法／中间过程”组织，继承字段用点号连接。

**N7 · 必须** 同一个包统一选择一种方法入口形式：同名文件 `class/method.mcfunction`，或目录中的空名文件 `class/method/.mcfunction`。后一种调用时保留末尾的 `/`。〔检测 1〕

```text
demo:player/update          # 写法一：入口
demo:player/update/read     # 中间过程

demo:player/update/         # 写法二：入口，包内二选一
demo:player/update/read     # 中间过程
```

**N8 · 应该** 中间过程按功能命名，例如 `read_input`、`write_data`。

**N13 · 必须** 中间过程只供所属方法及该方法的其他中间过程调用。〔检测 1〕

**N9 · 不应** 手写方法使用第四层目录；第三层条目多到影响浏览时可以增加第四层。层数只按斜杠分段计算，命名空间和点号不计。生成器和大型模块按规模组织。〔检测 2〕

**N24 · 不得** 出现没有入口的中间过程。存在 `class/method/sub` 时，必须有 `class/method` 或 `class/method/` 入口；存在 `class/method/sub/x` 时，`class/method/sub` 也必须有对应入口。〔检测 1〕

```text
fn:ray/cast/step            # ❌ 错误：没有 fn:ray/cast 或 fn:ray/cast/
```

**为什么**：调用者无法直接调用 `fn:ray/cast`，会导致调用错误。必须提供入口函数。

**N25 · 应该** 中间过程继续拆分时，在原过程名后用 `_` 或 `.` 追加新名称，仍放在同一层。〔检测 2〕

```text
demo:player/update/search
demo:player/update/search_check_target
demo:player/update/search_check_target_read_position
```

也可写 `search.check_target`、`search.check_target.read_position`。按 N4，点号形式和转换后同名的斜杠形式不能同时表示不同内容。第三层条目过多时，可以由 `case` 入口分派到第四层 `case/0`、`case/1` 等分支。

循环过程可在名称中加入 `loop`，例如 `search_loop`、`search_loop_step`。

**N26 · 应该** 每个字段的内部方法不超过 12 个。方法过多时拆分子字段，或把只服务于一个方法的函数收为中间过程。〔检测 2〕

### 私有方法与自动方法

**N14 · 必须** 私有方法以 `__` 开头，例如 `demo:player/__validate`。单个 `_` 不表示本项目的私有权限。

**N15 · 应该** 多个方法需要共享中间过程时，提取为字段内的私有方法。

**N16 · 不应** 在字段外调用该字段的私有方法；继承字段可以调用。方法的调用范围不会扩大类内变量的直接访问范围。〔检测 2〕

**N12 · 应该** 游戏机制、函数标签或手动入口调用的自动方法使用 `__<name>__`，例如 `__load__`、`__tick__`、`__etick__`、`__rtick__`。

`__5tick0__` 表示每 5 tick 周期中余数为 0 时调用；`__oh_no_42tick11__` 表示每 42 tick 周期中余数为 11 时调用，`oh_no` 为用途前缀。周期和随机调度由调用方实现。

自动方法兼作私有入口时，须由字段文档明确声明；此时，同类调用才适用下文的临时数据保留规则。

**N11 · 必须** 同一字段内，去掉特殊 `__` 标记后同名的方法不得表示不同功能，例如 `tick` 与 `__tick__`。两者可以互为别名，但返回值、命令执行结果和副作用必须等价。〔检测 1〕

**N23 · 必须** `__new__`、`__del__` 分别保留为创建、删除本字段实例的方法名，不得用于其他功能。卸载包使用 `<module>:__unload__`。

### 封装接口与事件

**N17 · 必须** 本项目的封装接口使用函数标签 `#<module>:<class>/<method>`，在 `frank.txt` 中声明 `api_form tag`。〔检测 1〕

**N18 · 不得** 往其他包的封装接口标签中添加函数。只有 `#<module>:<class>/__<name>__` 形式的事件或钩子标签允许外部登记。〔检测 1〕

**N20 · 应该** 封装接口校验输入，并用 `stat` 中的默认值补齐可选参数；默认值的具体结构由接口决定。

**N21 · 应该** 多个封装接口共用的输入处理提取为私有方法，例如 `demo:item/__handle_input`。

### 方法名说明数据流向

**N10 · 应该** 方法名尽量写明修改的数据；过长或影响阅读时可以省略部分信息，但不能产生歧义。

| 方法名 | 含义 |
| --- | --- |
| `demo:item/modify_abc` | 修改 `storage demo:io item.abc` |
| `demo:item/score_to_abc` | `score item.abc demo` → `storage demo:io item.abc` |
| `demo:item/this_score_to_abc` | `score @s demo.item.abc` → `storage demo:io item.abc` |

可用 `<source>_to_<target>` 表示流向。`this_score` 表示执行者分数，`score` 表示假玩家分数，`store` 表示 storage，`this_<名称>` 或 `this` 表示执行者 NBT，`block_<名称>` 或 `this` 表示方块 NBT。使用 `this` 时，由字段或接口文档说明指向哪个对象。

### 临时变量与调用边界

**V7 · 必须** 调用其他方法后，调用前的 `#a` 类临时分数和 `<module>:temp <class>` 中的临时数据失效；同类私有方法和本方法的中间过程除外。中间过程再调用其他方法时，外层同样适用此规则。`##a` 调用任意函数后失效。〔检测 1〕

> 💡 **另见**：类内变量的访问权限见 [V2](scoreboard.md#假玩家分数后台软编码)，storage 的调用边界见 [storage 有效期](storage.md#有效期与调用)。

**V8 · 必须** 跨方法输入使用接口变量；类内部可使用类内变量，不把调用者的 `#a`、`##a` 当作输入。

```mcfunction
#> demo:pos/update
scoreboard players set #a demo 1
scoreboard players set ##a demo 1
function demo:pos/update/read
# #a 仍有效；##a 已失效。
function demo:pos/__validate
# 同类私有调用不使 #a 失效。
function demo:pos/reverse
# #a 已失效，必须重新取得有效值后再读。
```

同类私有方法必须保留调用者仍需使用的临时分数和 `temp` 数据；占用相同位置时，先保存，返回前恢复。

**V9 · 应该** 方法之间优先通过接口文档中的数据传值；多个方法共用的过程提取为私有方法。

**V10 · 应该** 递归或嵌套调用复用同一组变量时，用 `<module>:ins <class>` 列表分别保存每次调用的数据。字段前缀只能区分归属，不能隔离每次调用。

栈中保存的值可取回继续使用；入栈、出栈、恢复及异常分支清理由开发者负责。

### 私有方法的副作用

**V11 · 不应** 私有方法意外改写接口变量或长期数据；约定内的修改写进说明或 `@side_effect`。

**V12 · 必须** 将私有方法内部调用造成的修改计入该方法的副作用。同类私有方法调用普通方法时，也必须保留调用者的临时值。

**V13 · 不应** 私有方法调用普通方法；共享逻辑通常使用嵌套私有方法。

同类私有方法可以按内部约定读取类内变量，不必逐个列为输入，仍需遵守输入默认只读的要求。

### 接口文档

接口方法必须有头文档。C6 要求的公开接口信息可写在包文档、函数说明或示例中；位置或参数不明显时，再补充 `@input`、`@output`。格式、宏、返回值和回调上下文见[函数头文档](contracts.md)。

## 与其他类型的关系

资源触发函数时，按[自动入口对应规则](advancement.md#与触发函数对应)命名。分数和 storage 的跨 tick 有效期分别见[记分板](scoreboard.md#tick-边界)和 [storage](storage.md#有效期与调用)。
