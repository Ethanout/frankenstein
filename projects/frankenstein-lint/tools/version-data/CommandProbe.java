import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.brigadier.context.CommandContextBuilder;
import com.mojang.brigadier.CommandDispatcher;
import com.mojang.brigadier.tree.CommandNode;
import java.nio.file.Files;
import java.nio.file.Path;
import net.minecraft.SharedConstants;
import net.minecraft.commands.CommandSourceStack;
import net.minecraft.commands.Commands;
import net.minecraft.data.registries.VanillaRegistries;
import net.minecraft.server.Bootstrap;
import net.minecraft.server.permissions.PermissionSet;

/** Parses against the official dispatcher. Never executes a parsed command. */
public class CommandProbe {
    private static void redirects(JsonArray output, CommandDispatcher<CommandSourceStack> dispatcher,
            CommandNode<CommandSourceStack> node) {
        if (node.getRedirect() != null) {
            var edge = new JsonObject();
            var from = new JsonArray();
            dispatcher.getPath(node).forEach(from::add);
            var to = new JsonArray();
            dispatcher.getPath(node.getRedirect()).forEach(to::add);
            edge.add("from", from); edge.add("to", to); output.add(edge);
        }
        for (var child : node.getChildren()) { redirects(output, dispatcher, child); }
    }
    private static void nodes(JsonArray output, CommandContextBuilder<CommandSourceStack> context) {
        for (var parsed : context.getNodes()) {
            var node = new JsonObject();
            node.addProperty("name", parsed.getNode().getName());
            node.addProperty("start", parsed.getRange().getStart());
            node.addProperty("end", parsed.getRange().getEnd());
            output.add(node);
        }
        if (context.getChild() != null) { nodes(output, context.getChild()); }
    }

    public static void main(String[] args) throws Exception {
        SharedConstants.tryDetectVersion();
        Bootstrap.bootStrap();
        var lookup = VanillaRegistries.createWorldLookup();
        var commands = new Commands(Commands.CommandSelection.ALL, Commands.createValidationContext(lookup));
        var source = Commands.createCompilationContext(PermissionSet.ALL_PERMISSIONS);
        var output = new JsonArray();
        for (var value : JsonParser.parseString(Files.readString(Path.of(args[0]))).getAsJsonArray()) {
            var text = value.getAsString();
            var entry = new JsonObject();
            entry.addProperty("input", text);
            try {
                var parsed = commands.getDispatcher().parse(text, source);
                var error = Commands.getParseException(parsed);
                var terminal = parsed.getContext();
                while (terminal.getChild() != null) { terminal = terminal.getChild(); }
                var executable = terminal.getCommand() != null;
                entry.addProperty("accepted", error == null && !parsed.getReader().canRead() && executable);
                entry.addProperty("executable", executable);
                entry.addProperty("consumed", parsed.getReader().getCursor());
                var captures = new JsonArray();
                nodes(captures, parsed.getContext());
                entry.add("nodes", captures);
                if (error != null) {
                    entry.addProperty("error", error.getRawMessage().getString());
                    entry.addProperty("errorOffset", error.getCursor());
                }
            } catch (RuntimeException failure) {
                entry.addProperty("contextFailure", failure.getClass().getName() + ": " + failure.getMessage());
            }
            output.add(entry);
        }
        Files.writeString(Path.of(args[1]), output.toString() + "\n");
        var edges = new JsonArray();
        redirects(edges, commands.getDispatcher(), commands.getDispatcher().getRoot());
        Files.writeString(Path.of(args[1] + ".redirects.json"), edges.toString() + "\n");
        Bootstrap.shutdownStdout();
    }
}
