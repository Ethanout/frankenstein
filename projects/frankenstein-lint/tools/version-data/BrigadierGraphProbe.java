package dev.frankenstein.probe;

import com.google.gson.*;
import com.mojang.brigadier.*;
import com.mojang.brigadier.arguments.*;
import com.mojang.brigadier.builder.*;
import com.mojang.brigadier.context.CommandContextBuilder;
import com.mojang.brigadier.tree.*;
import java.util.*;

/** Small graphs isolate dispatcher behavior from Minecraft registries. Commands must never execute. */
public final class BrigadierGraphProbe {
    private static final Command<Object> NEVER_EXECUTE = context -> { throw new AssertionError("parse-only probe executed a command"); };
    private static LiteralArgumentBuilder<Object> literal(String name) { return LiteralArgumentBuilder.literal(name); }
    private static RequiredArgumentBuilder<Object, String> word(String name) { return RequiredArgumentBuilder.argument(name, StringArgumentType.word()); }
    private static RequiredArgumentBuilder<Object, String> greedy(String name) { return RequiredArgumentBuilder.argument(name, StringArgumentType.greedyString()); }
    private static RequiredArgumentBuilder<Object, Integer> integer(String name) { return RequiredArgumentBuilder.argument(name, IntegerArgumentType.integer()); }

    private static JsonObject tree(CommandDispatcher<Object> dispatcher, CommandNode<Object> node) {
        var result = new JsonObject();
        result.addProperty("type", node instanceof RootCommandNode ? "root" : node instanceof LiteralCommandNode ? "literal" : "argument");
        if (node.getCommand() != null) { result.addProperty("executable", true); }
        if (node instanceof ArgumentCommandNode<?, ?> argument) {
            if (argument.getType() instanceof StringArgumentType string) {
                result.addProperty("parser", "brigadier:string"); var properties = new JsonObject();
                properties.addProperty("type", string.getType() == StringArgumentType.StringType.GREEDY_PHRASE ? "greedy" : "word"); result.add("properties", properties);
            } else if (argument.getType() instanceof IntegerArgumentType) { result.addProperty("parser", "brigadier:integer"); }
            else { throw new IllegalArgumentException("unregistered synthetic argument type"); }
        }
        if (node.getRedirect() != null) { result.add("redirect", new Gson().toJsonTree(dispatcher.getPath(node.getRedirect()))); }
        var children = new JsonObject(); var order = new JsonArray();
        for (var child : node.getChildren()) { children.add(child.getName(), tree(dispatcher, child)); order.add(child.getName()); }
        if (!children.isEmpty()) { result.add("children", children); result.add("childOrder", order); }
        return result;
    }
    private static void nodes(JsonArray result, CommandContextBuilder<Object> context) {
        for (var parsed : context.getNodes()) {
            var entry = new JsonObject(); entry.addProperty("name", parsed.getNode().getName());
            entry.addProperty("start", parsed.getRange().getStart()); entry.addProperty("end", parsed.getRange().getEnd()); result.add(entry);
        }
        if (context.getChild() != null) { nodes(result, context.getChild()); }
    }
    private static void sample(JsonArray fixtures, String name, CommandDispatcher<Object> dispatcher, String... inputs) {
        var fixture = new JsonObject(); fixture.addProperty("name", name); fixture.add("tree", tree(dispatcher, dispatcher.getRoot()));
        var samples = new JsonArray();
        for (var input : inputs) {
            var parsed = dispatcher.parse(input, new Object()); var context = parsed.getContext();
            while (context.getChild() != null) { context = context.getChild(); }
            var result = new JsonObject(); result.addProperty("input", input);
            result.addProperty("accepted", !parsed.getReader().canRead() && context.getCommand() != null);
            result.addProperty("consumed", parsed.getReader().getCursor());
            var captures = new JsonArray(); nodes(captures, parsed.getContext()); result.add("nodes", captures);
            var errors = new JsonArray();
            for (var failure : parsed.getExceptions().values()) { var error = new JsonObject(); error.addProperty("offset", failure.getCursor()); errors.add(error); }
            result.add("errors", errors); samples.add(result);
        }
        fixture.add("samples", samples); fixtures.add(fixture);
    }
    public static JsonArray run() {
        var result = new JsonArray();
        var competition = new CommandDispatcher<Object>();
        competition.getRoot().addChild(word("first").build());
        competition.getRoot().addChild(greedy("second").executes(NEVER_EXECUTE).build());
        sample(result, "registration-order-before-executable", competition, "abc", "abc def", "abc ", "");

        var failures = new CommandDispatcher<Object>();
        failures.getRoot().addChild(word("first").then(literal("short")).build());
        failures.getRoot().addChild(word("second").then(word("extra").then(literal("missing"))).build());
        sample(result, "failure-order-before-longest", failures, "foo extra bad", "foo short", "foo extra missing", "foo");

        var literals = new CommandDispatcher<Object>();
        literals.register(literal("ok")); literals.getRoot().addChild(word("fallback").executes(NEVER_EXECUTE).build());
        sample(result, "exact-literal-before-arguments", literals, "ok", "other", "ok extra", " ok");

        var redirect = new CommandDispatcher<Object>();
        redirect.getRoot().addChild(word("first").redirect(redirect.getRoot()).build());
        redirect.getRoot().addChild(greedy("fallback").executes(NEVER_EXECUTE).build());
        sample(result, "redirect-returns-before-alternatives", redirect, "one two", "one", "one ", "one two three");

        var aliases = new CommandDispatcher<Object>();
        var base = aliases.register(literal("base").then(literal("inner").then(integer("value").executes(NEVER_EXECUTE))));
        aliases.register(literal("alias").redirect(base.getChild("inner")));
        aliases.register(literal("again").redirect(aliases.getRoot()));
        aliases.register(literal("loop").redirect(aliases.getRoot()));
        sample(result, "root-and-multipart-redirects-and-spacing", aliases, "alias 1", "alias", "alias ", "again base inner 2",
            "loop loop base inner 3", "base inner  1", "base inner 1 ", "base inner 1  ", "base inner 1 extra", "base inner 1");
        return result;
    }
}
