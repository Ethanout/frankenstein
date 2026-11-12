# 进度

## 总览

```text
data/demo/advancement/my_class/hurt.json        进度
data/demo/function/my_class/__hurt__.mcfunction 奖励函数
```

进度以其触发的事件命名。奖励函数属于自动方法，命名见[被触发的函数](README.md#被触发的函数)。

## 重复触发

用进度作为重复触发器时，在奖励函数中撤销已达成的进度。如：

```mcfunction
#> demo:my_class/__hurt__
advancement revoke @s only demo:my_class/hurt
```

在进度的用途说明中，写明它是否显示给玩家、能否重复触发，以及什么时候撤销。

## 其他

进度 JSON 使用目标版本的格式。其他自动方法见[自动方法一览](../../../general/auto-methods.md)。

---

严格条文：[N19、N22、N28](../../../reference/rules.md)
