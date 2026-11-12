#> demo:role/__etick__
#   按当前玩家的角色运行逐实体逻辑。

execute if entity @s[tag=demo.role.knight] if score 20time demo matches 0 run function demo:role.knight/__20tick0__
execute if entity @s[tag=demo.role.basaker] run function demo:role.basaker/__etick__

# 也可以用实体分数 @s demo.role 表示角色：1 为骑士，2 为狂战士。
# execute if score @s demo.role matches 1 if score 20time demo matches 0 run function demo:role.knight/__20tick0__
# execute if score @s demo.role matches 2 run function demo:role.basaker/__etick__
#
