# 通用部分

本目录汇总命名、字段、目录组织、跨包协作与世界资源等基础规范。

| 页面 | 内容 | 适用层级 |
| --- | --- | --- |
| [命名基础](naming-basics.md) | 命名空间、小写蛇形命名与主包／附属包 | 命名空间隔离属于通用规范，其余属于项目规范 |
| [字段](fields.md) | 属性、字段间的从属关系、跨位置数据命名 | 项目规范 |
| [文件组织](file-organization.md) | 资源 ID 与目录文件路径的对应关系 | 项目规范 |
| [协作：接口、版本与卸载](collaboration.md) | 公开接口说明、版本升级、弃用与卸载清理 | 通用规范 |
| [世界资源、初始化与事件](runtime.md) | 世界资源占用、初始化、Lantern Load、玩家事件与玩家文本 | 通用规范（含 frankenstein 项目细则） |
| [魔法方法](magic-methods.md) | 子类覆盖、游戏触发、tick 变体与保留名称 | 项目规范 |
| [共用工作实体](world-entities.md) | frankenstein 共用工作实体 UUID、常驻坐标与清理责任 | 项目规范 |

函数头文档与 `frank.txt` 检查配置见 [frank](../frank/README.md)。
