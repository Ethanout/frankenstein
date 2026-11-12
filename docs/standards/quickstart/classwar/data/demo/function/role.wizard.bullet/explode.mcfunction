#> demo:role.wizard.bullet/explode
#   播放爆炸效果，对三格内的实体造成 6 点魔法伤害，再删除子弹。

particle minecraft:explosion_emitter ~ ~ ~
playsound minecraft:entity.generic.explode master @a[distance=..32] ~ ~ ~ 1 1
execute as @e[distance=..3,type=!minecraft:marker] run damage @s 6 minecraft:magic
function demo:role.wizard.bullet/__del__
