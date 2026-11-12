#> demo:role.knight/__set__
#   将执行者设为骑士，装备铁剑和铁甲，并立即给予一秒速度 I。
# @usage
#   function demo:role.knight/__set__

function demo:role/__set__
tag @s add demo.role.knight
# 也可以用实体分数表示角色。
# scoreboard players set @s demo.role 1

item replace entity @s weapon.mainhand with minecraft:iron_sword
item replace entity @s armor.head with minecraft:iron_helmet
item replace entity @s armor.chest with minecraft:iron_chestplate
item replace entity @s armor.legs with minecraft:iron_leggings
item replace entity @s armor.feet with minecraft:iron_boots
effect give @s minecraft:speed 1 0 true
