"""Development-only oracle. Input is a controlled fixture, never an editor document."""

import json
import sys
from importlib.metadata import version
from importlib.resources import files

from beet import Function
from bolt import Runtime
from mecha import CommandTree, CompilationUnit, Mecha, delegate
from mecha.contrib.nesting import parse_nested_root


def probe(request):
    compiler = Mecha(version=request.get("target", "1.21"), multiline=True)
    description = files("mecha.resources").joinpath("nesting.json").read_text()
    read_tree = getattr(CommandTree, "model_validate_json", None) or CommandTree.parse_raw
    compiler.spec.add_commands(read_tree(description))
    compiler.spec.parsers["nested_root"] = parse_nested_root
    compiler.spec.parsers["command:argument:mecha:nested_root"] = delegate("nested_root")
    runtime = Runtime(compiler)
    if request.get("expressions"):
        from bolt import InterpolationParser
        from bolt_expressions.contrib.commands import update_tree
        compiler.spec.parsers["command:argument:bolt_expressions:source"] = InterpolationParser("source")
        update_tree(compiler.spec)
    function = Function(request["source"])
    compiler.database[function] = CompilationUnit(resource_location="probe:main")
    compiler.database.current = function
    ast = compiler.parse(function, resource_location="probe:main")
    nodes = list(ast.walk())
    def utf16(position):
        return len(request["source"][:position].encode("utf-16-le")) // 2
    result = {"accepted": True, "nodes": len(nodes),
              "interpolations": [{"converter": node.converter,
                                  "start": utf16(node.location.pos),
                                  "end": utf16(node.end_location.pos)}
                                 for node in nodes if type(node).__name__ == "AstInterpolation"]}
    if request.get("compile"):
        compiled = compiler.compile(function, resource_location="probe:main")
        result["output"] = compiled.text
    result["modules"] = len(runtime.modules.registry)
    return result


if __name__ == "__main__":
    try:
        response = probe(json.load(sys.stdin))
    except Exception as error:
        response = {"accepted": False, "error": f"{type(error).__name__}: {error}"}
    response["packages"] = {name: version(name) for name in ("beet", "mecha", "bolt")}
    print(json.dumps(response))
