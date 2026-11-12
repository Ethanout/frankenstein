# 进度（advancement）

进度文件属于后台硬编码，玩家的完成情况属于运行状态。

## 通用规范

自建进度使用本包命名空间。是否面向玩家显示、是否重复触发，以及撤销时机会影响调用者，应在用途说明中写清楚。

## 项目规范

项目中使用 `<module>:<class>/<事件>`，例如 `demo:player/hurt`，1.21+ 文件位置为 `data/demo/advancement/player/hurt.json`。作为内部触发器时也可保留自动方法标记，写作 `demo:player/__hurt__`。

### 与触发函数对应

**N22 · 应该** 进度奖励、附魔效果或物品组件 `run_function` 触发的函数使用自动方法标记，并与触发资源同名或保留同名的过程部分。〔检测 2〕

```text
进度 demo:player/hurt           → 函数 demo:player/__hurt__
进度 demo:player/__hurt__       → 函数 demo:player/__hurt__
附魔 demo:player/lightning      → 函数 demo:player/__lightning__/0
                               → 函数 demo:player/__lightning__/1
```

同名部分可以分布在不同资源类型中，表示同一逻辑过程；函数本身仍遵守 N24 的入口要求。进度用作可重复触发器时，在它触发的函数中撤销该进度。

在奖励配置中填写要触发的函数资源位置。
