# 带回调的资源

带回调的资源指可以通过游戏机制触发函数的资源（函数 tags 除外），如进度、附魔等。

## 被触发的函数

被触发的函数属于自动方法，沿用触发资源的字段名和事件名，并用前后双下划线标记。资源名已经带有这组标记时，不重复添加。例如：

```text
进度 demo:player/hurt        → demo:player/__hurt__
进度 demo:player/__hurt__    → demo:player/__hurt__
附魔 demo:player/lightning   → demo:player/__lightning__/0
                             → demo:player/__lightning__/1
```

一个资源需要触发多个函数时，把它们放在对应自动方法的目录下，如上例中的 `__lightning__/0`、`__lightning__/1`。

命名与调用范围见[统一规则](../README.md#命名与调用范围)。

## 按类型查阅

- [进度](advancements.md)：奖励函数和重复触发。
- [附魔](enchantments.md)：效果回调和函数组织。
- [自动方法一览](../../../general/auto-methods.md)：其他游戏入口和惯例名称。

---

严格条文：[N19、N22、N28](../../../reference/rules.md)
