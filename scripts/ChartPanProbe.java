/** Times a stock Android input command in the same CLOCK_MONOTONIC domain as SurfaceFlinger. */
public final class ChartPanProbe {
    public static void main(String[] args) throws Exception {
        if (args.length != 5) throw new IllegalArgumentException("Expected x1 y1 x2 y2 durationMs");
        String[] command = {"/system/bin/cmd", "input", "touchscreen", "swipe", "", "", "", "", ""};
        for (int i = 0; i < args.length; i++) command[i + 4] = Integer.toString(Integer.parseInt(args[i]));
        long start = System.nanoTime();
        int exit = new ProcessBuilder(command).inheritIO().start().waitFor();
        long end = System.nanoTime();
        if (exit != 0) throw new IllegalStateException("Android input exit " + exit);
        System.out.println(start + " " + end);
    }
}
