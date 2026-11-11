#> demo:__unload__
#   移除示例使用的记分项和 storage 数据。

scoreboard objectives remove demo
scoreboard objectives remove demo.character.health
data remove storage demo:io character
