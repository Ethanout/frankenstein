# 命名基础

## 命名空间

`data/` 下第一层目录的名称是命名空间，在本规范中也称为**模块**。例如，`data/demo/` 下的资源都属于 `demo` 模块。

为了避免与其他数据包冲突，本包创建的记分板、实体 tag、`storage`、队伍、bossbar 和属性修饰符都应当带上本包的命名空间：

```text
demo:player/add_exp    函数 ID
demo:data              storage ID
demo:player/energy     bossbar ID
demo:player/speed      属性修饰符 ID
demo.player.level      实体记分板名
demo.player            实体 tag
demo.player.red        队伍名
```

对于自定义 NBT，应当把本包的数据集中放在以命名空间命名的键下，例如 `{demo:{player:{level:10}}}`。对于后台假玩家分数，模块名已经体现在记分板名中（如记分板 `demo` 上的假名 `player.level`），因此假名不再重复写模块名，详见[假玩家分数](../backend/soft/scoreboard.md)。

## 小写蛇形

名称统一使用英文小写字母，单词之间用下划线 `_` 连接，不同层级之间用点号 `.` 分隔；资源 ID 中的冒号 `:` 和斜杠 `/` 按 Minecraft 原版语法保留。例如：

```text
demo.player.max_health
demo:player/add_exp
```

字段名的各个部分和方法名只用小写字母、数字及下划线。类名中的点号表示[从属关系](fields.md#属性和从属)，例如 `role.knight` 从属于 `role`。含义明确时可以用短名称，容易产生歧义时应写全。

## 主包和附属包

主包直接使用项目名作为命名空间。如果某些功能可以作为可选扩展单独安装，应当拆分为附属包，并将命名空间写成 `项目名.附属包名`：

```text
fn:ray/cast             主包 fn
fn.unbake:block/get     附属包 fn.unbake
```

需要注意，启用附属包 `fn.unbake` 后，主包 `fn` 中不应再出现 `fn:unbake/...` 这样的路径。因为将 `:` 和 `/` 统一换算为点号后，两者都会变成 `fn.unbake....`，从而产生命名冲突（详见[不同写法不能撞名](fields.md#不同写法不能撞名)）。

## 公共名称

公共基础库可以提供 `int`、`res` 这类不带命名空间前缀的公共名称，但必须在接口文档中明确登记。检查工具会对未登记的无前缀名称给出警告。

---

严格条文：[C1、C2、N1、N2、N5](../reference/rules.md)
