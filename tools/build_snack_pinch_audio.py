"""Render the snack game's original dry foley. Requires NumPy and ffmpeg."""

from pathlib import Path
import subprocess

import numpy as np


RATE = 32000
ASSETS = Path(__file__).resolve().parents[1] / 'assets/res/snackPinchFeed'
# First take file, length, grain count, body/edge frequencies, body/treble mix.
MATERIALS = {
    'bun':    ('crisp',        .185, 16, 630, 3000, .54, .75),
    'burger': ('squish',       .205, 14, 645, 2630, .51, .65),
    'choco':  ('snap',         .151,  9, 600, 3160, .64, .72),
    'mochi':  ('mochi-press',  .157, 11, 760, 5050, .38, .89),
    'shroom': ('shroom-press', .165, 12, 600, 2840, .60, .67),
}


def noise_band(rng, length, center, octaves):
    """A broad material resonance, with a fresh noise realization on each take."""
    pad = 256
    freq = np.fft.rfftfreq(length + 2 * pad, 1 / RATE)
    shape = np.exp(-.5 * (np.log2(np.maximum(freq, 1) / center) / octaves) ** 2)
    data = np.fft.irfft(np.fft.rfft(rng.normal(size=length + 2 * pad)) * shape,
                        n=length + 2 * pad)[pad:pad + length]
    return data / np.sqrt(np.mean(data ** 2))


def render(food, profile, take, seed):
    _, duration, grain_count, body_freq, edge_freq, body_mix, treble_mix = profile
    rng = np.random.default_rng(seed)
    crumble = take == 2
    duration *= (1, .88, 1.23)[take]
    length = round(RATE * duration)
    time = np.arange(length) / RATE
    body = noise_band(rng, length, body_freq, .65)
    edge = noise_band(rng, length, edge_freq * rng.uniform(.94, 1.06), .59)
    treble = noise_band(rng, length, 8600 if food == 'mochi' else 6200, .47)

    # Finger pressure starts the sound immediately. Individual flecks give way
    # at different times, with softer and more widely spaced grains at the end.
    pressure = (1 - np.exp(-time / .0018)) * np.exp(-time / (duration * .27))
    signal = .16 * pressure * (body_mix * body + .50 * edge + .15 * treble)
    count = round(grain_count * (1.5 if crumble else 1))
    starts = np.sort(rng.beta(1.3, 1.8, count)) * duration * .86
    starts = np.r_[.0006, starts]
    for i, start in enumerate(starts):
        elapsed = np.maximum(time - start, 0)
        decay = rng.uniform(.0025, .009) * (1.23 if food == 'burger' else 1)
        strength = rng.uniform(.22, .83) * (1 - .56 * start / duration)
        if i == 0 or (crumble and i == count // 3):
            strength = 1.05
        envelope = (1 - np.exp(-elapsed / rng.uniform(.00022, .0011))) * np.exp(-elapsed / decay)
        signal += strength * envelope * (
            body_mix * body + rng.uniform(.73, 1.10) * edge + treble_mix * treble)
        # Brief inharmonic contact modes add a dry tick to fracture events.
        if food in ('choco', 'shroom', 'mochi') and strength > .42:
            resonance = rng.uniform(.70, 1.39) * edge_freq
            signal += (.28 * strength * envelope * np.exp(-elapsed / .0027)
                       * np.sin(2 * np.pi * resonance * elapsed))

    if crumble and food == 'shroom':
        for start in (duration * .66, duration * .78, duration * .88):
            elapsed = np.maximum(time - start, 0)
            signal += .24 * (1 - np.exp(-elapsed / .0005)) * np.exp(-elapsed / .0035) * (edge + treble)
    signal *= np.clip((duration - time) / .014, 0, 1)
    signal -= np.mean(signal)
    # Match takes in perceived level while leaving headroom for quick double taps.
    target = (.100 if crumble else .082) * (.73 if food == 'mochi' else 1)
    gain = min(target / np.sqrt(np.mean(signal ** 2)), .86 / np.max(np.abs(signal)))
    return (gain * signal).astype('<f4')


if __name__ == '__main__':
    for index, (food, profile) in enumerate(MATERIALS.items()):
        names = (profile[0], food + '-press-b', food + '-crumble')
        for take, name in enumerate(names):
            samples = render(food, profile, take, 17041 + index * 41 + take * 7)
            subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'f32le',
                            '-ar', str(RATE), '-ac', '1', '-i', 'pipe:0', '-map_metadata', '-1',
                            '-c:a', 'libmp3lame', '-b:a', '96k', str(ASSETS / (name + '.mp3'))],
                           input=samples.tobytes(), check=True)
