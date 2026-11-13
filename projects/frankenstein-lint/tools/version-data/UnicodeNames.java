import java.nio.file.*;
import java.util.*;

/** Export factual Character API names. Implicit block/hex names become compact assigned ranges. */
public final class UnicodeNames {
    public static void main(String[] args) throws Exception {
        var names = new TreeMap<String, Integer>(); var generated = new TreeMap<String, List<int[]>>();
        for (int point = 0; point <= Character.MAX_CODE_POINT; point++) {
            var name = Character.getName(point); if (name == null) { continue; }
            var suffix = " " + Integer.toHexString(point).toUpperCase(Locale.ROOT);
            if (name.endsWith(suffix)) {
                var ranges = generated.computeIfAbsent(name.substring(0, name.length() - suffix.length()), key -> new ArrayList<>());
                if (!ranges.isEmpty() && ranges.getLast()[1] == point - 1) { ranges.getLast()[1] = point; }
                else { ranges.add(new int[]{point, point}); }
            } else { names.put(name, point); }
        }
        var output = new StringBuilder("{\"javaMajor\":" + Runtime.version().feature() + ",\"names\":{"); boolean first = true;
        for (var entry : names.entrySet()) {
            if (!first) { output.append(','); } first = false;
            output.append('"').append(entry.getKey().replace("\\", "\\\\").replace("\"", "\\\"")).append("\":").append(entry.getValue());
        }
        output.append("},\"generated\":{"); first = true;
        for (var entry : generated.entrySet()) {
            if (!first) { output.append(','); } first = false;
            output.append('"').append(entry.getKey()).append("\":["); boolean firstRange = true;
            for (var range : entry.getValue()) { if (!firstRange) { output.append(','); } firstRange = false; output.append('[').append(range[0]).append(',').append(range[1]).append(']'); }
            output.append(']');
        }
        Files.writeString(Path.of(args[0]), output.append("}}\n").toString());
        System.out.println("Java " + Runtime.version().feature() + ": " + names.size() + " explicit names, " + generated.size() + " generated blocks");
    }
}
