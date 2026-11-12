#> demo:role.wizard/shoot
#   从法师眼前发射一个子弹，方向与视线相同。
# @usage
#   execute as @s at @s run function demo:role.wizard/shoot

execute if entity @s[type=minecraft:player,tag=demo.role.wizard] anchored eyes positioned ^ ^ ^1 run function demo:role.wizard.bullet/__new__
