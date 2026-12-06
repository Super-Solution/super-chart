"""Measure native chart pan presentation cadence on a foreground Android release build."""
import argparse
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time
import uuid


def command(parts):
    return subprocess.check_output([str(part) for part in parts], text=True, timeout=90).strip()


def percentile(values, fraction):
    return sorted(values)[math.ceil(len(values) * fraction) - 1]


def build_probe(sdk, temp):
    java_home = Path(os.environ["JAVA_HOME"]) / "bin"
    javac = java_home / ("javac.exe" if os.name == "nt" else "javac")
    java = java_home / ("java.exe" if os.name == "nt" else "java")
    platforms = [p for p in (sdk / "platforms").glob("android-*") if p.name[8:].isdigit()]
    android = max(platforms, key=lambda p: int(p.name[8:])) / "android.jar"
    versions = [p for p in (sdk / "build-tools").iterdir() if re.fullmatch(r"\d+(\.\d+)*", p.name)]
    d8 = max(versions, key=lambda p: tuple(map(int, p.name.split(".")))) / "lib/d8.jar"
    command([javac, "--release", "8", "-d", temp, Path(__file__).with_name("ChartPanProbe.java")])
    jar = temp / "probe.jar"
    command([java, "-cp", d8, "com.android.tools.r8.D8", "--min-api", "26",
             "--lib", android, "--output", jar, temp / "ChartPanProbe.class"])
    return jar


def find_layer(shell, package):
    # Android 16+ wraps layer names with RequestedLayerState metadata.
    names = []
    for line in shell("dumpsys", "SurfaceFlinger", "--list").splitlines():
        match = re.search(r"RequestedLayerState\{(.*?) parentId=", line)
        name = match[1] if match else line.strip()
        if package in name and "SurfaceView" not in name and ("VRI-" in name or "BLAST" in name):
            names.append(name)
    if len(names) != 1:
        raise RuntimeError(f"Select the chart's app window with --layer. Candidates: {names}")
    return names[0]


def timestamps(shell, layer):
    # Android shell re-parses argv, so quote layer names containing spaces or parentheses.
    from shlex import quote
    lines = shell("dumpsys", "SurfaceFlinger", "--latency", quote(layer)).splitlines()
    period = int(lines[0])
    rows = [tuple(map(int, row.split())) for row in lines[1:] if len(row.split()) == 3]
    presents = sorted({actual for _, actual, _ in rows if 0 < actual < 2**63 - 1})
    if period <= 0:
        raise RuntimeError("SurfaceFlinger did not return the window refresh interval")
    return period, presents


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--package", required=True)
    parser.add_argument("--scenario", required=True, help="Identify the chart, enabled layers and workload")
    parser.add_argument("--serial")
    parser.add_argument("--layer")
    parser.add_argument("--swipe", nargs=4, required=True, type=int, metavar=("X1", "Y1", "X2", "Y2"))
    parser.add_argument("--duration", type=int, default=800)
    parser.add_argument("--runs", type=int, default=6)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--baseline", type=Path, help="Check cadence against a run on the same device and workload")
    args = parser.parse_args()
    if not 200 <= args.duration <= 1000 or args.runs < 2:
        parser.error("Use 200–1000 ms swipes and at least two runs")
    sdk = Path(os.environ.get("ANDROID_HOME") or os.environ["ANDROID_SDK_ROOT"])
    adb = [shutil.which("adb") or sdk / "platform-tools" / ("adb.exe" if os.name == "nt" else "adb")]
    if args.serial:
        adb += ["-s", args.serial]

    def shell(*parts):
        return command([*adb, "shell", *parts])

    focus = shell("dumpsys", "activity", "activities")
    if not any(args.package + "/" in line and ("mResumedActivity" in line or "topResumedActivity" in line) for line in focus.splitlines()):
        raise RuntimeError("Open the chart in the requested foreground release app first")
    layer = args.layer or find_layer(shell, args.package)
    period, _ = timestamps(shell, layer)
    if args.duration * 1e6 / period > 110:
        parser.error("Shorten the swipe to fit this display's 128-frame SurfaceFlinger history")
    device = {"model": shell("getprop", "ro.product.model"), "build": shell("getprop", "ro.build.fingerprint"),
              "size": shell("wm", "size"), "period_ns": period}
    setup = {"device": device, "scenario": args.scenario, "package": args.package, "swipe": args.swipe,
             "duration_ms": args.duration, "runs": args.runs}
    remote = "/data/local/tmp/chart-pan-" + uuid.uuid4().hex + ".jar"
    runs = []
    with tempfile.TemporaryDirectory() as folder:
        jar = build_probe(sdk, Path(folder))
        command([*adb, "push", jar, remote])
        try:
            shell("chmod", "444", remote)
            for i in range(args.runs + 2):  # warm up both directions
                coordinates = args.swipe if i % 2 == 0 else args.swipe[2:] + args.swipe[:2]
                cmd = [f"CLASSPATH={remote}", "app_process", "/system/bin", "ChartPanProbe",
                       *map(str, coordinates), str(args.duration)]
                start, end = map(int, shell(*cmd).splitlines()[-1].split())
                # Presentation fences can be published after the swipe command has returned.
                time.sleep(0.15)
                hz_period, history = timestamps(shell, layer)
                if abs(hz_period - period) > period * 0.03:
                    raise RuntimeError("Refresh rate changed during the trace")
                if len(history) >= 127 and history[0] > start:
                    raise RuntimeError("SurfaceFlinger ring rolled over. Shorten --duration")
                presented = [p for p in history if start <= p <= end]
                if not presented and i >= 2:
                    print(f"No frames in swipe {i - 1} on {layer}, timed {start}..{end}, latest {history[-1:]}", flush=True)
                if i >= 2:
                    # Include the beginning and end of the drag: idle and JS stalls count toward the denominator.
                    times = [start, *presented, end]
                    gaps = [round((b - a) / 1e6, 3) for a, b in zip(times, times[1:])]
                    runs.append({"elapsed_ms": round((end - start) / 1e6, 3), "frames": len(presented), "gaps_ms": gaps})
                time.sleep(1)
        finally:
            shell("rm", "-f", remote)

    if not any(run["frames"] for run in runs):
        raise RuntimeError("No chart frames were presented during any measured swipe. Check the scene/layer")
    gaps = [gap for run in runs for gap in run["gaps_ms"]]
    fps = round(1000 * sum(r["frames"] for r in runs) / sum(r["elapsed_ms"] for r in runs), 2)
    result = {**setup, "presented_fps": fps, "p95_gap_ms": percentile(gaps, 0.95),
              "worst_gap_ms": max(gaps), "samples": runs}
    args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: result[k] for k in ["scenario", "presented_fps", "p95_gap_ms", "worst_gap_ms"]}))
    if args.baseline:
        baseline = json.loads(args.baseline.read_text(encoding="utf-8"))
        if any(baseline.get(k) != v for k, v in setup.items()):
            raise SystemExit("Baseline and candidate used different scenarios, screen modes, runs or device builds")
        if fps < baseline["presented_fps"] * 0.85 or result["p95_gap_ms"] > baseline["p95_gap_ms"] * 1.15 + period / 1e6:
            raise SystemExit("Pan performance regressed beyond the 15% FPS / 15% plus one-refresh p95 tolerance")


if __name__ == "__main__":
    main()
