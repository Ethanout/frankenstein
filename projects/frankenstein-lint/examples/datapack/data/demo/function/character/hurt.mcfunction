#> demo:character/hurt
#   从执行者生命值扣除伤害；执行者需已有 demo.character.health 分数。
# @input
#   minecraft_int damage = storage(demo:io character.damage)
# @limitation
#   damage >= 0
# @output
#   score(@s demo.character.health)
#   return(bool)
# @usage
#   data modify storage demo:io character.damage set value 3
#   execute as @p run function demo:character/hurt

execute store result score #damage demo run data get storage demo:io character.damage 1
scoreboard players operation @s demo.character.health -= #damage demo
return 1
