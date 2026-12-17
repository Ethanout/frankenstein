#> demo:role.wizard.bullet/__etick__
#   子弹每 tick 前进半格，第 40 tick 在当前位置爆炸。

particle minecraft:end_rod ~ ~ ~ 0 0 0 0 1 force
scoreboard players add @s demo.role.wizard.bullet.age 1
execute if score @s demo.role.wizard.bullet.age matches 40.. run return run function demo:role.wizard.bullet/explode

# 最后再移动，避免后续命令仍在移动前的位置执行。
tp @s ^ ^ ^0.5
