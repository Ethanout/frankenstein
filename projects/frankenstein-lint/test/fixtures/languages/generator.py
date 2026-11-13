"""Handwritten Beet fixture. Static inspection must never execute this module."""
from beet import Context, Function


def beet_default(ctx: Context):
    ctx.data.functions["demo:counter/step"] = Function(
        ["scoreboard players add counter.value demo 1"]
    )
