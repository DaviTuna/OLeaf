"""Real WASAPI integration check using two owned, quiet tone processes.

Does not change Windows volumes or record files. Only spectral measurements are saved.
"""
import array
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
import time

crate = Path(__file__).resolve().parents[1]
project = crate.parents[1]
binary = crate / "target/debug/vila-audio-router.exe"
workspace = project / ".risk/vila-audio-fixtures"
workspace.mkdir(parents=True, exist_ok=True)

def measure(route):
    child = subprocess.Popen([str(binary), "stream"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, creationflags=subprocess.CREATE_NO_WINDOW)
    writer = child.stdin
    writer.write((json.dumps({**route, "ownerPid": child.pid}) + "\n").encode())
    writer.flush()
    def stop():
        try:
            writer.write(b"stop\n"); writer.flush(); writer.close()
        except (BrokenPipeError, OSError):
            pass
    timer = threading.Timer(3.5, stop)
    timer.start()
    child.stdin = None
    try:
        raw, errors = child.communicate(timeout=12)
    except subprocess.TimeoutExpired:
        child.kill(); raw, errors = child.communicate()
        raise AssertionError("Audio helper did not stop within the deadline")
    finally:
        timer.cancel()
    if child.returncode:
        raise AssertionError(errors.decode(errors="replace"))
    samples = array.array("f")
    samples.frombytes(raw[:len(raw) - len(raw) % 8])
    left = samples[48000 * 2::2]
    if len(left) < 48000:
        raise AssertionError(f"Too few real PCM frames: {len(left)}")
    def amplitude(frequency):
        real = sum(value * math.cos(index * frequency * math.tau / 48000) for index, value in enumerate(left))
        imaginary = sum(value * math.sin(index * frequency * math.tau / 48000) for index, value in enumerate(left))
        return 2 * math.hypot(real, imaginary) / len(left)
    return {"frames": len(samples) // 2, "toneA": amplitude(440), "toneB": amplitude(660)}

results = {}
with tempfile.TemporaryDirectory(prefix="routing-", dir=workspace) as directory:
    fixture = Path(directory).resolve()
    assert fixture.is_relative_to(workspace.resolve())
    a = fixture / "vila-fixture-a.exe"
    b = fixture / "vila-fixture-b.exe"
    shutil.copy2(binary, a); shutil.copy2(binary, b)
    tones = [subprocess.Popen([str(a), "tone", "440", "90"], creationflags=subprocess.CREATE_NO_WINDOW), subprocess.Popen([str(b), "tone", "660", "90"], creationflags=subprocess.CREATE_NO_WINDOW)]
    try:
        time.sleep(0.7)
        assert all(tone.poll() is None for tone in tones), "Tone process failed to start"
        if "--diagnose" in sys.argv:
            listing = json.loads(subprocess.check_output([str(binary), "list", "0"], creationflags=subprocess.CREATE_NO_WINDOW))
            for app in listing["apps"]:
                if app["playing"] and app["name"] not in (a.name, b.name):
                    print(json.dumps({"app": app["name"], "levels": measure({"mode": "include", "apps": [app["name"]]})}), flush=True)
            sys.exit(0)
        # Isolate the controlled sources from unrelated playback and programs
        # that may re-broadcast a complete desktop mix (remote-desktop clients).
        listing = json.loads(subprocess.check_output([str(binary), "list", "0"], creationflags=subprocess.CREATE_NO_WINDOW))
        ancestors = json.loads(subprocess.check_output([str(binary), "ancestors", str(os.getpid())], creationflags=subprocess.CREATE_NO_WINDOW))
        background = [app["name"] for app in listing["apps"] if app["name"] not in (a.name, b.name) and app["name"] not in ancestors]
        results["include_both"] = measure({"mode": "include", "apps": [a.name, b.name]})
        results["include_a"] = measure({"mode": "include", "apps": [a.name]})
        results["exclude_b"] = measure({"mode": "exclude", "apps": [b.name] + background})
        results["exclude_a"] = measure({"mode": "exclude", "apps": [a.name] + background})
        results["all"] = measure({"mode": "all", "apps": []})
        print(json.dumps({"measurements": results}, indent=2), flush=True)
        assert all(tone.poll() is None for tone in tones), "Filtering stopped source playback"
        for key, result in results.items():
            if key in ("include_both", "include_a", "exclude_b", "all"):
                assert result["toneA"] > 0.001, (key, result, "Allowed tone A is missing")
            if key in ("include_both", "exclude_a", "all"):
                assert result["toneB"] > 0.001, (key, result, "Allowed tone B is missing")
            if key in ("include_a", "exclude_b"):
                assert result["toneB"] < result["toneA"] / 20, (key, result, "Excluded tone B leaked")
            if key == "exclude_a":
                assert result["toneA"] < result["toneB"] / 20, (key, result, "Excluded tone A leaked")
        print(json.dumps({"passed": True, "sourcePlaybackPreserved": True, "backgroundApplicationsExcludedInFilteredChecks": background, "measurements": results}, indent=2))
    finally:
        for tone in tones:
            if tone.poll() is None:
                tone.terminate()
            tone.wait(timeout=5)
