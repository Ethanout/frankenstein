#> demo:role/__tick__
#   更新角色玩家和已发射的子弹。

# 对每个实体运行的 tick 函数，会在前面加上 e，表示 entity。
execute as @a[tag=demo.role] at @s run function demo:role/__etick__
execute as @e[type=minecraft:marker,tag=demo.role.wizard.bullet] at @s run function demo:role.wizard.bullet/__etick__
