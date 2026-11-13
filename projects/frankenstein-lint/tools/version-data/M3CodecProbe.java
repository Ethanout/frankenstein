import com.google.gson.*;
import com.mojang.serialization.*;
import java.nio.file.*;
import net.minecraft.SharedConstants;
import net.minecraft.core.component.DataComponents;
import net.minecraft.server.Bootstrap;
import net.minecraft.server.packs.*;
import net.minecraft.server.packs.metadata.pack.PackFormat;

/** Narrow, reproducible probes. Bootstrap only: no server, world or command execution. */
public class M3CodecProbe {
    private static void sample(JsonArray out, String subject, Codec<?> codec, String input) {
        var result = codec.parse(JsonOps.INSTANCE, JsonParser.parseString(input));
        var entry = new JsonObject(); entry.addProperty("subject", subject); entry.addProperty("input", input);
        entry.addProperty("accepted", result.isSuccess());
        result.error().ifPresent(error -> entry.addProperty("error", error.message())); out.add(entry);
    }
    public static void main(String[] args) throws Exception {
        SharedConstants.tryDetectVersion(); Bootstrap.bootStrap(); var output = new JsonArray();
        for (var field : new String[]{"CUSTOM_DATA", "DAMAGE", "MAX_DAMAGE", "MAX_STACK_SIZE", "REPAIR_COST"}) {
            var component = (net.minecraft.core.component.DataComponentType<?>) DataComponents.class.getField(field).get(null);
            for (var value : new String[]{"{}", "[]", "\"{demo:1}\"", "-1", "0", "1", "99", "100", "1.5", "true"}) {
                sample(output, field, component.codec(), value);
            }
        }
        for (var input : new String[]{
            "{\"entries\":[{\"directory\":\"new\",\"min_format\":[94,1],\"max_format\":94}]}",
            "{\"entries\":[{\"directory\":\"new\",\"formats\":121}]}",
            "{\"entries\":[{\"directory\":\".\",\"min_format\":121,\"max_format\":121}]}",
            "{\"entries\":[{\"directory\":\"new\",\"min_format\":121}]}"}) {
            sample(output, "overlays", OverlayMetadataSection.codecForPackType(PackType.SERVER_DATA), input);
        }
        for (var value : new String[]{"94", "[94]", "[94,1]", "-1", "[94,-1]", "[94,1,2]"}) {
            sample(output, "format-bottom", PackFormat.BOTTOM_CODEC, value);
            sample(output, "format-top", PackFormat.TOP_CODEC, value);
        }
        Files.writeString(Path.of(args[0]), output.toString() + "\n"); Bootstrap.shutdownStdout();
    }
}
