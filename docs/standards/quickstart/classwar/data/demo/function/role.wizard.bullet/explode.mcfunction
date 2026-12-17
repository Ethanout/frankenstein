#> demo:role.wizard.bullet/explode
#   爆炸对三格内的实体造成 6 点魔法伤害，跳过 marker 和带 smithed.strict 的实体。

particle minecraft:explosion_emitter ~ ~ ~
playsound minecraft:entity.generic.explode master @a[distance=..32] ~ ~ ~ 1 1
execute as @e[distance=..3,type=!minecraft:marker,tag=!smithed.strict] run damage @s 6 minecraft:magic
function demo:role.wizard.bullet/__del__
