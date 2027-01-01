<p align="center"><img src="desktop/app/asdex.png" width="96" alt="Wigwag icon"></p>

<h1 align="center">Wigwag</h1>

<p align="center">Work ground and tower at New York Kennedy, by voice or keyboard.<br>A desktop simulator for Windows and Mac.</p>

![The surface radar, with aircraft taxiing to and from the runways](docs/scope.png)

You are the controller. Aircraft land, push back, call you and wait for an answer. Taxi them, cross runways, clear them to land and take off, and handle whatever goes wrong. It runs by itself, or alongside [vice](https://github.com/mmp/vice), where a friend works approach.

[Features](#features) · [Get it running](#get-it-running) · [First session](#first-session) · [Connect to other things](#connect-to-other-things) · [For developers](#for-developers) · [Credits](#credits)

## Features

| | |
|---|---|
| **Surface radar** | An ASDE-X style display with data blocks, runway safety alerts, closed areas and day and night colors |
| **Talk to pilots** | Hold a key and speak. Recognition and pilot voices both run on your computer |
| **Flight strips** | Bays for ramp, taxi, EDCT hold and each runway. Drag to sequence, click any field to edit |
| **Tower cab** | A 3D cab where the radar, strips and information screens really work |
| **Real weather** | Current METARs and ATIS for the New York airports, which also affect how aircraft perform |
| **Traffic management** | Ground stops, call for release, wheels-up times and gate holds |
| **Emergencies** | 16 kinds, with fire trucks and ambulances that respond |
| **More than one controller** | Split Tower, Tower Secondary and Ground between friends |

| Flight strips | Tower cab |
|---|---|
| ![Flight strip board](docs/strips.png) | ![Inside the tower cab](docs/cab.png) |

Kennedy is the only airport so far.

## Get it running

**[Download for Windows](https://github.com/Snafuski/Wigwag/releases/download/v0.2.0/Wigwag-windows.zip)** · **[Download for Mac](https://github.com/Snafuski/Wigwag/releases/download/v0.2.0/Wigwag-mac.zip)** · [All releases](https://github.com/Snafuski/Wigwag/releases)

The download is a small kit that builds the app on your computer.

| | Windows | Mac |
|---|---|---|
| **Needs** | Windows 10 (1803 or later) or 11, 64 bit | macOS 13 or later |
| **Downloads** | About 520 MB | About 500 MB |
| **Free disk space** | About 1.5 GB | About 1.3 GB |

**Windows**

1. Unzip `Wigwag-windows.zip`.
2. Double click `build-windows.cmd`. If Windows warns you, choose **More info**, then **Run anyway**.
3. When it says Done, open the new `Wigwag` folder and run `Wigwag.exe`.

**Mac**

1. Unzip `Wigwag-mac.zip` and open Terminal.
2. Type `bash` and a space, drag `build-mac.command` into the window, and press Return.
3. When it says Done, open `Wigwag.app`.

The app is not signed, so your computer may warn you the first time.

### Make the kits from source

On a Mac or Linux, with Python 3.9 or later and Node 18 or later:

```bash
git clone https://github.com/Snafuski/Wigwag.git
```

```bash
cd Wigwag && ./setup.sh
```

```bash
./build.sh kits
```

This puts `Wigwag windows.zip` and `Wigwag mac.zip` in the `kits` folder.

### Just want a look?

After `./setup.sh`, open `sim/asdex_jfk.html` in Chrome. It has the simulator without speech recognition, pilot voices or connections to other programs.

## First session

Wigwag starts paused, with no aircraft.

1. Open **Simulation** and choose runways and traffic.
2. Press play in the top bar. Calls show up under **Messages**.
3. Answer by typing the callsign and a command, or by voice.

| Type | Say |
|---|---|
| `DAL123 CL` | "Delta 123, cleared to land" |
| `DAL123 T RAMP A` | "Delta 123, taxi to the ramp via Alpha" |
| `DAL123 T 31L B MB` | "Delta 123, runway 31 left, taxi via Bravo, Mike Bravo" |
| `DAL123 X 31L` | "Delta 123, cross runway 31 left" |
| `DAL123 HP` | "Delta 123, hold position" |

To use your voice, open **Settings > Speaking** and download the recognition model (482 MB, once). Then hold Right Control while you talk. The keyboard button in the top bar lists every command.

The full manual comes with each kit: [Windows](desktop/windows/README.txt) · [Mac](desktop/mac/README.txt)

## Connect to other things

- **vice:** works with release 0.15.6 only. Arrivals and departures come from your vice session.
- **Friends:** one person hosts, the others join with an address and a code. Everyone needs the same version of Wigwag.
- **Microsoft Flight Simulator 2024 (trial, Windows only):** shows Wigwag's traffic in the sim. Needs the FSLTL traffic models.
- **Discord:** can show your position and runways on your profile. Off unless you turn it on.

## For developers

| Folder | What is in it |
|---|---|
| `sim/src` | The simulator: one page, one script |
| `sim/airports` | Airport files: map, gates, traffic, procedures. [How they work](sim/airports/README.txt) |
| `sim/map-tools` | Scripts that made and corrected the map |
| `cab` | The 3D tower cab |
| `desktop` | The Electron app, the Windows installer and the Windows and Mac kits |
| `msfs` | The Flight Simulator tower and toolbar button |
| `tests` | Tests, run in a real browser |

```bash
./build.sh
```

```bash
.venv/bin/python tests/run.py
```

Add `full` to the second command to run the slow tests too. `sim/airports/KJFK-MSFS`, both `map.json` files and `desktop/app/web/index.html` are written by the build, so change their sources instead.

Bug reports and changes are welcome: see [Contributing](CONTRIBUTING.md).

## Credits

- **Map:** FAA airport diagram and terminal charts. Building outlines and service roads © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the Open Database License.
- **[vice](https://github.com/mmp/vice):** the program Wigwag connects to, and the source of the tower radar maps, the weather archive and the scenario data.
- **Speech:** [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx), Kokoro voices, NVIDIA Parakeet and [whisper.cpp](https://github.com/ggml-org/whisper.cpp).
- **App:** [Electron](https://www.electronjs.org), [three.js](https://threejs.org) and [node-simconnect](https://github.com/EvenAR/node-simconnect) (LGPL 3.0).

Bundled components keep their own licenses, found beside them in the source.

## License

Copyright © 2026 Snafuski. Wigwag is free software under the [GNU General Public License, version 3](LICENSE). You can use, change and share it, but if you pass on a version of it, you have to share its source under the same license. It comes with no warranty.

The OpenStreetMap data and the bundled components keep their own licenses, as listed under [Credits](#credits).

Wigwag is for entertainment, not for real air traffic control or training. It is not affiliated with the FAA, the Port Authority of New York and New Jersey, or vice.
