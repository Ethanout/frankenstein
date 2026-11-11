"""Read resolved configuration through Beet's public API; never run a build pipeline."""

import contextlib
import io
import json
import sys
from importlib.metadata import version
from pathlib import Path
from unittest.mock import patch


def empty_result():
    return dict(directories=[], boltRoots=[], dependencies=[], warnings=[], detected=False)


def is_within(directory, filename):
    return filename == directory or directory in filename.parents


def pyproject_uses_beet(filename):
    try:
        import tomllib
    except ImportError:
        import toml as tomllib  # Installed by Beet on older supported Python versions.
    return "beet" in tomllib.loads(filename.read_text("utf-8")).get("tool", {})


def resolve(request):
    result = empty_result()
    configs = request["configs"]
    snapshots = {str(Path(item["path"]).resolve()): item["text"]
                 for item in configs + request.get("overlays", [])}
    read_text = Path.read_text
    dependencies = set()

    def read_snapshot(filename, *args, **kwargs):
        key = str(filename.resolve())
        dependencies.add(key)
        return snapshots[key] if key in snapshots else read_text(filename, *args, **kwargs)

    with patch.object(Path, "read_text", read_snapshot):
        directories = sorted({Path(item["path"]).resolve().parent for item in configs}, key=lambda p: len(p.parts))
        # Ordinary pyproject.toml does not require Beet. Check before importing it.
        explicit = any(Path(item["path"]).name.startswith("beet.") for item in configs)
        if not explicit:
            marked = False
            for directory in directories:
                filename = directory / "pyproject.toml"
                try:
                    marked |= pyproject_uses_beet(filename)
                except Exception:
                    # A Python project's malformed TOML is outside this extension's scope.
                    if "[tool.beet" in snapshots.get(str(filename), ""):
                        raise
            if not marked:
                return result

        try:
            from beet import ProjectConfig, load_config, locate_config
        except ImportError as error:
            raise RuntimeError("This project uses Beet, but Beet cannot be imported from the selected Python environment.") from error

        result.update(detected=True, version=version("beet"))

        def collect(config):
            directory = Path(config.directory).resolve()
            if config.output:
                output = (directory / config.output).resolve()
                if is_within(output, directory):
                    result["warnings"].append(f"Beet output {output} contains the project directory; automatic exclusion skipped.")
                elif str(output) not in result["directories"]:
                    result["directories"].append(str(output))
            if any(plugin == "bolt" or plugin.startswith("bolt.") for plugin in config.require):
                result["boltRoots"].append(str(directory))
            for entry in config.pipeline:
                if isinstance(entry, ProjectConfig):
                    collect(entry)

        for directory in directories:
            if any(is_within(Path(output), directory) for output in result["directories"]):
                continue
            filename = locate_config(directory)
            if filename is None:
                continue
            if filename.name == "pyproject.toml" and not pyproject_uses_beet(filename):
                continue
            try:
                # Inheritance, overrides, broadcast and path resolution belong to Beet.
                collect(load_config(filename))
            except Exception as error:
                raise RuntimeError(f"Unable to load Beet configuration {filename}: {error}") from error
        result["dependencies"] = sorted(dependencies)
    return result


if __name__ == "__main__":
    try:
        request = json.load(sys.stdin)
        # Imported packages must not mix their logs into the JSON protocol.
        with contextlib.redirect_stdout(io.StringIO()):
            response = resolve(request)
    except Exception as error:
        response = {"error": str(error)}
    print(json.dumps(response, ensure_ascii=True))
