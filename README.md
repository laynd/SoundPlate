# Sound Plate

A simulated metal plate that vibrates with sound, covered in up to 8 million grains of sand. The sand gathers where the plate stays still and draws Chladni patterns. Patterns can be turned into 3D bodies and saved as STL files.

![A sand pattern, a body made from a song, and a body made from sand grains](docs/examples.png)

## Run it

Download `sound-plate.html` and open it in a current version of Chrome or Edge. There is nothing to install. It runs on the graphics card through WebGPU; the card in use is shown at the bottom left.

## Sound

- **Tone**: pick a frequency, or step from one plate pattern to the next.
- **Song**: open an audio file, or drop it on the window.
- **Mic** and **PC sound**: react to the microphone, or to music playing in another app.

"Raise pitch" moves the sound up by octaves before it reaches the plate, which draws finer patterns. It does not change what you hear.

## 3D bodies

- **Stacked patterns**: each layer is the pattern for one moment of a song, or one step of a rising tone.
- **Raised tile**: the current pattern raised on a flat tile.

"Sand grains" shapes the body from the simulated sand. "Smooth calculation" uses the plate's vibration directly and gives cleaner surfaces.

STL files are in millimetres. They hold the pure shape with no adjustments for printing, so a body can include loose pieces. Stacked bodies on a 4 inch plate have 0.4 mm detail.

## How it works

- The patterns come from the vibration modes of a thin plate with free edges (Kirchhoff plate theory, Poisson's ratio 0.3): a Ritz solution for the square plate and Bessel functions for the round one.
- The plate's response to each note is the sum of its modes, with damping, for the chosen metal, thickness, size and shaking point.
- Each grain is thrown up where the plate moves, falls back, and slides down piles that are too steep. Grains do not collide with each other, and loudness is evened out so that quiet notes still form patterns.
- Bodies are meshed with marching cubes in a background worker.

## Change it

The source is in `src/`. After an edit, run `python src/build.py` to rebuild `sound-plate.html`. It needs only Python.

| File | Holds |
|---|---|
| `page.html` | Layout and styles |
| `app.js` | Plate, sound, body building, controls |
| `gpu.js` | WebGPU shaders and drawing |
| `worker.js` | Meshing and STL export |
| `modes.py` | Computes the plate modes into `modes.json` (needs NumPy and SciPy; rerun only to change the plate theory) |
