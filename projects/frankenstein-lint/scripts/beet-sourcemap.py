"""Bounded AST provenance for the explicitly requested compiler process.

Hooks record object identity at parse time and actual serializer output, never search
generated text for a matching source line. Unknown plugin transformations stay unmapped.
"""

import contextlib
import hashlib
import heapq
import inspect
import sys
from pathlib import Path


def utf16(text):
    return len(text.encode("utf-16-le")) // 2


class CompilerSourceMaps:
    def __init__(self, root):
        self.root = Path(root).resolve()
        self.nodes = {}
        self.files = {}
        self.serialized = {}
        self.documents = {}
        self.events = None
        self.visits = 0

    def document(self, filename, parsed_text):
        if not filename:
            return None
        path = Path(filename).resolve()
        try:
            raw = path.read_bytes().decode("utf-8")
        except (OSError, UnicodeError):
            return None
        if raw != parsed_text and raw.replace("\r\n", "\n").replace("\r", "\n") != parsed_text:
            return None
        key = str(path)
        if key not in self.documents:
            offsets = [0]
            pos = 0
            length = 0
            for char in parsed_text:
                if char == "\n" and raw[pos:pos + 2] == "\r\n":
                    pos += 2
                    length += 2
                else:
                    pos += 1
                    length += utf16(char)
                offsets.append(length)
            self.documents[key] = (raw, offsets, hashlib.sha256(raw.encode("utf-8")).hexdigest())
        raw, offsets, digest = self.documents[key]
        return key, offsets, digest

    def register(self, ast, filename, text):
        document = self.document(filename, text)
        if document is None:
            return
        key, offsets, digest = document
        for node in ast.walk():
            self.visits += 1
            if self.visits > 200000:
                return
            start, end = node.location.pos, node.end_location.pos
            if not node.location.unknown and not node.end_location.unknown and 0 <= start <= end < len(offsets):
                self.nodes.setdefault(id(node), (node, [{"path": key, "sha256": digest,
                    "range": {"start": offsets[start], "end": offsets[end]}}], True))

    def origins(self, node):
        entry = self.nodes.get(id(node))
        if entry is not None and entry[0] is node:
            return entry[1]
        return []

    def project_frames(self):
        origins = []
        frame = inspect.currentframe()
        try:
            for _ in range(64):
                frame = frame.f_back if frame else None
                if frame is None:
                    break
                path = Path(frame.f_code.co_filename).resolve()
                if not path.is_relative_to(self.root) or path.suffix != ".py":
                    continue
                try:
                    raw = path.read_bytes().decode("utf-8")
                except (OSError, UnicodeError):
                    continue
                lines = raw.splitlines(keepends=True)
                line = frame.f_lineno - 1
                if 0 <= line < len(lines):
                    start = utf16("".join(lines[:line]))
                    origin = {"path": str(path), "sha256": hashlib.sha256(raw.encode("utf-8")).hexdigest(),
                              "range": {"start": start, "end": start + utf16(lines[line].rstrip("\r\n"))}}
                    if origin not in origins:
                        origins.append(origin)
                if len(origins) >= 16:
                    break
        finally:
            del frame
        return origins

    def file_origins(self, source):
        for _ in range(16):
            entry = self.files.get(id(source))
            if entry is not None and entry[0] is source:
                return entry[1]
            source = getattr(source, "original", None)
            if source is None:
                break
        return []

    @contextlib.contextmanager
    def install(self):
        from mecha import Mecha, AstNode, AstRoot
        from mecha.serialize import Serializer
        from beet import Function
        import dataclasses
        from bolt import helpers

        parse, serialize, invoke = Mecha.parse, Serializer.__call__, Serializer.invoke
        helper_factory = helpers.get_bolt_helpers
        # Runtime imports the factory directly; retain and restore both entry points.
        import bolt.runtime as runtime_module
        runtime_factory = runtime_module.get_bolt_helpers
        owner = self
        original_replace = dataclasses.replace
        restored_replaces = []

        def tracked_replace(node, **changes):
            updated = original_replace(node, **changes)
            if isinstance(node, AstNode) and len(owner.nodes) < 200000:
                origins = list(owner.origins(node))
                for value in changes.values():
                    values = [value] if isinstance(value, AstNode) else value if isinstance(value, (tuple, list)) else []
                    for child in values:
                        for origin in owner.origins(child):
                            if origin not in origins and len(origins) < 100:
                                origins.append(origin)
                if origins:
                    owner.nodes[id(updated)] = (updated, origins, False)
            return updated

        # These references all point to the standard dataclass clone operation.
        # Instrument only this isolated build, including compiler modules loaded later.
        for module in list(sys.modules.values()):
            name = getattr(module, "__name__", "")
            if name == "dataclasses" or name.startswith(("mecha.", "bolt.", "bolt_expressions.")):
                if getattr(module, "replace", None) is original_replace:
                    restored_replaces.append(module)
                    module.replace = tracked_replace

        function_methods = {}
        for method in ("__init__", "append", "prepend"):
            original = getattr(Function, method)
            function_methods[method] = original

            def trace_function(file, *args, _method=original, **kwargs):
                origins = owner.project_frames()
                result = _method(file, *args, **kwargs)
                if origins and len(owner.files) < 20000:
                    merged = list(owner.file_origins(file))
                    for origin in origins:
                        if origin not in merged and len(merged) < 100:
                            merged.append(origin)
                    owner.files[id(file)] = (file, merged)
                return result

            setattr(Function, method, trace_function)

        def tracked_parse(compiler, source, *args, **kwargs):
            ast = parse(compiler, source, *args, **kwargs)
            if isinstance(ast, AstNode):
                filename = getattr(source, "source_path", None) or kwargs.get("filename")
                text = getattr(source, "text", None)
                if filename and isinstance(text, str):
                    owner.register(ast, filename, text)
                else:
                    origins = owner.file_origins(source)
                    if origins:
                        for node in ast.walk():
                            if len(owner.nodes) >= 200000:
                                break
                            owner.nodes.setdefault(id(node), (node, origins, False))
            return ast

        def factory():
            result = helper_factory()
            result["replace"] = tracked_replace
            macro_call = result["macro_call"]

            def trace_macro(*args, **kwargs):
                commands = macro_call(*args, **kwargs)
                origins = []
                for argument in args:
                    for node in argument if isinstance(argument, (list, tuple)) else [argument]:
                        for origin in owner.origins(node):
                            if origin not in origins and len(origins) < 100:
                                origins.append(origin)
                if origins:
                    for command in commands:
                        merged = list(owner.origins(command))
                        merged.extend(origin for origin in origins if origin not in merged)
                        if len(owner.nodes) < 200000:
                            owner.nodes[id(command)] = (command, merged[:100], False)
                return commands

            result["macro_call"] = trace_macro
            return result

        def tracked_invoke(serializer, node, output, *args, **kwargs):
            start = len(output)
            depth = len(serializer.stack)
            result = invoke(serializer, node, output, *args, **kwargs)
            if owner.events is not None and len(owner.events) < 200000:
                origins = owner.origins(node)
                if origins and not isinstance(node, AstRoot):
                    entry = owner.nodes[id(node)]
                    owner.events.append((start, len(output), depth, origins, entry[2]))
            return result

        def tracked_serialize(serializer, node, **kwargs):
            previous = owner.events
            events = []
            owner.events = events
            captured = []
            # The root invocation owns the exact output list used by the serializer.
            original_invoke = serializer.invoke

            def capture(current, output, *args, **options):
                if not captured:
                    captured.append(output)
                return original_invoke(current, output, *args, **options)

            serializer.invoke = capture
            try:
                text = serialize(serializer, node, **kwargs)
                if captured and len(owner.serialized) < 20000:
                    database = serializer.database
                    unit = database.get(database.current)
                    if unit is not None and unit.ast is node:
                        file = database.current
                        owner.serialized[id(file)] = (file, text, owner.segments(text, captured[0], events))
                return text
            finally:
                serializer.invoke = original_invoke
                owner.events = previous

        Mecha.parse, Serializer.__call__, Serializer.invoke = tracked_parse, tracked_serialize, tracked_invoke
        helpers.get_bolt_helpers = runtime_module.get_bolt_helpers = factory
        try:
            yield self
        finally:
            Mecha.parse, Serializer.__call__, Serializer.invoke = parse, serialize, invoke
            helpers.get_bolt_helpers, runtime_module.get_bolt_helpers = helper_factory, runtime_factory
            for module in restored_replaces:
                module.replace = original_replace
            for method, original in function_methods.items():
                setattr(Function, method, original)

    def segments(self, text, chunks, events):
        offsets = [0]
        for chunk in chunks:
            offsets.append(offsets[-1] + utf16(chunk))
        if offsets[-1] != utf16(text):
            return []
        intervals = [(offsets[start], offsets[end], depth, sources, direct)
                     for start, end, depth, sources, direct in events if end > start]
        boundaries = sorted({point for start, end, *_ in intervals for point in (start, end)})
        result = []
        pending = sorted(enumerate(intervals), key=lambda item: item[1][0])
        active = []
        cursor = 0
        encoded = text.encode("utf-16-le")
        for start, end in zip(boundaries, boundaries[1:]):
            while cursor < len(pending) and pending[cursor][1][0] <= start:
                index, interval = pending[cursor]
                heapq.heappush(active, (-interval[2], index))
                cursor += 1
            while active and intervals[active[0][1]][1] <= start:
                heapq.heappop(active)
            if not active:
                continue
            left, right, _, sources, direct = intervals[active[0][1]]
            precision = "approximate"
            if direct and len(sources) == 1:
                origin = sources[0]
                raw = self.documents[origin["path"]][0].encode("utf-16-le")
                source_text = raw[origin["range"]["start"] * 2:origin["range"]["end"] * 2]
                if source_text == encoded[left * 2:right * 2]:
                    precision = "exact"
                    sources = [{**origin, "range": {"start": origin["range"]["start"] + start - left,
                        "end": origin["range"]["start"] + end - left}}]
            result.append({"generated": {"start": start, "end": end}, "precision": precision, "sources": sources})
        return result

    def for_resource(self, item):
        # Mecha stores the final AST on its database, not on the Beet file itself.
        entry = self.serialized.get(id(item))
        if entry is not None and entry[0] is item and item.text == entry[1]:
            return entry[2]
        return []
