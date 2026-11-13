package dev.frankenstein.probe;

import com.google.gson.*;
import com.mojang.brigadier.*;
import com.mojang.brigadier.context.CommandContextBuilder;
import com.mojang.brigadier.tree.CommandNode;
import com.mojang.brigadier.tree.ArgumentCommandNode;
import java.lang.reflect.*;
import java.nio.file.*;
import java.util.*;

/** Official mapped symbols select interfaces; Brigadier parse is never followed by execute. */
public class ReflectiveCommandProbe {
    private static JsonObject symbols;
    private static JsonObject argumentCases;
    private static Class<?> type(String name) throws Exception {
        var classes = symbols.getAsJsonObject("classes");
        return Class.forName(classes.has(name) ? classes.get(name).getAsString() : name);
    }
    private static Method method(Class<?> owner, String name, Object[] args) throws Exception {
        for (var cls = owner; cls != null; cls = cls.getSuperclass()) {
            var methods = symbols.getAsJsonObject("methods");
            var key = cls.getName() + ":" + name + ":" + args.length;
            var actual = methods.has(key) ? methods.get(key).getAsString() : name;
            for (var method : cls.getDeclaredMethods()) {
                if (!method.getName().equals(actual) || method.getParameterCount() != args.length) { continue; }
                boolean compatible = true;
                for (int i = 0; i < args.length; i++) {
                    if (args[i] != null && !method.getParameterTypes()[i].isInstance(args[i])) { compatible = false; }
                }
                if (compatible) { method.setAccessible(true); return method; }
            }
        }
        throw new NoSuchMethodException(owner.getName() + "." + name + "/" + args.length);
    }
    private static Object call(Object owner, String name, Object... args) throws Exception {
        var cls = owner instanceof Class<?> ? (Class<?>) owner : owner.getClass();
        return method(cls, name, args).invoke(owner instanceof Class<?> ? null : owner, args);
    }
    private static Object field(String owner, String name) throws Exception {
        var cls = type(owner);
        var fields = symbols.getAsJsonObject("fields");
        var key = cls.getName() + ":" + name;
        return cls.getField(fields.has(key) ? fields.get(key).getAsString() : name).get(null);
    }
    private static Object source(Class<?> commands) throws Exception {
        try {
            return call(commands, "createCompilationContext", field("net.minecraft.server.permissions.PermissionSet", "ALL_PERMISSIONS"));
        } catch (ClassNotFoundException | NoSuchMethodException absent) {
            var cls = type("net.minecraft.commands.CommandSourceStack");
            for (var constructor : cls.getConstructors()) {
                var types = constructor.getParameterTypes();
                if (types.length != 10 || types[4] != int.class) { continue; }
                return constructor.newInstance(field("net.minecraft.commands.CommandSource", "NULL"),
                    field("net.minecraft.world.phys.Vec3", "ZERO"), field("net.minecraft.world.phys.Vec2", "ZERO"),
                    null, 4, "frank_parse_probe", call(type("net.minecraft.network.chat.Component"), "literal", "frank_parse_probe"), null, null, null);
            }
            // The legacy source constructor has nine parameters in some releases.
            for (var constructor : cls.getConstructors()) {
                if (constructor.getParameterCount() == 9) {
                    return constructor.newInstance(field("net.minecraft.commands.CommandSource", "NULL"),
                        field("net.minecraft.world.phys.Vec3", "ZERO"), field("net.minecraft.world.phys.Vec2", "ZERO"),
                        null, 4, "frank_parse_probe", call(type("net.minecraft.network.chat.Component"), "literal", "frank_parse_probe"), null, null);
                }
            }
            throw new IllegalStateException("No supported compilation source constructor");
        }
    }
    private static void edges(JsonArray out, CommandDispatcher<Object> dispatcher, CommandNode<Object> node) {
        if (node.getRedirect() != null) {
            var edge = new JsonObject(); var from = new JsonArray(); var to = new JsonArray();
            dispatcher.getPath(node).forEach(from::add); dispatcher.getPath(node.getRedirect()).forEach(to::add);
            edge.add("from", from); edge.add("to", to); out.add(edge);
        }
        for (var child : node.getChildren()) { edges(out, dispatcher, child); }
    }
    private static void orders(JsonArray out, CommandDispatcher<Object> dispatcher, CommandNode<Object> node) {
        if (!node.getChildren().isEmpty()) {
            var entry = new JsonObject(); entry.add("path", new Gson().toJsonTree(dispatcher.getPath(node)));
            var children = new JsonArray(); node.getChildren().forEach(child -> children.add(child.getName())); entry.add("children", children); out.add(entry);
        }
        for (var child : node.getChildren()) { orders(out, dispatcher, child); }
    }
    private static void arguments(JsonArray out, CommandDispatcher<Object> dispatcher, CommandNode<Object> node) {
        if (node instanceof ArgumentCommandNode<?, ?> argument) {
            var entry = new JsonObject(); var path = new JsonArray();
            dispatcher.getPath(node).forEach(path::add); entry.add("path", path);
            entry.addProperty("class", argument.getType().getClass().getName());
            var examples = new JsonArray(); argument.getType().getExamples().forEach(examples::add); entry.add("examples", examples);
            var samples = new JsonArray();
            var inputs = new LinkedHashSet<String>(argument.getType().getExamples());
            inputs.add(""); inputs.add("<invalid>");
            var pathKey = new Gson().toJson(path);
            if (argumentCases.has(pathKey)) { argumentCases.getAsJsonArray(pathKey).forEach(input -> inputs.add(input.getAsString())); }
            for (var text : inputs) {
                var sample = new JsonObject(); sample.addProperty("input", text); var reader = new StringReader(text);
                try { argument.getType().parse(reader); sample.addProperty("accepted", !reader.canRead() && reader.getCursor() > 0); sample.addProperty("consumed", reader.getCursor()); }
                catch (Exception error) {
                    sample.addProperty("accepted", false); sample.addProperty("error", error.toString()); sample.addProperty("consumed", reader.getCursor());
                    if (error instanceof com.mojang.brigadier.exceptions.CommandSyntaxException syntax) { sample.addProperty("errorOffset", syntax.getCursor()); }
                }
                samples.add(sample);
            }
            entry.add("samples", samples); out.add(entry);
        }
        for (var child : node.getChildren()) { arguments(out, dispatcher, child); }
    }
    private static void nodes(JsonArray out, CommandContextBuilder<Object> context) {
        for (var parsed : context.getNodes()) {
            var node = new JsonObject(); node.addProperty("name", parsed.getNode().getName());
            node.addProperty("start", parsed.getRange().getStart()); node.addProperty("end", parsed.getRange().getEnd()); out.add(node);
        }
        if (context.getChild() != null) { nodes(out, context.getChild()); }
    }
    private static final class ObservingDispatcher extends CommandDispatcher<Object> {
        final List<String> inputs = new ArrayList<>();
        ObservingDispatcher(CommandDispatcher<Object> dispatcher) { super(dispatcher.getRoot()); }
        @Override public ParseResults<Object> parse(StringReader reader, Object source) {
            inputs.add(reader.getString()); return super.parse(reader, source);
        }
    }
    private static JsonArray functions(CommandDispatcher<Object> dispatcher, Object source) throws Exception {
        Class<?> identifier;
        try { identifier = type("net.minecraft.resources.Identifier"); }
        catch (ClassNotFoundException absent) { identifier = type("net.minecraft.resources.ResourceLocation"); }
        var id = call(identifier, "tryParse", "frank:parse_probe");
        var cases = List.of(List.of("say 中文\\", "  继续😀"), List.of("say first \\", "  second"),
            List.of("say first\\   ", " second  "), List.of("# comment\\", "say next"),
            List.of("say dangling\\"), List.of("$say $(value)"), List.of("$say literal"), List.of("$say $(broken"),
            List.of("say first", "say second"), List.of("\u00a0say nbsp"), List.of("\u2003say emspace"),
            List.of("\u001fsay control\u001f"), List.of("say trailing\u00a0"));
        var results = new JsonArray();
        for (var lines : cases) {
            var observer = new ObservingDispatcher(dispatcher);
            var entry = new JsonObject(); entry.add("lines", new Gson().toJsonTree(lines));
            try {
                call(type("net.minecraft.commands.functions.CommandFunction"), "fromLines", id, observer, source, lines);
                entry.addProperty("accepted", true);
            } catch (InvocationTargetException failure) {
                entry.addProperty("accepted", false); entry.addProperty("error", failure.getCause().toString());
            }
            entry.add("parsedCommands", new Gson().toJsonTree(observer.inputs)); results.add(entry);
        }
        return results;
    }
    @SuppressWarnings("unchecked")
    public static void main(String[] args) throws Exception {
        symbols = JsonParser.parseString(Files.readString(Path.of(args[0]))).getAsJsonObject();
        call(type("net.minecraft.SharedConstants"), "tryDetectVersion");
        call(type("net.minecraft.server.Bootstrap"), "bootStrap");
        Object lookup;
        try { lookup = call(type("net.minecraft.data.registries.VanillaRegistries"), "createWorldLookup"); }
        catch (NoSuchMethodException absent) { lookup = call(type("net.minecraft.data.registries.VanillaRegistries"), "createLookup"); }
        var commandsClass = type("net.minecraft.commands.Commands");
        var context = call(commandsClass, "createValidationContext", lookup);
        var selection = field("net.minecraft.commands.Commands$CommandSelection", "ALL");
        var commands = commandsClass.getConstructors()[0].newInstance(selection, context);
        var dispatcher = (CommandDispatcher<Object>) call(commands, "getDispatcher");
        var source = source(commandsClass);
        var output = new JsonArray();
        var input = JsonParser.parseString(Files.readString(Path.of(args[1]))).getAsJsonObject();
        argumentCases = input.getAsJsonObject("arguments");
        for (var value : input.getAsJsonArray("commands")) {
            var text = value.getAsString(); var entry = new JsonObject(); entry.addProperty("input", text);
            try {
                var parsed = dispatcher.parse(text, source);
                var terminal = parsed.getContext();
                while (terminal.getChild() != null) { terminal = terminal.getChild(); }
                var executable = terminal.getCommand() != null;
                entry.addProperty("accepted", !parsed.getReader().canRead() && executable);
                entry.addProperty("executable", executable); entry.addProperty("consumed", parsed.getReader().getCursor());
                var captures = new JsonArray(); nodes(captures, parsed.getContext()); entry.add("nodes", captures);
                var errors = new JsonArray();
                for (var error : parsed.getExceptions().values()) {
                    var failure = new JsonObject(); failure.addProperty("message", error.getRawMessage().getString());
                    failure.addProperty("offset", error.getCursor()); errors.add(failure);
                }
                entry.add("errors", errors);
            } catch (RuntimeException failure) { entry.addProperty("contextFailure", failure.toString()); }
            output.add(entry);
        }
        var rootEdges = new JsonArray(); edges(rootEdges, dispatcher, dispatcher.getRoot());
        var report = new JsonObject(); report.add("results", output); report.add("redirects", rootEdges);
        report.add("graphs", BrigadierGraphProbe.run());
        var childOrders = new JsonArray(); orders(childOrders, dispatcher, dispatcher.getRoot()); report.add("childOrders", childOrders);
        report.add("functions", functions(dispatcher, source));
        var argumentReport = new JsonArray(); arguments(argumentReport, dispatcher, dispatcher.getRoot()); report.add("arguments", argumentReport);
        report.addProperty("mode", "parse-only-no-world");
        Files.writeString(Path.of(args[2]), report.toString() + "\n");
    }
}
