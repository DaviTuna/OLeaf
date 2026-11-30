"""Render the original OLeaf sonic logo offline. No samples or third-party music.

Development-only: Python + numpy + ffmpeg. Runtime only decodes the small MP3.
Usage: python scripts/render-oleaf-welcome.py
"""
from pathlib import Path
import json
import math
import subprocess
import wave
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
RATE, SECONDS = 44100, 7.4
N = round(RATE * SECONDS)
mix = np.zeros((N, 2), dtype=np.float64)
rng = np.random.default_rng(71823)
events = []


def frequency(midi):
    return 440 * 2 ** ((midi - 69) / 12)


def add(signal, at, gain=1., pan=0., label=None):
    start = round(at * RATE)
    count = min(len(signal), N - start)
    if count <= 0:
        return
    gains = np.array([math.cos((pan + 1) * math.pi / 4),
                      math.sin((pan + 1) * math.pi / 4)])
    mix[start:start + count] += signal[:count, None] * gains[None, :] * gain
    if label:
        events.append(dict(at=at, label=label))


def pluck(midi, length=.7, soft=False):
    t = np.arange(round(length * RATE)) / RATE
    f = frequency(midi)
    attack = 1 - np.exp(-t / .004)
    decay = np.exp(-t / (.22 if soft else .15))
    fundamental = np.sin(2 * np.pi * f * t + .7 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t / .06))
    shimmer = .14 * np.sin(2 * np.pi * f * 3 * t) * np.exp(-t / .085)
    return (fundamental + shimmer) * attack * decay


def chord(midis, at, length, gain=.075):
    t = np.arange(round(length * RATE)) / RATE
    env = np.minimum(1, t / .07) * np.minimum(1, (length - t) / .35)
    for index, midi in enumerate(midis):
        f = frequency(midi)
        sig = (np.sin(2 * np.pi * f * t) + .23 * np.sin(2 * np.pi * f * 2.001 * t) +
               .10 * np.sin(2 * np.pi * f * 3 * t)) * env
        add(sig, at, gain, -.6 + 1.2 * index / max(1, len(midis) - 1))


def bass(midi, at, length=.6, gain=.16):
    t = np.arange(round(length * RATE)) / RATE
    f = frequency(midi)
    sig = (np.sin(2 * np.pi * f * t) + .16 * np.sin(2 * np.pi * f * 2 * t))
    sig *= (1 - np.exp(-t / .012)) * np.exp(-t / .34) * np.minimum(1, (length - t) / .08)
    add(sig, at, gain)


def tap(at, gain=.10):
    t = np.arange(round(.17 * RATE)) / RATE
    phase = 2 * np.pi * (64 * t + (175 - 64) * .012 * (1 - np.exp(-t / .012)))
    sig = np.sin(phase) * np.exp(-t / .034) * np.minimum(1, t / .002)
    add(sig, at, gain)


# Four original notes match the four monochrome symbols.
for index, (at, note) in enumerate(zip([.28, .46, .64, .82], [74, 78, 81, 88])):
    add(pluck(note), at, .24, [-.45, -.15, .15, .45][index], 'symbol-' + str(index + 1))
    tap(at, .07)

# Gentle rising sparkle follows convergence toward the center.
for index, note in enumerate([62, 69, 74, 78, 81, 86, 88]):
    add(pluck(note, .42, True), 1.62 + index * .102, .055 + index * .009,
        -.6 + .2 * index, 'converge' if index == 0 else None)

for notes, at, length, root in [
    ([50, 57, 61, 64, 66], 2.40, .97, 38),
    ([47, 54, 57, 62, 66], 3.25, 1.00, 35),
    ([43, 54, 57, 62, 66], 4.10, 1.00, 31),
    ([45, 52, 57, 59, 64], 4.95, 1.04, 33),
    ([50, 57, 61, 64, 66], 5.90, 1.43, 38),
]:
    chord(notes, at, length)
    bass(root, at)
    tap(at, .12)

melody = [(2.40, 81, .24), (2.72, 78, .22), (3.03, 76, .19),
          (3.25, 83, .24), (3.58, 81, .20), (3.88, 78, .20),
          (4.10, 88, .24), (4.43, 86, .20), (4.72, 81, .19),
          (4.95, 85, .23), (5.28, 88, .23), (5.60, 81, .20),
          (5.90, 86, .23)]
for index, (at, note, gain) in enumerate(melody):
    p = -.22 if index % 2 == 0 else .22
    sound = pluck(note, .8, True)
    add(sound, at, gain, p, 'logo-melody' if index == 0 else None)
    add(sound, at + .18, gain * .18, -p)
    add(sound, at + .36, gain * .07, p)

for at in [2.65, 3.50, 4.35, 5.20]:
    t = np.arange(round(.055 * RATE)) / RATE
    noise = rng.normal(0, 1, len(t))
    noise = np.concatenate([[0.], np.diff(noise)])
    add(noise * np.exp(-t / .012) * np.minimum(1, t / .001), at, .012, .3)

# Resolve into the forest reveal, with a small stereo tail.
add(pluck(86, .98, True), 6.42, .13, 0, 'forest-reveal')
add(pluck(81, .8, True), 6.60, .05, .4)
dry = mix.copy()
for seconds, amount in [(.073, .09), (.131, .075), (.211, .055), (.347, .035)]:
    offset = round(seconds * RATE)
    mix[offset:] += dry[:-offset, ::-1] * amount
mix *= np.minimum(1, np.arange(N) / (RATE * .01))[:, None]
mix *= np.minimum(1, (N - 1 - np.arange(N)) / (RATE * .49))[:, None]
mix = np.tanh(mix * 1.15)
mix *= min(.78 / np.max(np.abs(mix)), .13 / np.sqrt(np.mean(mix ** 2)))
pcm = (mix * 32767).astype('<i2')
output = ROOT / 'apps/web/public/oleaf/sounds/07-welcome-oleaf.mp3'
master = ROOT / '.risk/welcome-058-master.wav'
master.parent.mkdir(parents=True, exist_ok=True)
output.parent.mkdir(parents=True, exist_ok=True)
with wave.open(str(master), 'wb') as wav:
    wav.setnchannels(2)
    wav.setsampwidth(2)
    wav.setframerate(RATE)
    wav.writeframes(pcm.tobytes())
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(master), '-map_metadata', '-1',
                '-codec:a', 'libmp3lame', '-b:a', '160k', '-ar', str(RATE),
                str(output)], check=True)
report = dict(original=True, sampledMusic=False, narration=False, seconds=SECONDS,
              sampleRate=RATE, channels=2, peakDbfs=round(20 * math.log10(np.max(np.abs(mix))), 2),
              rmsDbfs=round(20 * math.log10(np.sqrt(np.mean(mix ** 2))), 2),
              bytes=output.stat().st_size, events=events,
              firstAudibleSeconds=round(np.flatnonzero(np.max(np.abs(mix), axis=1) > .001)[0] / RATE, 3),
              finalSample=float(np.max(np.abs(mix[-1]))))
(ROOT / '.risk/welcome-058-music.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
print(json.dumps(report))
