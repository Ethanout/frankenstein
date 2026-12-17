package frankprobe;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;

/** Calls only the official pure scoreboard arithmetic functions. No commands, server or world. */
public final class IntegerSemanticsProbe {
    public static void main(String[] args) throws Exception {
        Class<?> owner = Class.forName(args[0]);
        Method factory = null;
        Method apply = null;
        for (Method candidate : owner.getDeclaredMethods()) {
            if (!Modifier.isStatic(candidate.getModifiers()) || candidate.getParameterCount() != 1
                    || candidate.getParameterTypes()[0] != String.class || !candidate.getReturnType().isInterface()) continue;
            for (Method operation : candidate.getReturnType().getDeclaredMethods()) {
                if (operation.getReturnType() == int.class && operation.getParameterCount() == 2
                        && operation.getParameterTypes()[0] == int.class && operation.getParameterTypes()[1] == int.class) {
                    factory = candidate;
                    apply = operation;
                }
            }
        }
        if (factory == null || apply == null) throw new IllegalStateException("No unique arithmetic interface");
        factory.setAccessible(true);
        apply.setAccessible(true);
        int[] values = {Integer.MIN_VALUE, -2147483647, -7, -3, -1, 0, 1, 2, 3, 7, 46341, Integer.MAX_VALUE};
        for (String operator : new String[]{"+=", "-=", "*=", "/=", "%=", "<", ">", "="}) {
            Object operation = factory.invoke(null, operator);
            for (int left : values) for (int right : values) {
                try {
                    int result = (int) apply.invoke(operation, left, right);
                    System.out.println("FRANK_RESULT\t" + operator + "\t" + left + "\t" + right + "\t" + result);
                } catch (InvocationTargetException failure) {
                    if (!failure.getCause().getClass().getName().contains("CommandSyntaxException")) throw failure;
                    System.out.println("FRANK_RESULT\t" + operator + "\t" + left + "\t" + right + "\tfailure");
                }
            }
        }
    }
}
