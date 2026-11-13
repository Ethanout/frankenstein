# 带回调的资源：进度与附魔

本页所说的**带回调的资源**，指能够通过游戏内部机制自动触发函数的非标签资源，主要包括**进度（Advancement）**和**附魔（Enchantment）**。

## 被触发的函数

由进度奖励或附魔效果触发的函数属于[自动方法](functions.md#自动方法)，其命名应沿用触发它的资源的字段名和名称，并在名称前后加上双下划线 `__<名称>__`（如果资源名本身已经带有前后双下划线，则不再重复添加）：

```text
进度 demo:player/hurt        →  触发函数 demo:player/__hurt__
进度 demo:player/__hurt__    →  触发函数 demo:player/__hurt__
附魔 demo:player/lightning   →  触发函数 demo:player/__lightning__/0
                             →  触发函数 demo:player/__lightning__/1
```

如果同一个资源需要触发多个不同的函数（例如一个附魔包含多段效果回调），应将这些函数放在对应自动方法的同名子目录下（如上例中的 `__lightning__/0`、`__lightning__/1`）。

这类资源的命名与调用范围同样遵循[统一资源规则](README.md#命名与调用范围)。当进度或附魔的回调过程中使用了[临时实体 tag](../../frontend/entity-tags.md#临时-tag)（如 `demo.init`）时，添加和移除该临时 tag 的操作必须在同一个资源所对应的自动方法及其中间过程范围内完成。

## 进度（Advancement）

```text
data/demo/advancement/my_class/hurt.json         进度定义
data/demo/function/my_class/__hurt__.mcfunction  进度触发的奖励函数
```

进度按它所检测的**事件**命名（如 `hurt`、`level_up`）。

当使用隐藏进度作为可重复触发的事件检测器时，应在奖励函数中立即撤销（`revoke`）该进度，以便下次事件发生时能够再次触发：

```mcfunction
#> demo:my_class/__hurt__
advancement revoke @s only demo:my_class/hurt
```

在进度的文档说明中，应注明该进度是否在玩家界面显示、是否支持重复触发，以及在什么时机撤销。

## 附魔（Enchantment）

```text
data/demo/enchantment/player/lightning.json           附魔定义
data/demo/function/player/__lightning__/0.mcfunction  附魔效果回调 0
data/demo/function/player/__lightning__/1.mcfunction  附魔效果回调 1
```

附魔触发的效果函数同样按自动方法命名。在附魔的文档说明中，应写明附魔的触发条件、作用对象和具体效果。

进度与附魔的目录名和 JSON 格式均以项目支持的 Minecraft 目标版本为准。其他类型的自动方法见[自动方法一览](../../general/auto-methods.md)。

---

严格条文：[N19、N22、N28、N35、V20](../../reference/rules.md)
