#> demo:role.wizard.bullet/__new__/init
#   给新建的 marker 添加身份、朝向和年龄。

# 使用临时 tag 创建时，在初始化中移除它。
# tag @s remove demo.init

tag @s add demo
tag @s add demo.role
tag @s add demo.role.wizard
tag @s add demo.role.wizard.bullet
tag @s add smithed.entity
tag @s add smithed.strict
tp @s ~ ~ ~ ~ ~
scoreboard players set @s demo.role.wizard.bullet.age 0
