#> demo:__tick__
#   计算本 tick 的计时值，再运行角色逻辑。

execute store result score time demo run time query gametime
scoreboard players operation 20time demo = time demo
scoreboard players operation 20time demo %= 20 demo
function demo:role/__tick__
