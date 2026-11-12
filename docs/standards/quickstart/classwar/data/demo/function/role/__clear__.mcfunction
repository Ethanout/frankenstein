#> demo:role/__clear__
#   清除执行者当前的角色身份。
# @usage
#   function demo:role/__clear__

# 也可以使用 @s demo.role 记分板来标识角色，方便统一移除
# scoreboard players set @s demo.role -1

execute if entity @s[tag=demo.role.knight] run function demo:role.knight/__clear__
execute if entity @s[tag=demo.role.basaker] run function demo:role.basaker/__clear__
execute if entity @s[tag=demo.role.wizard] run function demo:role.wizard/__clear__
tag @s remove demo.role

