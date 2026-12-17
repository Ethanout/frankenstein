# 规则全文（严格版）

本页是逐条核对、工具实现和诊断引用的依据。目录、示例和使用方式见各主题页。

- **用语**：必须／不得表示硬性要求；应该／不应表示默认做法，有理由时可偏离；可以表示可选。
- **层级**：`C` 是通用协作规范，其余是项目规范。`import frankenstein` 表示采用项目规范。
- **检测**：数字表示 1–3 级中的起报等级，`—` 表示人工核对；明确列出各等级行为时，按该条执行。0 级对违反“必须／不得”或偏离“应该／不应”的情况仅提供建议。等级见[配置文件](../frank/config/README.md#检查等级)。
- 编号只用于引用和诊断，发布后不再用于另一条规则。

1 级关注基本语法、命名冲突、跨包越界使用和临时值误用；2 级检查项目内的命名、数据布局与调用约定；3 级检查目录组织和更完整的接口文档。起报等级只决定何时报告，不改变条文的要求强度；N38 明确指定各等级的诊断行为：0–2 级信息提示（information），3 级警告（warning）。

## C · 通用规范

| 编号 | 用语 | 规则 | 检测 | 讲解 |
| --- | --- | --- | --- | --- |
| C1 | 必须 | 自建的记分板、实体 tag、storage、bossbar、队伍、属性修饰符等名称带本包命名空间；自定义 NBT 放在属于本包的键下。公共库不带前缀的公共名称（如 `int`、`res`）须在接口文档中登记，未登记的给出警告。 | 1 | [命名](../general/naming-basics.md) |
| C2 | 应该 | 名称用小写蛇形，层级之间用点号；资源位置的冒号和斜杠按游戏语法保留。 | 2 | [命名](../general/naming-basics.md) |
| C3 | 必须 | 写明包占用的常加载区块、固定 UUID、工作实体、工作坐标和修改的游戏规则。 | 2 | [世界资源](../general/runtime.md) |
| C4 | 应该 | 手写固定 UUID 第三段的首位不为 `4`。 | 3 | [世界资源](../general/runtime.md) |
| C5 | 必须 | 在包文档中列出公开接口的类型、路径和用途；函数说明直接调用或框架回调，其他资源说明使用条件。 | — | [协作](../general/collaboration.md) |
| C6 | 必须 | 公开接口说明：执行者和位置要求（没有则写“无要求”）、输入位置及类型、单位或倍率、输出位置、会改写的数据和重要副作用；有回调时说明可读数据的位置和有效期。 | — | [协作](../general/collaboration.md)、[回调变量](../backend/hard/contracts.md#回调中的变量) |
| C7 | 不得 | 调用其他包未公开的函数、使用其未公开的资源，或读写其接口说明以外的数据。 | 1 | [协作](../general/collaboration.md) |
| C8 | 必须 | 每次调用前，调用方准备好输入，清除本次省略且未约定沿用的参数。只读取接口承诺的输出，在下一次可能覆盖它的调用前取走结果。调用失败时，只有接口明确保证的输出仍可读取。 | — | [连续调用](../general/collaboration.md#连续调用)、[取走结果](../general/collaboration.md#取走结果) |
| C9 | 必须 | 临时数据不跨 tick 使用；跨 tick 数据放在自己的命名空间并按约定维护。 | — | [协作](../general/collaboration.md) |
| C10 | 应该 | 初始化通过 `#minecraft:load` 或 Lantern Load 进入，并能安全重复 `/reload`；采用其他方式时在包文档中写明。 | 2 | [世界资源](../general/runtime.md) |
| C11 | 必须 | 在包文档中写明支持的 Minecraft 版本和依赖的包。 | — | [协作](../general/collaboration.md) |
| C12 | 必须 | 包版本写成 `主.次.修订`；使用 `frank.txt` 时，用 `version` 声明。公开接口删除或改变时升主版本，新增接口或可选输入时升次版本，仅修问题时升修订。使用范围为已发布的公开接口，内部函数和 `0.x` 可自行调整。 | 3 | [协作](../general/collaboration.md) |
| C13 | 应该 | 删除公开接口前先标记弃用，写明替代接口和预计删除版本，至少保留一个次版本；头文档可用 `@deprecated`。 | 3 | [协作](../general/collaboration.md) |
| C14 | 应该 | 提供卸载入口，清理本包创建的记分板、storage、常加载区块、实体、队伍和 bossbar，并在包文档中列出该入口；共用世界实体由提供它的库清理。 | — | [协作](../general/collaboration.md)、[队伍和 bossbar](../frontend/team-bossbar.md#有效期与清理) |
| C15 | 应该 | 包更新后，由包自己迁移存档中的旧数据。 | — | [协作](../general/collaboration.md) |
| C16 | 应该 | 数据包创建的实体加 `smithed.entity`；不希望其他包修改的实体再加 `smithed.strict`。 | — | [实体 tag](../frontend/entity-tags.md) |
| C17 | 不得 | 修改其他包带 `smithed.strict` 的实体。 | — | [实体 tag](../frontend/entity-tags.md) |
| C18 | 必须 | 同一项目使用一致的封装接口识别规则，通过 `frank.txt` 的 `import` 或 `api use` 引入。可选内置方案、规则文件或 `re(...)` 文件夹匹配，具体写法见检查配置。 | 2 | [封装接口检查配置](../frank/config/README.md#封装接口检查配置) |
| C19 | 应该 | 手写固定 UUID 使用项目自己的前缀，并用 `uuid_prefix` 声明；不同项目用不同前缀。 | 2 | [世界资源](../general/runtime.md) |
| C20 | 应该 | 玩家看到的文本使用翻译组件，翻译键以命名空间开头；1.19.4+ 写 `fallback`。 | — | [世界资源](../general/runtime.md) |
| C21 | 应该 | 调试信息只发给带 `<module>.debug` tag 的玩家。 | — | [世界资源](../general/runtime.md) |
| C22 | 不应 | 在显示给玩家的记分板（侧边栏、玩家列表、名字下方）中保存内部假玩家；确需共用时，假名以 `#` 开头。 | — | [假玩家分数](../backend/soft/scoreboard.md) |
| C23 | 必须 | 覆盖原版资源或扩展公共标签时，在包文档中说明范围和用途。 | — | [文件组织](../general/file-organization.md#其他资源) |
| C24 | 必须 | 向原版或公共库的标签添加资源时，遵守提供者的约定；约定冲突时，以提供者的约定为准。 | — | [资源标签](../backend/hard/resource-tags.md#公共标签) |
| C25 | 必须 | 多个包使用同一个 trigger 短名时，共同约定这个记分板的用途。 | — | [实体分数](../frontend/entity-scores.md#trigger) |

## N · 命名与函数

| 编号 | 用语 | 规则 | 检测 | 讲解 |
| --- | --- | --- | --- | --- |
| N1 | 应该 | 含义明确时用简短名称，有歧义时用更完整的名称。 | — | [命名](../general/naming-basics.md) |
| N2 | 必须 | 字段名的各个组成部分和方法名只用小写字母、数字、下划线。字段之间的从属关系用点号表示。 | 2 | [命名](../general/naming-basics.md) |
| N3 | 必须 | 本包定义的实体 tag 等于命名空间，或以 `<module>.` 开头；由资源位置构造时把 `:`、`/` 换成 `.`。 | 1 | [实体 tag](../frontend/entity-tags.md) |
| N4 | 不得 | 路径和命名空间组成的名称，在把 `:`、`/` 换成 `.` 后，不能与含义或归属不同的名称重名。例如，`a:b/c` 与 `a.b:c` 都会变成 `a.b.c`。 | 1 | [字段](../general/fields.md) |
| N5 | 应该 | 主包命名空间用项目名，附属包用 `<项目>.<包名>`。 | — | [命名](../general/naming-basics.md) |
| N6 | 应该 | 函数按“字段／方法／中间过程”组织，子字段的完整名称写在同一层目录中。 | — | [函数](../backend/hard/functions.md#类的从属关系) |
| N7 | 必须 | 同一个项目统一一种方法入口：同名文件 `class/method.mcfunction`，或空名文件 `class/method/.mcfunction`（调用时保留末尾 `/`）。 | 3 | [函数](../backend/hard/functions.md) |
| N8 | 应该 | 中间过程按功能命名。 | — | [函数](../backend/hard/functions.md) |
| N9 | 不应 | 方法不应使用第四层。若第三层中内部实现几乎相同的重复文件超过三个，且已影响阅读，可以例外。层数只按斜杠计，命名空间和点号不计；生成器和大型模块按规模组织。 | 3 | [函数](../backend/hard/functions.md) |
| N10 | 应该 | 方法名写明修改的数据，可用 `modify_<target>`、`<source>_to_<target>`；省略时不能产生歧义。 | — | [函数](../backend/hard/functions.md) |
| N11 | 必须 | 同一字段内，去掉 `__` 标记后同名的方法不得表示不同功能；互为别名时返回值、执行结果和副作用等价。 | 2 | [函数](../backend/hard/functions.md) |
| N12 | 应该 | 可以由子类覆盖，或由游戏自动执行的方法称为魔法方法，写作 `__<name>__`。 | — | [魔法方法](../general/magic-methods.md) |
| N13 | 必须 | 中间过程只供所属方法及该方法的其他中间过程调用。 | 2 | [函数](../backend/hard/functions.md) |
| N14 | 必须 | 私有方法以 `__` 开头，魔法方法另按自身规则识别；单个 `_` 不表示私有。 | — | [函数](../backend/hard/functions.md#私有方法) |
| N15 | 应该 | 多个方法共用的中间过程提取为字段内的私有方法。 | — | [函数](../backend/hard/functions.md) |
| N16 | 不得 | 在类外调用该类的私有方法；子类可以调用父类的私有方法。 | 2 | [函数](../backend/hard/functions.md#私有方法) |
| N17 | 应该 | 函数标签形式的封装接口只封装一个公开方法时，与方法使用相同的命名空间和路径；组合多个公开方法时，按整体功能命名。 | 3 | [函数](../backend/hard/functions.md#封装接口) |
| N18 | 不得 | 向其他包的封装接口标签添加函数。事件标签 `#<module>:__<name>__` 和 `#<module>:<class>/__<name>__` 允许其他包登记回调。 | 1 | [事件标签](../backend/hard/functions.md#事件标签) |
| N19 | 应该 | 数据包资源按 `<module>:<class>/<name>` 组织。 | 2 | [资源规则](../backend/hard/README.md#命名与调用范围) |
| N20 | 必须 | 封装接口校验输入，保证输入符合所调用方法的要求。 | — | [函数](../backend/hard/functions.md#封装接口) |
| N21 | 应该 | 多个封装接口共用的输入处理提取为私有方法。 | — | [函数](../backend/hard/functions.md) |
| N22 | 应该 | 资源触发的函数沿用资源的字段名和事件名，以 `__<name>__` 标记；已有双下划线时不重复添加。触发多个函数时，把它们放在对应魔法方法的目录中。 | 2 | [带回调的资源](../backend/hard/callbacks.md#被触发的函数) |
| N23 | 必须 | `__new__`、`__del__`、`__del_all__`、`__set__`、`__clear__` 分别只用于创建实例、删除当前实例、删除全部实例、赋予和清除当前执行者的实例身份。 | — | [保留名称](../general/magic-methods.md#保留名称) |
| N24 | 不得 | 出现没有所属入口的中间过程。按命名空间 ID 查找入口，入口可以来自任意资源类型；资源触发的魔法方法按 N22 对应入口。 | 2 | [函数](../backend/hard/functions.md#中间过程)、[资源规则](../backend/hard/README.md#命名与调用范围) |
| N25 | 应该 | 中间过程再拆分时，用 `_` 或 `.` 把新名称接在原过程名后，放在同一层。 | 3 | [函数](../backend/hard/functions.md) |
| N26 | 应该 | 每个字段的方法不超过 12 个。 | 3 | [函数](../backend/hard/functions.md) |
| N27 | 应该 | 向 tick 或初始化标签登记入口时，只登记根目录的 `<module>:__tick__` 或 `<module>:__load__`，再由它调用各类的魔法方法。初始化方式按 C10 选择。 | 3 | [函数](../backend/hard/functions.md#load-和-tick)、[初始化](../general/runtime.md#初始化) |
| N28 | 必须 | 所有资源的命名、调用和引用范围只按命名空间 ID 判定，统一遵循函数规则；资源类型目录不参与判定。入口与中间过程可以分属不同资源类型。 | — | [资源规则](../backend/hard/README.md#命名与调用范围) |
| N29 | 可以 | 带引用的文件进行穷举时，不受目录嵌套层数限制；公开、私有和中间过程的引用范围保持不变。 | — | [穷举文件](../backend/hard/README.md#穷举文件) |
| N30 | 不得 | 资源标签的 ID 路径超过三层。层数按 `/` 计算，命名空间和 `tags/类型/` 不计入。 | — | [资源标签](../backend/hard/resource-tags.md#文件与使用) |
| N31 | 应该 | 同一个类尽量只设一个 tick 入口，通常使用 `__tick__` 或 `__etick__`；其他周期在这个入口中判断，多条命令可以拆成中间过程。 | — | [魔法方法](../general/magic-methods.md#tick-变体) |
| N32 | 必须 | 判断封装接口能调用哪些资源时，函数标签按去掉 `#` 后的同名公开方法处理。这个方法可以不存在。跨包使用哪一个入口由 C5、C7 决定。 | — | [封装接口](../backend/hard/functions.md#封装接口) |
| N33 | 必须 | 魔法方法兼作私有入口时，在类文档中说明；同类方法调用后按私有方法规则保留临时值。未说明时，调用后临时值失效。 | — | [同名与私有入口](../general/magic-methods.md#同名与私有入口)、[函数](../backend/hard/functions.md#其他) |
| N34 | 必须 | 根目录的 `__load__` 和 `__tick__` 调用的各类初始化、周期更新入口，名称前后也要加双下划线。 | — | [load 和 tick](../backend/hard/functions.md#load-和-tick) |
| N35 | 应该 | 进度按事件命名，谓词按条件命名，物品修饰器按操作命名，战利品表、配方和结构模板按产物或用途命名。 | — | [进度](../backend/hard/callbacks.md#进度advancement)、[其他数据包资源](../backend/hard/resources.md) |
| N36 | 必须 | 属性修饰符 ID 按资源命名，写成 `<module>:<class>/<name>`；通过命令、物品组件等方式添加时，命名规则相同。 | — | [属性修饰符](../frontend/attribute-modifiers.md) |
| N37 | 应该 | 临时实体 tag 一般命名为 `<module>.init`。 | — | [临时 tag](../frontend/entity-tags.md#临时-tag) |
| N38 | 应该 | 没有被多个类引用的子类，优先放入调用方方法的中间过程（仅被同一类的多个方法引用时，优先提取为该类的私有方法），以减少类数量、在可维护性与解耦之间保持平衡。 | 1–2 提示；3 建议 | [函数](../backend/hard/functions.md#避免子类膨胀) |
| N39 | 应该 | 子类覆盖魔法方法时，父类先执行共用的命令，再调用匹配的子类同名方法并直接返回。没有匹配的实现时，执行父类的默认操作。共用命令和默认操作都可以省略。 | — | [子类覆盖](../general/magic-methods.md#子类覆盖) |

## S · 存储与数据

| 编号 | 用语 | 规则 | 检测 | 讲解 |
| --- | --- | --- | --- | --- |
| S1 | 必须 | storage 写成 `<module>:<角色> <class>.<项>`，子字段的名称包含上级字段名。 | 2 | [storage](../backend/soft/storage.md) |
| S2 | 应该 | 同一数据采用不同存储形式时，保留模块、字段和数据项的全名。 | — | [字段](../general/fields.md) |
| S3 | 应该 | 字段的接口数据由该字段的方法管理，其他字段通过接口方法使用。 | — | [字段](../general/fields.md) |
| S4 | 必须 | storage 接口的输入输出放在 `<module>:io <class>`；分数接口用 `score <class>.<项> <module>`。 | 2 | [storage](../backend/soft/storage.md) |
| S5 | 必须 | 同一字段下，属性和子字段不能重名。 | — | [属性和从属](../general/fields.md#属性和从属) |
| S6 | 应该 | 用属性表示一项数据，用子字段组织从属于该字段的一组数据或资源。 | — | [属性和从属](../general/fields.md#属性和从属) |
| S7 | 应该 | 优先使用内置角色 `io`、`temp`、`data`、`ins`、`stat`；其他角色用 `special` 声明；字段名不与角色同名。 | 2 | [storage](../backend/soft/storage.md) |
| S8 | 应该 | 跨 tick 的动态数据放在 `data`。 | — | [storage](../backend/soft/storage.md) |
| S9 | 不应 | 随意修改 `stat` 中的模板和常量。 | — | [storage](../backend/soft/storage.md) |
| S10 | 应该 | 同一数据换位置保存时含义保持一致；类型、单位或倍率不同时写明换算规则。 | — | [字段](../general/fields.md) |
| S11 | 应该 | NBT 路径冲突时，把数据放到不同子路径（如 `value`、`default`），自定名称写进布局说明。 | — | [storage](../backend/soft/storage.md) |
| S12 | 应该 | 没有实际冲突时用短路径，不预先增加 `value`、`default`。 | — | [storage](../backend/soft/storage.md) |
| S13 | 应该 | 自定义 NBT 按层级嵌套，不用平铺键。 | 3 | [NBT](../frontend/nbt.md) |
| S14 | 应该 | 多实体对象中，乘客的 tag 按根实体的子字段命名，如 `demo.vehicle.seat`。 | — | [多实体对象](../frontend/entity-tags.md#多实体对象) |
| S15 | 应该 | 前置类工具包除了接口承诺的操作，不改变玩家的普通实体、方块和物品；工作实体、寄存器方块、常加载区块写明范围和清理责任。 | — | [世界资源](../general/runtime.md) |
| S16 | 应该 | 回调期间可读的数据放在提供它们的字段的 `<module>:io <class>` 或假玩家接口位置，并说明含义和有效期。 | 2 | [回调变量](../backend/hard/contracts.md#回调中的变量) |
| S17 | 必须 | 封装接口的默认输入模板保存在 `<module>:stat` 中。 | — | [封装接口](../backend/hard/functions.md#封装接口)、[stat](../backend/soft/storage.md#stat) |
| S18 | 可以 | storage 接口使用同一个键接收输入并返回输出；在头文档中说明输出会覆盖哪些输入。 | — | [io](../backend/soft/storage.md#io) |
| S19 | 必须 | 每个调用栈都是复合标签列表，通常存放在 `<module>:ins <class>`。路径冲突时按 S11 分开存放。入栈时在末尾追加一项，返回前恢复所需数据并移除本次调用的项，提前退出也要清理。 | — | [ins](../backend/soft/storage.md#ins) |
| S20 | 必须 | `ins` 的单次调用项可以保存本次调用的数据；调用栈和静态数据仍分别保存在模块的 `ins`、`stat` 中，不嵌入调用项。 | — | [ins](../backend/soft/storage.md#ins) |
| S21 | 应该 | 需要修改 `stat` 中的数据时，先复制到 `data` 或 `temp`，再修改副本。 | — | [stat](../backend/soft/storage.md#stat) |
| S22 | 必须 | 实体分数的记分板名写成 `<module>.<class>.<项>`；保存字段自身的值时，写成 `<module>.<class>`。 | — | [实体分数](../frontend/entity-scores.md#实体分数) |
| S23 | 应该 | 队伍名写成 `<module>.<class>.<名称>`，分组较少时可以省略类名；bossbar ID 写成 `<module>:<class>/<名称>`。 | — | [队伍和 bossbar](../frontend/team-bossbar.md) |
| S24 | 必须 | 模块记分板中的数字常量按只读数据使用。 | — | [常量](../backend/soft/scoreboard.md#常量) |
| S25 | 应该 | 多实体对象由根字段的 `__del__` 删除整组对象；子字段的 `__del__` 只删除对应部分。 | — | [多实体对象](../frontend/entity-tags.md#多实体对象) |

## V · 变量与调用边界

| 编号 | 用语 | 规则 | 检测 | 讲解 |
| --- | --- | --- | --- | --- |
| V1 | 应该 | 字段 `xx` 的接口变量 `yy` 命名为 `xx.yy`；字段自身的值直接用字段名。 | — | [假玩家分数](../backend/soft/scoreboard.md) |
| V2 | 必须 | 类内变量写成 `<class>.__<name>`，只供本字段的方法及其中间过程直接使用；子类通过父类方法使用。 | 2 | [假玩家分数](../backend/soft/scoreboard.md) |
| V3 | 必须 | 跨 tick 保存的后台假玩家分数写成 `<class>.__<name>__`；没有字段归属的写成 `__<name>__`。只约束假玩家分数。 | — | [假玩家分数](../backend/soft/scoreboard.md) |
| V4 | 必须 | `#` 开头且不是数字常量的假名是临时变量，不得用于跨方法共享值。 | 1 | [假玩家分数](../backend/soft/scoreboard.md) |
| V5 | 必须 | 一个模块的假玩家变量和常量放在与命名空间同名的记分板上；`frank.txt` 声明的 `const`、`trigger`、`extern` 除外。 | 2 | [假玩家分数](../backend/soft/scoreboard.md) |
| V6 | 必须 | 在模块同名记分板上，数字常量的假名就是它的数值，可带 `#`。 | 2 | [假玩家分数](../backend/soft/scoreboard.md) |
| V7 | 必须 | 调用其他方法后，调用前的 `#a` 类临时分数和 `<module>:temp <class>` 中的数据失效；同类私有方法和本方法的中间过程除外；`##a` 调用任意函数后失效。读取数值提供器不使临时变量失效。 | 1 | [函数](../backend/hard/functions.md)、[数值提供器](../backend/hard/resources.md#数值提供器number-provider) |
| V8 | 必须 | 跨方法输入用接口变量传递；不把调用者的 `#a`、`##a` 当作输入。 | — | [函数](../backend/hard/functions.md) |
| V9 | 应该 | 方法之间优先通过接口文档写明的数据传值。 | — | [函数](../backend/hard/functions.md) |
| V10 | 应该 | 递归或嵌套调用复用同一组变量时，用本类的 `ins` 栈分别保存每次调用的数据。 | — | [ins](../backend/soft/storage.md#ins) |
| V11 | 不应 | 私有方法意外改写接口变量或长期数据；约定内的修改写进说明或 `@side_effect`。 | — | [函数](../backend/hard/functions.md) |
| V12 | 必须 | 同类私有方法返回前，保留调用者仍需使用的 `#` 临时分数和 `temp` 数据；发生改写时，先保存原值，返回前恢复。内部调用其他普通方法时，也要保留这些值。 | — | [私有方法](../backend/hard/functions.md#注意私有方法的副作用)、[temp](../backend/soft/storage.md#temp) |
| V13 | 不应 | 私有方法调用普通方法。 | — | [函数](../backend/hard/functions.md) |
| V14 | 必须 | 除已标记为跨 tick 保存的变量外，后台假玩家的临时变量、强制临时变量、接口变量、类内变量和通用变量均不可跨 tick 使用。跨 tick 变量和常量保留；前台数据按用途保存。 | — | [假玩家分数](../backend/soft/scoreboard.md) |
| V15 | 必须 | 回调变量按普通方法的输入使用，默认只读；只有提供回调的方法在接口说明中允许时，回调才可以修改它。 | — | [回调变量的有效期](../backend/hard/contracts.md#回调变量的有效期) |
| V16 | 必须 | 回调命令结束后，回调变量默认失效，不得继续读取；提供回调的方法同时将其定义为输出时，按输出约定使用。 | — | [回调变量的有效期](../backend/hard/contracts.md#回调变量的有效期) |
| V17 | 应该 | 私有方法的临时计算优先使用 `##` 变量，减少对调用者 `#` 临时变量的修改。 | — | [私有方法](../backend/hard/functions.md#注意私有方法的副作用) |
| V18 | 应该 | 私有方法的副作用在头文档中写清楚，包括内部调用产生的改动。 | — | [私有方法](../backend/hard/functions.md#注意私有方法的副作用) |
| V19 | 不得 | 继续读取已失效的临时值；重新赋值或从保存位置恢复后，才可以读取。 | — | [临时变量](../backend/soft/scoreboard.md#临时变量)、[协作](../general/collaboration.md#临时数据不过-tick) |
| V20 | 必须 | 临时实体 tag 不得跨方法使用，须在本次方法结束前，由添加它的方法或其中间过程移除；附魔、进度按同一资源对应的魔法方法及其中间过程判断归属。 | — | [临时 tag](../frontend/entity-tags.md#临时-tag) |

## D · 头文档

| 编号 | 用语 | 规则 | 检测 | 讲解 |
| --- | --- | --- | --- | --- |
| D1 | 必须 | 作为接口供人调用的函数要有头文档。 | — | [头文档](../frank/header/README.md) |
| D2 | 必须 | 头文档以 `#> ` 开头，后面的函数名可省略。 | 1 | [头文档](../frank/header/README.md) |
| D3 | 必须 | 头文档每行以 `#` 开头，文档内空行写成单独的 `#`；真正的空行或命令行结束头文档。 | 1 | [头文档](../frank/header/README.md) |
| D4 | 必须 | 每个标签下有内容，只有空格或 `#` 不算。 | 2 | [头文档](../frank/header/README.md) |
| D5 | 应该 | 文档写到够用即可。 | — | [头文档](../frank/header/README.md) |
| D6 | 必须 | `@usage` 填写可直接运行的 mcfunction 命令。 | 1 | [头文档](../frank/header/README.md) |
| D7 | 必须 | 输入默认只读；会修改输入时在文档中说明。 | — | [头文档](../frank/header/README.md) |
| D8 | 应该 | 对外接口按需说明数据结构、执行条件、返回结果和重要副作用。 | — | [头文档](../frank/header/README.md) |
| D9 | 应该 | `@input`、`@output`、`@limitation` 中的伪代码优先用 frank。 | — | [头文档](../frank/header/README.md) |
| D10 | 必须 | 数据位置在 `@input`、`@limitation` 中读调用前的值，在 `@output`、`@side_effect` 中读调用后的值。名称保留定义时的值，先定义后使用，同一片段中只定义一次。 | — | [头文档](../frank/header/README.md) |
| D11 | 应该 | 返回值用 `return(...)` 写在 `@output` 中。 | 3 | [返回值](../backend/hard/contracts.md#返回值) |
| D12 | 必须 | 写了 `return(int)`、`return(bool)` 的函数，所有正常出口都返回对应类型的值。 | 2 | [返回值](../backend/hard/contracts.md#返回值) |
| D13 | 必须 | 宏参数写在 `@input` 中，形如 `macro(a, b)`，参数名用小写蛇形。 | 3 | [宏](../backend/hard/contracts.md#宏) |
| D14 | 必须 | 函数内部用宏拼出命令时，在 `@output` 或 `@side_effect` 中用 frank 写明宏影响的范围。 | 3 | [宏](../backend/hard/contracts.md#宏) |
| D15 | 必须 | 接口要求或改变回调的执行上下文时，在 `@side_effect` 中用 `context(...)` 写明。 | 3 | [执行上下文](../backend/hard/contracts.md#执行上下文) |
| D16 | 应该 | 必填宏参数直接传入，可选参数放进 `with`。 | 3 | [宏](../backend/hard/contracts.md#宏) |
| D17 | 可以 | 省略头文档正文，或按需选用、调整文档标签的顺序，也可以添加自定义标签；写出的标签仍须符合 D4。 | — | [文档标签](../frank/header/README.md#文档标签)、[写多少](../frank/header/README.md#写多少) |
| D18 | 应该 | 头文档在 `#` 后首级缩进 3 个空格，每深一级增加 4 个空格。 | — | [头文档](../frank/header/README.md#头文档) |
| D19 | 不得 | 对声明为 `return(void)` 的接口，用 `execute store result` 读取返回值。 | — | [返回值](../backend/hard/contracts.md#返回值) |
| D20 | 必须 | 布尔返回约定用 `return 1` 表示成立，用 `return fail` 表示不成立；调用方用成败标志读取。整数接口失败时用 `return fail`，调用方同时读取成败标志以区分失败和正常返回 `0`。 | — | [返回值](../backend/hard/contracts.md#返回值) |

## F · frank.txt 配置

配置指令和参数的完整语法见[指令与调用参考](../frank/syntax.md#franktxt)。

| 编号 | 用语 | 规则 | 检测 | 讲解 |
| --- | --- | --- | --- | --- |
| F1 | 必须 | `frank.txt` 放在包根目录，每行写一条声明；以 `#` 开头的行作为注释。 | — | [配置文件](../frank/config/README.md#基本结构) |
| F2 | 必须 | `import` 导入完整配置；当前文件的设置优先于导入值，多份导入的同项设置以后写的为准，接口规则合并。 | — | [import](../frank/syntax.md#import) |
| F3 | 必须 | `import` 和 `api use` 的文件路径相对写下指令的文件；配置和接口规则文件使用 `.txt`，匹配到的文件按相对路径升序处理。 | — | [import](../frank/syntax.md#import)、[api use](../frank/syntax.md#api-use) |
| F4 | 必须 | 路径中的 `*` 只匹配单层名称，`**` 匹配零层或多层目录；中间的 `re(...)` 只筛选直接子目录的名称，末尾的 `re(...)` 递归查找文件并匹配文件名。 | — | [路径模式](../frank/syntax.md#路径模式) |
| F5 | 必须 | `re(...)` 使用 JavaScript 正则语法，对声明指定的名称作完整匹配；正则内部的分组、空格和 `#` 作为正则内容读取。 | — | [re](../frank/syntax.md#re) |
| F6 | 可以 | 用 `api use` 引入内置 `tag`、`api`、`underscore` 方案或 `.txt` 接口规则文件；文件中沿用资源接口声明格式。 | — | [api use](../frank/syntax.md#api-use) |
| F7 | 必须 | 整段 `api use re(...)` 匹配封装入口所在文件夹，不读取规则文件；匹配路径从 `data/<命名空间>/` 下开始，以 `/` 结尾，不包含命名空间和文件名。 | — | [自定义正则](../frank/config/README.md#自定义正则匹配文件夹) |
| F8 | 必须 | 封装接口识别只处理 `.mcfunction` 和 `.json` 文件，事件标签仍按事件处理。 | — | [封装接口检查配置](../frank/config/README.md#封装接口检查配置) |
| F9 | 必须 | 补充接口声明先写资源类型目录名，再写资源 ID；标签类型写成 `tags/<类型>`，ID 不加 `#`。这些声明用于接口识别，公开接口仍在包文档中说明。 | — | [补充接口声明](../frank/config/README.md#补充接口声明) |
| F10 | 必须 | `level` 取 `0`、`1`、`2` 或 `3`，默认是 `2`；0 级对违反“必须／不得”或偏离“应该／不应”的情况仅提供建议，1–3 级逐级增加检查要求。调用工具时可以用命令参数覆盖。 | — | [检查等级](../frank/config/README.md#检查等级)、[level](../frank/syntax.md#level) |
| F11 | 必须 | `forceload` 声明使用区块整数坐标；`world_entity` 和 `forceload` 只登记世界资源，实际创建和加载由数据包完成。 | — | [forceload](../frank/syntax.md#forceload) |
| F12 | 可以 | 用 `temp_tag <名称>` 或 `temp_tag re(<正则>)` 声明临时实体 tag，匹配完整 tag 名；移除 tag 的命令由数据包编写。 | — | [temp_tag](../frank/syntax.md#temp_tag) |

## E · frank 表达式与形式化检查

形式化检查按需启用。以下条文约定表达式的含义和检查方式。

| 编号 | 用语 | 规则 | 检测 | 讲解 |
| --- | --- | --- | --- | --- |
| E1 | 必须 | 自动识别按完整逻辑行解析，括号内的多行作为一个整体；解析失败时保留为说明，记录未参与检查，疑似表达式笔误时提示位置。 | — | [自动识别](../frank/header/checking.md#自动识别) |
| E2 | 必须 | 明确要求按表达式检查时，解析失败报告表达式错误；解析成功后的名称或类型错误也按表达式错误报告。 | — | [明确检查](../frank/header/checking.md#明确检查)、[自动识别](../frank/header/checking.md#自动识别) |
| E3 | 必须 | `and`、`or`、`not` 只接受布尔条件；同一片段中分行书写的多个布尔条件表示全部成立。名称定义和单独列出的数据位置不算布尔条件。 | — | [逻辑条件](../frank/header/expressions.md#逻辑条件) |
| E4 | 必须 | `int`、`real` 按精确数学值计算和比较；Python、NumPy 类型使用各自的精度和运算规则。无名称冲突时，NumPy 类型可省略 `np.`。 | — | [内置类型](../frank/header/types.md#内置类型)、[数值运算](../frank/header/expressions.md#数值运算) |
| E5 | 必须 | `minecraft_int` 每一步按目标版本的记分板整数机制计算，包括除法、取模、取整、溢出和失败；其他 `minecraft_*` 按对应游戏操作处理。 | — | [数值运算](../frank/header/expressions.md#数值运算) |
| E6 | 必须 | `minecraft_*` 声明核对实际 NBT 标签类型，不进行类型转换；省略类型按 `any` 处理，已知类型不支持的运算仍报告错误。 | — | [类型声明](../frank/header/types.md#类型声明)、[内置类型](../frank/header/types.md#内置类型) |
| E7 | 必须 | 自定义类型名在同一环境中唯一，不覆盖内置类型及其别名；检查函数接收一个值并返回 Python `bool`，定义、调用或返回类型错误时报告检查函数错误。 | — | [自定义类型](../frank/header/types.md#自定义类型)、[Python 检查函数](../frank/header/types.md#python-检查函数) |
| E8 | 必须 | 缺少状态、规则、依赖或工具支持时，报告未检查并说明原因；缺失值不能当作 `0`，未知条件不能当作成立或不成立。 | — | [条件与未知结果](../frank/header/checking.md#条件与未知结果) |
| E9 | 必须 | 未知条件参与运算时，`and` 有不成立项就不成立，`or` 有成立项就成立，`not` 保留未知；整条条件仍未知时报告未检查。已能确定的语法和类型错误仍要报告。 | — | [条件与未知结果](../frank/header/checking.md#条件与未知结果) |
| E10 | 必须 | 分别报告表达式是否有效和条件是否成立；诊断写明标签（如有）、行列、问题和原因，部分完成时列出未检查的内容。 | — | [结果与诊断](../frank/header/checking.md#结果与诊断) |
