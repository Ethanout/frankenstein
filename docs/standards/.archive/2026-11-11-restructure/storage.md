# 命令存储（storage）

storage 中的 NBT（含静态数据）属于后台软编码。非 storage NBT 见 [NBT](nbt.md)。

## 本页规则

**通用规范**：跨 tick 数据按用途保留，临时数据不跨 tick 使用

**项目规范**：
- **名称与角色**：S1（路径格式）、S4（接口位置）、S7-S9（角色使用）、S16（回调数据）
- **路径冲突**：S5-S6（属性与继承）、S11-S12（冲突处理）

详见下文各节。

## 通用规范

storage ID 使用本包命名空间，例如 `demo:state`。角色名和内部键结构由各包确定；公开接口要写明可读写的位置、格式和有效期。跨 tick 数据按用途保留，临时数据不跨 tick 使用。

## 项目规范

### 名称与角色

storage ID 表示用途，路径以字段名开头。例如 `storage demo:data player.level` 中，`demo` 是模块、`data` 是用途角色、`player` 是字段、`level` 是数据项。共同命名见 [fields.md](fields.md)。

**S1 · 必须** 使用 `<module>:<角色> <class>.<项>`，完整字段名包含继承部分，例如 `storage demo:data item.tool.uses`。〔检测 1〕

| 角色 | 位置示例 | 用途与有效期 | 何时使用 |
| --- | --- | --- | --- |
| `io` | `storage demo:io player` | 接口输入输出；回调数据在回调期间有效 | 对外接口传参 |
| `temp` | `storage demo:temp player` | 临时工作数据，遵守调用失效规则，不跨 tick | 方法内部计算 |
| `data` | `storage demo:data player` | 跨 tick 保存的动态数据 | 需要保存的状态 |
| `ins` | `storage demo:ins player` | 按调用保存数据的 compound 列表 | 递归/嵌套调用 |
| `stat` | `storage demo:stat player` | 静态模板和常量 | 默认值、配置 |

**S7 · 应该** 优先使用这些内置角色，无需另行声明。需要其他角色时，在 `frank.txt` 用 `special <角色>` 声明。字段名不要与角色同名，以免出现 `storage demo:data data.x` 这样的写法。〔检测 2〕

**S4 · 必须** storage 接口输入输出放在 `<module>:io <class>`；分数接口使用 `score <class>.<项> <module>`。〔检测 1〕

输入输出共用同一字段路径，不增加 `in`、`out` 分层。接口说明哪些键是输入、哪些键是输出，以及输出是否覆盖同名输入。普通接口使用宏时，只传该字段对应的 compound，例如 `function demo:item/modify with storage demo:io item`。

**S16 · 应该** 回调期间可读的数据也放在 `<module>:io <class>`，或同样的假玩家接口位置。文档说明只在回调期间有效的键；回调返回后不得继续依赖它们。〔检测 2〕

**S8 · 应该** 跨 tick 动态数据放在 `data`。

**S9 · 不应** 随意修改 `stat` 中的模板和常量。

`ins` 是 compound 列表，即 `[{...}, {...}]`，每项保存一次调用的数据，可包含 `temp`、`data` 或自定义键，但不再包含 `ins`、`stat`。例如 `storage demo:ins player[-1].temp.target`。列表的增删、索引和保存恢复由开发者实现。

### NBT 路径冲突

一个 NBT 节点只能有一种类型。下面两份列表要求 `entity` 同时为 list 和 compound，因此不能使用这组位置：

```text
storage demo:data entity          # 全部已登记实体的 UUID 列表
storage demo:data entity.player   # 全部已登记玩家的 UUID 列表
```

**S11 · 应该** 发生冲突时，将两份数据放到不同子路径。字段自身值可以用 `value`，父类型数据可以用 `default` 或其他明确名称；自定名称写进布局说明。

```text
storage demo:data entity.default  # 全部已登记实体的 UUID 列表
storage demo:data entity.player   # 全部已登记玩家的 UUID 列表
```

这里 `entity` 是 compound，两个子节点都是 list。也可用 `entity.entity` 代替 `entity.default`。

**S12 · 应该** 没有实际冲突时使用短路径，不预先增加 `value`、`default`。

### 有效期与调用

storage 的键不受跨 tick 双下划线要求约束。接口工作数据和回调数据按接口期限失效，长期数据按用途保留。类内变量按字段约定访问。

`temp` 与 `#a` 使用相同的调用边界：调用其他方法后旧值失效，本方法的中间过程和同类私有方法除外。同类私有方法若占用调用者仍需使用的 `temp` 位置，需要保存再恢复。

递归或嵌套调用的保存与恢复见[函数调用](function.md#临时变量与调用边界)；不同位置的名称和倍率约定见[字段](fields.md#跨位置的数据约定)。
