#> demo:__load__
#   创建示例记分项；请先初始化实体的生命值再调用 hurt。

scoreboard objectives add demo dummy
scoreboard objectives add demo.character.health dummy
data modify storage demo:io character.damage set value 0
