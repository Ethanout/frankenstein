import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.serialization.Codec;
import com.mojang.serialization.JsonOps;
import java.nio.file.Files;
import java.nio.file.Path;
import net.minecraft.SharedConstants;
import net.minecraft.core.component.DataComponents;
import net.minecraft.server.Bootstrap;
import net.minecraft.world.level.storage.loot.LootTable;

/** A narrow Codec experiment; it does not infer a schema from accepted examples. */
public class CodecProbe {
    private static void sample(JsonArray output, String subject, Codec<?> codec, String source, boolean expected) {
        var result = codec.parse(JsonOps.INSTANCE, JsonParser.parseString(source));
        var entry = new JsonObject();
        entry.addProperty("subject", subject);
        entry.addProperty("input", source);
        entry.addProperty("expected", expected);
        entry.addProperty("accepted", result.isSuccess());
        result.error().ifPresent(error -> entry.addProperty("error", error.message()));
        output.add(entry);
    }

    public static void main(String[] args) throws Exception {
        SharedConstants.tryDetectVersion();
        Bootstrap.bootStrap();
        var output = new JsonArray();
        sample(output, "minecraft:custom_data", DataComponents.CUSTOM_DATA.codec(), "{\"demo\":{\"value\":1}}", true);
        sample(output, "minecraft:custom_data", DataComponents.CUSTOM_DATA.codec(), "[]", false);
        sample(output, "loot_table", LootTable.DIRECT_CODEC, "{\"type\":\"minecraft:generic\",\"pools\":[]}", true);
        sample(output, "loot_table", LootTable.DIRECT_CODEC, "[]", false);
        // In 26.3 this unknown optional context is accepted; a strict enum schema would over-report.
        sample(output, "loot_table:unknown_context", LootTable.DIRECT_CODEC, "{\"type\":\"minecraft:not_a_context\",\"pools\":[]}", true);
        var density = (Codec<?>) Class.forName("net.minecraft.world.level.levelgen.densityfunction.DensityFunction").getField("CODEC").get(null);
        sample(output, "density_function", density, "{\"type\":\"minecraft:constant\",\"value\":0.5}", true);
        sample(output, "density_function", density, "{\"type\":\"minecraft:not_a_density_type\"}", false);
        Files.writeString(Path.of(args[0]), output.toString() + "\n");
        Bootstrap.shutdownStdout();
    }
}
