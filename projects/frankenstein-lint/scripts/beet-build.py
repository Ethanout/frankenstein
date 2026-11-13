"""Explicit build bridge. Runs project code only after an explicit host request."""

import contextlib
import base64
import io
import json
import sys
from importlib.metadata import PackageNotFoundError, version
from pathlib import Path, PurePosixPath

PROTOCOL = 1


class BoundedLog(io.TextIOBase):
    """Keep a bounded tail even when a project plugin writes continuously."""

    def __init__(self, limit=8192):
        self.limit = limit
        self.tail = ""

    def write(self, value):
        self.tail = (self.tail + value[-self.limit:])[-self.limit:]
        return len(value)


def environment():
    packages = {}
    for name in ("beet", "mecha", "bolt", "bolt-expressions"):
        try:
            packages[name] = version(name)
        except PackageNotFoundError:
            packages[name] = None
    return {"protocol": PROTOCOL, "python": sys.version.split()[0], "packages": packages}


def capabilities(target):
    import inspect
    from mecha import Mecha
    from beet import Project, ProjectBuilder

    if not callable(getattr(ProjectBuilder, "build", None)) or "config_path" not in inspect.signature(Project).parameters:
        raise ValueError("This Beet environment has an unsupported ProjectBuilder interface.")
    try:
        Mecha(version=target)
    except Exception as error:
        raise ValueError(f"Project Mecha cannot load exact target {target}: {error}") from error
    return {"adapter": "beet-project-builder-v1", "target": target,
            "exactTarget": True, "sourceMapping": "ast-provenance-v1"}


def collect_pack(pack, source_maps):
    files = []
    size = 0
    for name, item in pack.list_files():
        relative = PurePosixPath(name)
        if relative.is_absolute() or ".." in relative.parts:
            raise ValueError("Invalid generated resource path: " + name)
        if not name.endswith((".mcfunction", ".json", ".snbt", ".nbt")) and name != "pack.mcmeta":
            continue
        content = item.ensure_serialized()
        if isinstance(content, bytes) and name.endswith(".nbt"):
            payload = {"nbtBase64": base64.b64encode(content).decode("ascii")}
            content_size = len(content)
        elif isinstance(content, str):
            payload = {"text": content}
            content_size = len(content.encode("utf-8"))
        else:
            continue
        origin = getattr(item, "original", None)
        path = getattr(origin, "source_path", None) or getattr(item, "source_path", None)
        files.append({"path": name, **payload,
                      "origin": str(Path(path).resolve()) if path else None,
                      "mappings": source_maps.for_resource(item) if name.endswith(".mcfunction") else []})
        size += content_size
        if len(files) > 20000 or size > 32 * 1024 * 1024:
            raise ValueError("Generated resources exceed the analysis budget.")
    return files


def build(request):
    if request.get("allowProjectCode") is not True:
        raise ValueError("Project code execution requires an explicit build request.")
    from beet import Project, ProjectBuilder, locate_config
    supported = capabilities(request["target"])

    root = Path(request["root"]).resolve()
    config = Path(request["config"]).resolve() if request.get("config") else None
    # Isolated mode excludes cwd from sys.path. Explicit builds restore project imports.
    sys.path.insert(0, str(root))
    config = config or locate_config(root)
    if config is None:
        raise ValueError("No Beet project configuration found.")
    project = Project(config_path=config)
    if str(project.config.minecraft or "") != request.get("target"):
        raise ValueError("Project must explicitly declare the same Minecraft target as frank.")
    # -I deliberately excludes the script directory from imports.
    import importlib.util
    spec = importlib.util.spec_from_file_location("frank_beet_sourcemap", Path(__file__).with_name("beet-sourcemap.py"))
    source_module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(source_module)
    with source_module.CompilerSourceMaps(root).install() as source_maps:
        with ProjectBuilder(project, root=True).build() as context:
            files = collect_pack(context.data, source_maps)
            target = str(context.minecraft_version)
    return {**environment(), "target": target, "capabilities": supported, "files": files}


if __name__ == "__main__":
    try:
        request = json.load(sys.stdin)
        log = BoundedLog()
        with contextlib.redirect_stdout(log):
            if request.get("kind") == "environment":
                response = environment()
            elif request.get("kind") == "build":
                response = build(request)
            else:
                raise ValueError("Unknown bridge request kind.")
        response["log"] = log.tail
    except Exception as error:
        response = {"protocol": PROTOCOL, "error": f"{type(error).__name__}: {error}"}
    print(json.dumps(response, ensure_ascii=True))
