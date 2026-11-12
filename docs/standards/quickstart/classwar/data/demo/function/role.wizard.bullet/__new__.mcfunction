#> demo:role.wizard.bullet/__new__
#   在当前执行位置创建子弹，沿当前执行方向飞行。
# @usage
#   # @usage
#   execute at @s anchored eyes positioned ^ ^ ^1 run function demo:role.wizard.bullet/__new__

execute summon minecraft:marker run function demo:role.wizard.bullet/__new__/init
# 也可以先添加临时 tag，再选择新实体进行初始化。
# summon minecraft:marker ~ ~ ~ {Tags:["demo.init"]}
# execute as @e[tag=demo.init,limit=1] run function demo:role.wizard.bullet/__new__/init
