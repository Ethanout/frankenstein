from beet import Function
from pathlib import Path

Path("executed.marker").write_text("explicit project build only")


class Lines:
    def __init__(self, prefix):
        self.prefix = prefix

    def build(self, names):
        return Function([f"say {self.prefix}{name}" for name in names])


def beet_default(ctx):
    generated = Lines("generated ").build(["first", "second"])
    generated.append("say appended")
    ctx.data.functions["demo:python"] = generated
