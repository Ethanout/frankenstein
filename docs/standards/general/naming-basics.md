# 命名基础

## 命名空间

`data/` 下第一层目录的名称是命名空间。本规范也将命名空间称为模块。例如，`data/demo/` 中的资源属于 `demo` 模块。

本包创建的记分板、实体 tag、storage、队伍、bossbar 和属性修饰符都带上命名空间：

```text
demo:player/add_exp    函数 ID
demo:data             storage ID
demo:player/energy    bossbar ID
demo:player/speed     属性修饰符 ID
demo.player.level     实体记分板名
demo.player           实体 tag
demo.player.red       队伍名
```

自定义 NBT 放在本包命名空间对应的键下，如 `{demo:{player:{level:10}}}`。假玩家分数把模块名写在记分板名中，如 `player.level demo`，具体见[假玩家分数](../backend/soft/scoreboard.md)。

## 小写蛇形

英文单词使用小写，单词之间用下划线连接。层级用点号分隔；资源 ID 中的 `:`、`/` 按 Minecraft 语法保留。例如：

```text
demo.player.max_health
demo:player/add_exp
```

类名的各个组成部分和方法名只用小写字母、数字、下划线。类名中的点号表示继承，如 `role.knight`。含义明确时可以简写，有歧义时写完整。

## 主包和附属包

主包用项目名作为命名空间。可以单独选装的功能放进附属包，命名空间写成 `项目.包名`：

```text
fn:ray/cast             主包 fn
fn.unbake:block/get     附属包 fn.unbake
```

使用 `fn.unbake` 后，主包中的 `fn:unbake/...` 应另取名称，两者换成点号后会重名。见[不同写法不能撞名](fields.md#不同写法不能撞名)。

## 公共名称

公共库可以提供 `int`、`res` 等无前缀名称，并在接口文档中登记。检查工具对未登记的无前缀名称给出警告。

---

严格条文：[C1、C2、N1、N2、N5](../reference/rules.md)
