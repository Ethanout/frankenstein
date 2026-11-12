#> demo:role.basaker/__set__
#   将执行者设为狂战士，给予铁斧，并立即给予药水效果。
# @usage
#   function demo:role.basaker/__set__

function demo:role/__set__
tag @s add demo.role.basaker
# 也可以用实体分数表示角色。
# scoreboard players set @s demo.role 2

item replace entity @s weapon.mainhand with minecraft:iron_axe
effect give @s minecraft:strength 1 0 true
effect give @s minecraft:resistance 1 0 true