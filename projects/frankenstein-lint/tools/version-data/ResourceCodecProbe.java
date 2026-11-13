package dev.frankenstein.probe;

import com.google.gson.*;
import com.mojang.serialization.*;
import com.mojang.serialization.codecs.*;
import java.lang.reflect.*;
import java.nio.file.*;
import java.util.*;

/** Read official Codec composition metadata. Opaque mappings remain gaps, never inferred constraints. */
public final class ResourceCodecProbe {
    private static JsonObject symbols;
    private static final Map<String,String> names = new HashMap<>();
    private static final Map<String,String> fieldNames = new HashMap<>();
    private static final IdentityHashMap<Object,String> primitives = new IdentityHashMap<>();
    private static final IdentityHashMap<Object,String> ids = new IdentityHashMap<>();
    private static JsonObject definitions;
    private static int visited;
    private static final Set<String> registryIds = new TreeSet<>();

    /** Collect finite key vocabularies captured by declarative Codec functions, without invoking project code. */
    private static Set<String> codecKeys(Object codec) throws Exception {
        var keys = new TreeSet<String>(); var pending = new ArrayDeque<Object>();
        var seen = Collections.newSetFromMap(new IdentityHashMap<Object, Boolean>());
        var representable = type("net.minecraft.util.StringRepresentable");
        pending.add(codec);
        while (!pending.isEmpty() && seen.size() < 2048) {
            var value = pending.removeFirst(); if (value == null || !seen.add(value)) { continue; }
            if (value instanceof String text) { keys.add(text); continue; }
            if (representable.isInstance(value)) { keys.add(String.valueOf(call(value, "getSerializedName"))); continue; }
            if (value instanceof Map<?, ?> map) {
                if (map.size() <= 4096) { for (var entry : map.entrySet()) { if (entry.getKey() != null) { pending.add(entry.getKey()); } if (entry.getValue() != null) { pending.add(entry.getValue()); } } }
                continue;
            }
            if (value.getClass().isArray()) {
                for (int i = 0; i < Math.min(Array.getLength(value), 4096); i++) { var item = Array.get(value, i); if (item != null) { pending.add(item); } }
                continue;
            }
            if (value instanceof Collection<?> collection) { for (var item : collection) { if (item != null && pending.size() < 4096) { pending.add(item); } } continue; }
            if (!(value instanceof Decoder<?> || value instanceof MapDecoder<?> || value instanceof java.util.function.Function<?, ?>
                || value instanceof java.util.function.Supplier<?> || value.getClass().isSynthetic())) { continue; }
            for (var field : fields(value.getClass())) {
                try { field.setAccessible(true); var item = field.get(value); if (item != null && pending.size() < 4096) { pending.add(item); } }
                catch (RuntimeException inaccessible) { }
            }
        }
        return keys;
    }

    private static Class<?> type(String name) throws Exception {
        var mapped = symbols.getAsJsonObject("classes").get(name);
        return Class.forName(mapped == null ? name : mapped.getAsString());
    }
    private static String original(Class<?> cls) { return names.getOrDefault(cls.getName(), cls.getName()); }
    private static List<Field> fields(Class<?> cls) {
        var result = new ArrayList<Field>();
        for (; cls != null && cls != Object.class; cls = cls.getSuperclass()) {
            for (var field : cls.getDeclaredFields()) { if (!Modifier.isStatic(field.getModifiers())) { result.add(field); } }
        }
        return result;
    }
    private static Object member(Object object, String name) throws Exception {
        for (var field : fields(object.getClass())) {
            var key = field.getDeclaringClass().getName() + ":" + name;
            var mapped = symbols.getAsJsonObject("fields").get(key);
            if (field.getName().equals(mapped == null ? name : mapped.getAsString())) { field.setAccessible(true); return field.get(object); }
        }
        throw new NoSuchFieldException(original(object.getClass()) + "." + name);
    }
    private static Object staticField(String cls, String name) throws Exception {
        var owner = type(cls); var mapped = symbols.getAsJsonObject("fields").get(owner.getName() + ":" + name);
        var field = owner.getDeclaredField(mapped == null ? name : mapped.getAsString()); field.setAccessible(true); return field.get(null);
    }
    private static Object call(Object object, String name, Object... arguments) throws Exception {
        var cls = object instanceof Class<?> ? (Class<?>)object : object.getClass();
        for (var owner = cls; owner != null; owner = owner.getSuperclass()) {
            var mapped = symbols.getAsJsonObject("methods").get(owner.getName() + ":" + name + ":" + arguments.length);
            for (var method : owner.getDeclaredMethods()) {
                if (!method.getName().equals(mapped == null ? name : mapped.getAsString()) || method.getParameterCount() != arguments.length) { continue; }
                boolean compatible = true; var parameters = method.getParameterTypes();
                for (int i=0; i<parameters.length; i++) { if (arguments[i] != null && !parameters[i].isInstance(arguments[i])) { compatible = false; } }
                if (compatible) { method.setAccessible(true); return method.invoke(object instanceof Class<?> ? null : object, arguments); }
            }
        }
        throw new NoSuchMethodException(original(cls) + "." + name);
    }
    private static JsonObject shape(String kind) { var out=new JsonObject(); out.addProperty("kind", kind); return out; }
    private static String location(Object key) throws Exception {
        try { return call(key,"location").toString().replaceFirst("^minecraft:",""); }
        catch (NoSuchMethodException renamed) { return call(key,"identifier").toString().replaceFirst("^minecraft:",""); }
    }
    private static JsonObject gap(String detail) { var out=new JsonObject(); out.addProperty("gap", detail); return out; }
    private static void addGap(JsonObject schema, String detail) {
        schema.addProperty("gap", (schema.has("gap") ? schema.get("gap").getAsString() + " " : "") + detail);
    }
    private static JsonObject link(Object codec, int depth) throws Exception {
        if (codec == null) { return gap("Official Codec is unavailable."); }
        if (ids.containsKey(codec)) { var ref=new JsonObject(); ref.addProperty("use", ids.get(codec)); return ref; }
        if (++visited > 150000 || depth > 1024) { return gap("Official Codec extraction exceeds its bounded traversal."); }
        var id="codec_"+ids.size(); ids.put(codec,id); definitions.add(id,new JsonObject());
        JsonObject schema;
        try { schema=describe(codec, depth+1); }
        catch (ReflectiveOperationException | RuntimeException failure) { schema=gap("Official Codec adapter is unavailable for " + original(codec.getClass()) + " (" + failure.getClass().getSimpleName() + ")."); }
        definitions.add(id,schema); var ref=new JsonObject(); ref.addProperty("use",id); return ref;
    }
    private static JsonObject describe(Object codec, int depth) throws Exception {
        if (primitives.containsKey(codec)) {
            var kind=primitives.get(codec); var out=shape(kind);
            if (kind.equals("number")) { addGap(out,"Numeric narrowing and DynamicOps coercion require semantic validation."); }
            return out;
        }
        var name=original(codec.getClass());
        if (name.equals("net.minecraft.network.chat.HoverEvent$Action$1")) {
            var out = link(staticField("net.minecraft.network.chat.ComponentSerialization", "CODEC"), depth);
            addGap(out, "Legacy hover payload conversion requires text interpretation and registry context.");
            return out;
        }
        if (name.equals("net.minecraft.network.chat.ComponentSerialization$FuzzyCodec")) {
            var out = new JsonObject(); var alternatives = new JsonArray();
            var codecs = member(codec, "codecs");
            if (codecs instanceof Iterable<?> iterable) { for (var child : iterable) { alternatives.add(link(child, depth)); } }
            else if (codecs.getClass().isArray()) { for (int i = 0; i < Array.getLength(codecs); i++) { alternatives.add(link(Array.get(codecs, i), depth)); } }
            else { return gap("Official text alternatives have an unsupported Codec interface shape."); }
            out.add("alternatives", alternatives);
            return out;
        }
        if (name.equals("net.minecraft.world.item.component.TypedEntityData$1")) {
            var out = shape("object"); var values = new JsonObject();
            values.add("id", link(member(codec, "val$typeCodec"), depth)); out.add("fields", values);
            var required = new JsonArray(); required.add("id"); out.add("required", required);
            out.addProperty("open", true);
            addGap(out, "Entity payload fields depend on the selected entity type and its runtime data loader.");
            return out;
        }
        if (name.equals("net.minecraft.network.chat.ComponentSerialization$StrictEither")) {
            var out = shape("object"); var choice = new JsonObject();
            choice.addProperty("field", String.valueOf(member(codec, "typeFieldName")));
            choice.add("present", link(member(codec, "typed"), depth));
            choice.add("absent", link(member(codec, "fuzzy"), depth));
            out.add("fieldChoice", choice);
            return out;
        }
        if (name.equals("net.minecraft.network.chat.ComponentSerialization$1")) {
            var out = link(staticField("net.minecraft.network.chat.ComponentSerialization", "CODEC"), depth);
            addGap(out, "Text component size limits require flattened-value semantic validation.");
            return out;
        }
        if (name.equals("com.mojang.serialization.Codec$18")) {
            var out = shape("array"); out.add("items", shape("number"));
            addGap(out, "Numeric narrowing and DynamicOps coercion require semantic validation.");
            return out;
        }
        if (name.equals("com.mojang.serialization.Codec$20")) {
            var out = new JsonObject(); out.addProperty("open", true);
            addGap(out, "Pass-through data has no declared field constraints; nested resource semantics depend on its consumer.");
            return out;
        }
        if (name.endsWith("ExtraCodecs$6")) { return typedValue(codec, depth); }
        if (name.endsWith("ExtraCodecs$1ContextRetrievalCodec")) {
            return gap("Context retrieval Codec requires registry or DynamicOps context and declares no input fields.");
        }
        if (name.endsWith("StringRepresentable$EnumCodec") || name.endsWith("StringRepresentable$StringRepresentableCodec")) {
            // Captured keys are useful dispatch candidates, not a proof of a closed set of accepted strings.
            return singleCodecField(codec, depth);
        }
        if (name.equals("net.minecraft.util.EncoderCache$2")) {
            // The cache wraps encoding only; decode delegates to its single Codec field.
            for (var field : fields(codec.getClass())) {
                if (Codec.class.isAssignableFrom(field.getType())) {
                    field.setAccessible(true);
                    return link(field.get(codec), depth);
                }
            }
            return gap("Official encoder cache has an unsupported Codec interface shape.");
        }
        if(name.equals("com.mojang.serialization.Decoder$5")) { var out=shape("object");out.add("fields",new JsonObject());return out; }
        if (name.endsWith("Codec$RecursiveCodec") || name.endsWith("MapCodec$RecursiveMapCodec")) {
            return link(((java.util.function.Supplier<?>) member(codec, "wrapped")).get(), depth);
        }
        if(name.equals("com.mojang.serialization.MapCodec$11") || name.equals("com.mojang.serialization.MapCodec$10")) {
            // unit(Supplier) returns a constant; its supplier is a decoded value, not a child Codec.
            var out = codec instanceof MapCodec<?> ? shape("object") : new JsonObject();
            out.addProperty("open", true);
            addGap(out, "Unit Codec supplies a default value without validating input fields.");
            return out;
        }
        if (name.endsWith("ExtraCodecs$2") || name.endsWith("ExtraCodecs$3")) {
            // JSON/NBT resource input uses the uncompressed DynamicOps representation.
            return link(member(codec, "val$normal"), depth);
        }
        if (codec instanceof ListCodec<?>) {
            var out=shape("array"); out.add("items",link(member(codec,"elementCodec"),depth));
            try { out.addProperty("minItems",(Number)member(codec,"minSize")); out.addProperty("maxItems",(Number)member(codec,"maxSize")); } catch (NoSuchFieldException older) { }
            return out;
        }
        if (codec instanceof EitherCodec<?,?> || name.equals("com.mojang.serialization.codecs.EitherMapCodec") || name.equals("com.mojang.serialization.codecs.XorCodec")) {
            var out = new JsonObject(); var alternatives = new JsonArray();
            alternatives.add(link(member(codec, "first"), depth)); alternatives.add(link(member(codec, "second"), depth));
            out.add("alternatives", alternatives);
            if (name.endsWith("XorCodec")) { addGap(out, "Exclusive alternatives require semantic validation when both branches accept the input."); }
            return out;
        }
        if (name.equals("com.mojang.serialization.codecs.PairMapCodec")) {
            return composedObject(List.of(member(codec, "first"), member(codec, "second")), depth);
        }
        if (codec instanceof UnboundedMapCodec<?,?> || codec instanceof SimpleMapCodec<?,?> || codec instanceof CompoundListCodec<?,?> || name.endsWith("ExtraCodecs$StrictUnboundedMapCodec")) {
            var out = shape("object");
            out.add("additional", link(member(codec, "elementCodec"), depth));
            out.add("keys", link(member(codec, "keyCodec"), depth));
            addGap(out, "Map key coercion and duplicate decoded keys require semantic validation.");
            return out;
        }
        if (name.endsWith("RegistryFileCodec") || name.endsWith("RegistryFixedCodec")) {
            var key=member(codec,"registryKey"); var location=location(key);
            var reference=shape("string"); reference.addProperty("reference",location);
            if (name.endsWith("RegistryFixedCodec")) { return reference; }
            if (Boolean.FALSE.equals(member(codec,"allowInline"))) { return reference; }
            var out=new JsonObject(); var alternatives=new JsonArray(); alternatives.add(reference); alternatives.add(link(member(codec,"elementCodec"),depth)); out.add("alternatives",alternatives); return out;
        }
        if (name.endsWith("HolderSetCodec")) {
            Object nested;
            try { nested = member(codec, "tagKeyOrValuesCodec"); }
            catch (NoSuchFieldException older) { nested = member(codec, "registryAwareCodec"); }
            var out = link(nested, depth);
            addGap(out, "Holder set tag lookup and registry context require semantic validation.");
            return out;
        }
        if (codec instanceof KeyDispatchCodec<?,?>) {
            return dispatch(codec, depth);
        }
        if (name.equals("com.mojang.serialization.codecs.DispatchedMapCodec")) {
            return dispatchedMap(codec, depth);
        }
        if (codec instanceof FieldDecoder<?> || codec instanceof OptionalFieldCodec<?>) {
            var out=shape("object"); var values=new JsonObject(); var key=String.valueOf(member(codec,"name"));
            var value = link(member(codec, "elementCodec"), depth);
            if (codec instanceof OptionalFieldCodec<?>) {
                try {
                    if (Boolean.TRUE.equals(member(codec, "lenient"))) { value.addProperty("discardInvalid", true); }
                } catch (NoSuchFieldException older) { }
            }
            values.add(key, value); out.add("fields",values);
            if (codec instanceof FieldDecoder<?>) { var required=new JsonArray();required.add(key);out.add("required",required); }
            return out;
        }
        // Follow only decoder composition. Getter/encoder functions and caches cannot establish accepted input.
        var children=new ArrayList<Object>();
        for (var field:fields(codec.getClass())) {
            var key = fieldNames.getOrDefault(field.getDeclaringClass().getName() + ":" + field.getName(), field.getName());
            if(key.equals("decoder") || key.equals("codec") || key.equals("val$codec") || key.equals("val$decoder") || key.equals("val$builder") || key.equals("val$a") || key.startsWith("val$f") || key.equals("this$0")) {
                field.setAccessible(true);var child=field.get(codec);
                if(child!=null && (child instanceof Decoder<?> || child instanceof MapDecoder<?> || original(child.getClass()).equals("com.mojang.serialization.codecs.RecordCodecBuilder")))children.add(child);
            }
        }
        if(children.size()==1) {
            var ref=link(children.get(0),depth);
            boolean transparent=name.contains("RecordCodecBuilder") || name.equals("com.mojang.serialization.MapCodec$MapCodecCodec") || name.equals("com.mojang.serialization.MapCodec$2") || name.equals("com.mojang.serialization.Codec$1");
            if(transparent)return ref;
            addGap(ref,"Opaque Codec mapping or validation in "+name+" requires semantic validation.");return ref;
        }
        if(children.size()>1 && name.contains("RecordCodecBuilder")) {
            return composedObject(children, depth);
        }
        return gap("No declarative adapter for official Codec "+name+".");
    }
    private static JsonObject singleCodecField(Object wrapper, int depth) throws Exception {
        for (var field : fields(wrapper.getClass())) {
            if (Codec.class.isAssignableFrom(field.getType())) {
                field.setAccessible(true);
                return link(field.get(wrapper), depth);
            }
        }
        return gap("Official Codec wrapper has an unsupported interface shape.");
    }
    private static JsonObject composedObject(List<Object> children, int depth) throws Exception {
        var out = shape("object"); var parts = new JsonArray();
        for (var child : children) { parts.add(link(child, depth)); }
        out.add("allOf", parts);
        return out;
    }
    @SuppressWarnings("unchecked")
    private static JsonObject dispatchedMap(Object codec, int depth) throws Exception {
        var out = shape("object"); var values = new JsonObject();
        var keyCodec = (Codec<Object>) member(codec, "keyCodec");
        var select = (java.util.function.Function<Object, Codec<?>>) member(codec, "valueCodecFunction");
        var candidates = new TreeSet<String>(registryIds); candidates.addAll(codecKeys(keyCodec));
        for (var id : candidates) {
            var decoded = keyCodec.parse(JsonOps.INSTANCE, new JsonPrimitive(id)).result();
            if (decoded.isPresent()) { values.add(id, link(select.apply(decoded.get()), depth)); }
        }
        out.add("fields", values); out.add("keys", link(keyCodec, depth));
        out.add("additional", gap("Dispatched map keys outside built-in registries require a registry context."));
        addGap(out, "Dispatched map lookup and value constraints depend on the target registry context.");
        return out;
    }
    @SuppressWarnings("unchecked")
    private static JsonObject typedValue(Object codec, int depth) throws Exception {
        var typeField = String.valueOf(member(codec, "val$typeKey"));
        var valueField = String.valueOf(member(codec, "val$valueKey"));
        var typeCodec = (Codec<Object>) member(codec, "val$typeCodec");
        var select = (java.util.function.Function<Object, Codec<?>>) member(codec, "val$valueCodec");
        var out = shape("object"); var values = new JsonObject(); var cases = new JsonObject();
        values.add(typeField, shape("string")); out.add("fields", values);
        var required = new JsonArray(); required.add(typeField); out.add("required", required);
        var candidates = new TreeSet<String>(registryIds); candidates.addAll(codecKeys(typeCodec));
        for (var id : candidates) {
            var decoded = typeCodec.parse(JsonOps.INSTANCE, new JsonPrimitive(id)).result();
            if (decoded.isEmpty()) { continue; }
            var branch = shape("object"); var fields = new JsonObject();
            var value = link(select.apply(decoded.get()), depth);
            value.addProperty("onMissing", "empty-object");
            fields.add(valueField, value); branch.add("fields", fields);
            cases.add(id.contains(":") ? id : "minecraft:" + id, branch);
        }
        var dispatch = new JsonObject(); dispatch.addProperty("field", typeField); dispatch.add("cases", cases); out.add("dispatch", dispatch);
        addGap(out, "Dispatched map lookup and value constraints depend on the target registry context.");
        return out;
    }
    @SuppressWarnings("unchecked")
    private static JsonObject dispatch(Object codec, int depth) throws Exception {
        var keySource = member(codec, "keyCodec");
        var out = shape("object");
        String key;
        Codec<Object> keyCodec;
        boolean objectInput;
        if (keySource instanceof MapCodec<?> mapCodec) {
            var keys = mapCodec.keys(JsonOps.INSTANCE).map(JsonElement::getAsString).distinct().toList();
            if (keys.size() != 1) {
                addGap(out, "Composite discriminator keys require a dedicated adapter.");
                return out;
            }
            key = keys.get(0);
            keyCodec = (Codec<Object>) mapCodec.codec();
            objectInput = true;
        } else {
            key = String.valueOf(member(codec, "typeKey"));
            keyCodec = (Codec<Object>) keySource;
            objectInput = false;
        }
        var values = new JsonObject();
        values.add(key, shape("string"));
        out.add("fields", values);
        var cases = new JsonObject();
        var decoder = (java.util.function.Function<Object, DataResult<?>>) member(codec, "decoder");
        var candidates = new TreeSet<String>(registryIds); candidates.addAll(codecKeys(keyCodec));
        for (var id : candidates) {
            var input = new JsonObject();
            input.addProperty(key, id);
            var decoded = keyCodec.parse(JsonOps.INSTANCE, objectInput ? input : new JsonPrimitive(id)).result();
            if (decoded.isEmpty()) { continue; }
            var selected = decoder.apply(decoded.get()).result();
            if (selected.isPresent()) { cases.add(id.contains(":") ? id : "minecraft:" + id, link(selected.get(), depth)); }
        }
        if (cases.size() > 0) {
            var dispatch = new JsonObject();
            dispatch.addProperty("field", key);
            dispatch.add("cases", cases);
            out.add("dispatch", dispatch);
        }
        addGap(out, "Discriminator defaults, validators and context-dependent constraints require semantic validation.");
        return out;
    }
    private static void resource(JsonObject out,String name,Object codec) throws Exception {
        var schema=link(codec,0);
        addGap(schema,"Codec metadata describes input composition only; opaque validators, DynamicOps coercion, dispatch branches and contextual constraints remain unchecked.");out.add(name,schema);
    }
    private static JsonObject components() throws Exception {
        var schema = shape("object");
        var values = new JsonObject();
        var registry = staticField("net.minecraft.core.registries.BuiltInRegistries", "DATA_COMPONENT_TYPE");
        for (var component : (Iterable<?>) registry) {
            var id = call(registry, "getKey", component).toString();
            var codec = call(component, "codec");
            values.add(id, link(codec, 0));
        }
        schema.add("fields", values);
        addGap(schema, "Component persistence, defaults and contextual constraints require semantic validation.");
        return schema;
    }
    public static void main(String[] args) throws Exception {
        symbols=JsonParser.parseString(Files.readString(Path.of(args[0]))).getAsJsonObject();
        symbols.getAsJsonObject("classes").entrySet().forEach(e->names.put(e.getValue().getAsString(),e.getKey()));
        symbols.getAsJsonObject("fields").entrySet().forEach(entry -> {
            var separator = entry.getKey().lastIndexOf(':');
            fieldNames.put(entry.getKey().substring(0, separator + 1) + entry.getValue().getAsString(), entry.getKey().substring(separator + 1));
        });
        for(var name:new String[]{"BYTE","SHORT","INT","LONG","FLOAT","DOUBLE","STRING","BOOL"})primitives.put(Codec.class.getField(name).get(null),name.equals("STRING")?"string":name.equals("BOOL")?"boolean":"number");
        call(type("net.minecraft.SharedConstants"),"tryDetectVersion");call(type("net.minecraft.server.Bootstrap"),"bootStrap");
        var rootRegistry=(Iterable<?>)staticField("net.minecraft.core.registries.BuiltInRegistries","REGISTRY");
        for(var registry:rootRegistry){for(var id:(Set<?>)call(registry,"keySet"))registryIds.add(id.toString());}
        definitions = new JsonObject(); visited = 0;
        var out=new JsonObject();var loader=type("net.minecraft.resources.RegistryDataLoader");
        for(var field:loader.getFields()){
            if(!Modifier.isStatic(field.getModifiers()) || !List.class.isAssignableFrom(field.getType()))continue;
            for(var entry:(List<?>)field.get(null)){
                var key=location(call(entry,"key"));
                if(!out.has(key))resource(out,key,call(entry,"elementCodec"));
            }
        }
        for(var entry:new String[][]{
            {"advancement","net.minecraft.advancements.Advancement","CODEC"},
            {"recipe","net.minecraft.world.item.crafting.Recipe","CODEC"},
            {"loot_table","net.minecraft.world.level.storage.loot.LootTable","DIRECT_CODEC"},
            {"item_modifier","net.minecraft.world.level.storage.loot.functions.LootItemFunctions","ROOT_CODEC"},
            {"predicate","net.minecraft.world.level.storage.loot.predicates.LootItemConditions","CODEC"}}){
            try { resource(out, entry[0], staticField(entry[1], entry[2])); }
            catch (ReflectiveOperationException missing) {
                if (entry[0].equals("predicate")) {
                    try { resource(out, entry[0], staticField("net.minecraft.world.level.storage.loot.predicates.LootItemCondition", "CODEC")); continue; }
                    catch (ReflectiveOperationException unavailable) { }
                }
                if (!out.has(entry[0])) { out.add(entry[0], gap("Official Codec entry point needs an exact-version adapter: " + entry[1] + "." + entry[2])); }
            }
        }
        var result=new JsonObject();result.addProperty("formatVersion",1);result.addProperty("mode","codec-metadata-no-world");result.add("resources",out);
        result.add("componentValues", components());
        result.add("definitions", definitions);
        Files.writeString(Path.of(args[1]),new GsonBuilder().setPrettyPrinting().create().toJson(result)+"\n");
    }
}
