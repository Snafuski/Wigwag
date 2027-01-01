# Contributing to Wigwag

Bug reports, corrections and code are all welcome. You don't need to write code to help: if you know how Kennedy really works, telling us what is wrong is just as useful.

## Report a bug

[Open an issue](https://github.com/Snafuski/Wigwag/issues/new) and include:

- what you did, what you expected and what happened instead
- the callsign, runway and taxiways involved
- the exact command you typed, or what you said and what **Messages** shows it heard
- Windows or Mac, and whether you were connected to vice, Flight Simulator or another controller
- a screenshot, if it is something you can see

If something about the airport or the phraseology is wrong, say how you know: a chart, an FAA order or a recording helps a lot.

Check screenshots and logs before posting them. Issues are public, so leave out join codes, addresses and anything else private.

## Change the code

You need Python 3.9 or later and Node 18 or later, on a Mac or Linux.

1. Fork the repo and clone your fork.
2. Run `./setup.sh` once.
3. Make your change on a new branch.
4. Run `./build.sh`, then open `sim/asdex_jfk.html` in Chrome to try it.
5. Run the tests:

   ```bash
   .venv/bin/python tests/run.py
   ```

   If you changed how traffic moves, run the slow ones too:

   ```bash
   .venv/bin/python tests/run.py full
   ```

6. Open a pull request that says what changed and why. For a bug fix, add a test that fails without it if you can.

For anything large, open an issue first so we can agree on the approach.

## Where to make changes

The build writes some files, so edits to them are lost. Change the source instead:

| To change | Edit | Not |
|---|---|---|
| The simulator | `sim/src/` | `sim/asdex_jfk.html`, `desktop/app/web/index.html` |
| The Kennedy map | `sim/data/jfk_airport.json` | `map.json` |
| The tower cab | `cab/cab.js`, `cab/outside.js` | `cab/cab.bundle.js` |

[sim/airports/README.txt](sim/airports/README.txt) explains the airport files.

## Make a release

Wigwag finds new versions by reading this repo's releases, so the names have to match exactly:

1. Set the new `version` in `desktop/app/package.json`. If the Electron version in `build-windows.ps1` changes, change `shell` too: installed copies are then sent to the installer.
2. Run `./build.sh kits`. The Windows installer also needs Mono (`mcs`) and ImageMagick.
3. Publish a release tagged `v` and that version, such as `v0.3.0`, with `Wigwag-Setup.exe`, `Wigwag-windows.zip` and `Wigwag-mac.zip` attached.

Pre-releases are offered too. Drafts are not.

## License

Wigwag is under the [GPL-3.0](LICENSE). By contributing, you agree that your work is shared under the same license. Only send in work you have the right to share, and say where any data, charts or code from elsewhere came from.
