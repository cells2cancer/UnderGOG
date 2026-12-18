# UnderGOG

A Steam-style library for your own GOG backup, with an optional home server. Self-contained: no accounts and no GOG Galaxy.

- **UnderGOG** is the app. It shows, installs, verifies and plays your games, and opens their manuals, soundtracks and other extras. It reads a backup folder directly, or connects to a server.
- **UnderGOG Server** runs on the computer that holds the backup and shares it with UnderGOG on your home network.

It expects a backup made with [gogrepoc](https://github.com/kalanyr/gogrepoc). Windows 10 or later.

## Build

```
npm install
npm start           # run the app from source
npm run dist        # build both Windows installers
```

The installers end up in `dist/` and `dist-server/`.

## What's where

| Folder | What it holds |
| --- | --- |
| `main/` | The engine. `main.js` starts the app, `server-main.js` starts the server |
| `renderer/` | The windows |
| `assets/` | Icons |
| `tools/innoextract/` | Reads GOG installers (innoextract 1.9 by Daniel Scharrer, license inside) |
| `test/` | A made-up library and the tests. They need Linux, Wine and two small test installers |

Your settings, artwork and play time live in `%APPDATA%\UnderGOG`, not in this code.

Not affiliated with GOG or Valve. Series lists come from Wikidata; artwork and descriptions come from GOG's public pages.
