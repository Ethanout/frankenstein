"""Explicit concrete checks. This interpreter is a process boundary, not a sandbox."""
import ast
import builtins
import contextlib
import importlib.metadata
import json
import operator
import sys
import textwrap


def main():
    import numpy as np
    import nbtlib

    environment = {"__builtins__": builtins, "np": np, "nbtlib": nbtlib}
    objects = {}
    checkers = {}
    operations = {"+": operator.add, "-": operator.sub, "*": operator.mul,
                  "/": operator.truediv, "//": operator.floordiv, "%": operator.mod,
                  "==": operator.eq, "!=": operator.ne, "<": operator.lt, "<=": operator.le,
                  ">": operator.gt, ">=": operator.ge, "neg": operator.neg,
                  "pos": operator.pos, "abs": abs, "not": operator.not_, "!": operator.not_}

    def encode(value):
        reference = str(len(objects))
        objects[reference] = value
        result = {"type": type(value).__name__, "pythonRef": reference}
        if isinstance(value, nbtlib.Base):
            result["tag"] = {"ByteArray": "byte_array", "IntArray": "int_array", "LongArray": "long_array"}.get(type(value).__name__, type(value).__name__.lower())
            result["type"] = "minecraft_" + result["tag"]
        if isinstance(value, (bool, np.bool_)):
            result["type"] = "bool"
            result["boolean"] = bool(value)
        elif isinstance(value, (int, np.integer)):
            result["integer"] = str(int(value))
        elif isinstance(value, str):
            result["string"] = str(value)
        return result

    def decode(value):
        if "pythonRef" in value:
            return objects[value["pythonRef"]]
        if "integer" in value:
            return int(value["integer"])
        if "decimal" in value:
            return float(value["decimal"])
        if "boolean" in value:
            return value["boolean"]
        if "string" in value:
            return value["string"]
        raise ValueError("No concrete value supplied")

    def expression(call, body):
        body = textwrap.dedent(body).strip()
        if call != "py_def":
            return eval(compile(body, "<frank py>", "eval"), environment)
        tree = ast.parse(body, "<frank py_def>", "exec")
        if not tree.body or not isinstance(tree.body[-1], ast.Expr):
            raise ValueError("py_def must end with the returned function expression")
        result = tree.body.pop()
        exec(compile(tree, "<frank py_def>", "exec"), environment)
        return eval(compile(ast.Expression(result.value), "<frank py_def>", "eval"), environment)

    def request(message):
        action = message["action"]
        if action == "environment":
            return {"python": sys.version.split()[0], "numpy": np.__version__,
                    "nbtlib": importlib.metadata.version("nbtlib"),
                    "names": ["Python builtins", "np", "nbtlib"]}
        if action == "read":
            return encode(nbtlib.parse_nbt(message["snbt"]) if "snbt" in message else int(message["score"]))
        if action == "evaluate":
            return encode(expression(message["call"], message["body"]))
        if action == "register":
            value = objects[message["reference"]]
            if not callable(value):
                raise TypeError("Custom type checker must be callable")
            checkers[message["name"]] = value
            return True
        if action == "check":
            result = checkers[message["name"]](decode(message["value"]))
            if type(result) is not bool:
                raise TypeError("Custom type checker must return Python bool")
            return result
        if action == "operate":
            return encode(operations[message["operator"]](*map(decode, message["values"])))
        raise ValueError("Unknown check action")

    for line in sys.stdin:
        try:
            with contextlib.redirect_stdout(sys.stderr):
                result = {"value": request(json.loads(line))}
        except Exception as error:
            result = {"error": type(error).__name__ + ": " + str(error)}
        print(json.dumps(result, ensure_ascii=True), flush=True)


if __name__ == "__main__":
    main()
