<p align="center"><img src="assets/icon.png" width="104" alt=""></p>
<h1 align="center">UnderGOG</h1>
<p align="center"><b>Your own GOG games, in one place at home.</b><br>A library to browse, install and play from, a server to share it with the family, and a page to download from on any phone.</p>

<p align="center"><img src="docs/pictures/cover.webp" alt="The UnderGOG library on a computer and on a phone"></p>

## Download

| | For | Windows | Linux |
| --- | --- | --- | --- |
| **UnderGOG** | Everyone who wants to play | [**Download the app**](https://github.com/cells2cancer/UnderGOG/raw/main/downloads/UnderGOG-Setup.exe) | [**Download the app**](https://github.com/cells2cancer/UnderGOG/raw/main/downloads/UnderGOG-Linux.run) |
| **UnderGOG Server** | The one computer that holds the games | [**Download the server**](https://github.com/cells2cancer/UnderGOG/raw/main/downloads/UnderGOG-Server-Setup.exe) | [**Download the server**](https://github.com/cells2cancer/UnderGOG/raw/main/downloads/UnderGOG-Server-Linux.run) |

**Windows 10 or later.** Windows may say it protected your PC, because the app has no paid certificate. Click **More info**, then **Run anyway**.

**Linux, 64-bit Intel or AMD.** Open a terminal in your Downloads folder and run one of these. No password is needed.

```
bash UnderGOG-Linux.run
bash UnderGOG-Server-Linux.run
```

- It opens with the games that have a real Linux version. One click shows the Windows games too.
- Windows games run through [Wine](https://www.winehq.org). If it's missing, UnderGOG shows the command that installs it.
- Would you rather set games up yourself? **Only download** saves the installer files and stops there.
- [**Playing your games on Linux**](docs/linux.md) explains Wine, Proton and the other ways to run Windows games, and what to do when one won't start.
- The server also works on a computer with no screen. It starts by itself and prints the connect code. `undergog-server --status` shows it again, and `undergog-server --folder=/path/to/GOG-Backup` picks the backup.
- To remove either one, add `--uninstall` to the same command.

Then, on either system:

1. Open **UnderGOG**.
2. Choose **Connect to a server** and type the six numbers from the server window. Or choose **Use a folder** if the backup is on this computer.
3. Pick a game, press **Install**, then **Play**.

The full guide is built in: **Settings**, then **Open the guide**.

## Every game has its own page

Screenshots, the full description and patch notes, with manuals, soundtracks, videos and wallpapers one click away. Everything is saved, so it works without internet.

<p align="center"><img src="docs/pictures/game.webp" alt="A game's page, with its extras"></p>

## A guide for every game, and a walkthrough where there is one

Controls, how to play, crafting, cheats and fixes, in one window you can search. A **Walkthrough** button gives step-by-step help for when you're stuck: quest by quest, mission by mission or level by level. A game with no walkthrough doesn't show the button. Everything is saved on your computer or your server, so it works with no internet. New games get theirs by themselves. Each guide is one ordinary web page with its pictures inside, so it also opens in any browser with no UnderGOG at all: the folder for reinstalling without internet has a `Game guides.html` that lists them.

<p align="center"><img src="docs/pictures/game-guide.webp" alt="A game guide open at its fixes"></p>

## One computer shares, everyone plays

UnderGOG Server sits on the computer with the backup. Others type a code once. It answers only on your home network, and nobody can change or delete anything.

<p align="center"><img src="docs/pictures/server.webp" alt="The server window and the connect code"></p>

## Any browser will do

Open the server's address on a phone, tablet or another computer to look through the library and download installers and extras.

<p align="center"><img src="docs/pictures/browser.webp" alt="The library in a browser, on a computer and on a phone"></p>

## Free games too

Some good games cost nothing and aren't on GOG. In **Settings**, under **Free games**, one click adds one to your library. UnderGOG fetches it from the people who make it, checks it against their own checksum, and keeps it beside your GOG backup, or on your server for everyone at home. From then on it installs, updates and plays like any other game, with no internet.

The first one is [**Luanti**](https://www.luanti.org), the free block-building game that used to be called Minetest. It comes with three games to play in it (Mineclonia, VoxeLibre and Minetest Game), a guide with the controls and commands, and your worlds stay put when it updates or is uninstalled.

**One world for everyone at home.** UnderGOG Server on Windows can keep a Luanti world open on the server computer. Press **Start the world** in its window. On every other computer, Luanti's page gets a **Join** button that goes straight in. The server window shows who is playing, keeps the computer awake while they do, saves a copy of the world after they leave, and opens the world again by itself the next time it starts. Only computers on your home network can get in.

## And more

<table>
<tr><td width="50%"><img src="docs/pictures/profile.webp" alt="Profile page"><br><b>Your own profile.</b> Play time, ratings and reviews stay on your computer. Nobody else on the server sees them.</td><td width="50%"><img src="docs/pictures/filter.webp" alt="Filters"><br><b>Find the right game.</b> Filter by type, players and what you haven't played yet.</td></tr>
<tr><td><img src="docs/pictures/own-games.webp" alt="Adding your own games"><br><b>Two accounts, one library.</b> Add your own GOG backup next to the family's.</td><td><img src="docs/pictures/extras-all.webp" alt="All extras"><br><b>Every soundtrack and manual</b> in one list.</td></tr>
</table>

Also: verify and repair, automatic save backups, screenshots with a key you choose, collections, series, custom artwork, and an **Update** button when there's a new version.

## Good to know

- **Reinstalling without internet:** the server keeps a folder called `UnderGOG Offline Install` next to the backup, with both installers, every guide, picture and wiki, and the settings. A fresh install finds it and puts everything back.
- Parts of the guides come from PCGamingWiki, Wikipedia and StrategyWiki. Walkthroughs also come from UESP, DoomWiki.org and game wikis on Fandom and wiki.gg. UnderGOG only copies from wikis that say their pages may be copied, fetches them on your own computer, credits them in every guide, and doesn't keep copies here. A few games have no such walkthrough. For those you can add your own: a text file or a web page you saved yourself. It's kept in the game's guide for your own use at home, and nothing in it can run.

- Free games are downloaded on your own computer from their official places: Luanti from its releases on GitHub, its games from Luanti's ContentDB. None of them are kept here. Luanti's logo is by erle and its pictures come from the Luanti project, under the Creative Commons BY-SA licenses. The cover and page logo here are made from that logo and are shared under CC BY-SA 3.0 as well.
- It reads a backup made with [gogrepoc](https://github.com/kalanyr/gogrepoc). You need your own GOG account and games. No games are included here.
- It never uses GOG Galaxy, and there's no account to make.
- The games in these pictures are invented.

<details>
<summary><b>For whoever works on the code</b></summary>

```
npm install
npm start           # run the app
npm run dist        # build both setup files
```

| Folder | What it holds |
| --- | --- |
| `main/` | The engine. `boot.js` starts the newest version on the computer, then `main.js` or `server-main.js`. `guides/walk.txt` lists where each game's walkthrough comes from. `free.js` is the list of free games and how each is fetched, `pack.js` installs a game that is a plain zip, `host.js` keeps a Luanti world open on the server |
| `renderer/` | The windows. `web/` is the browser version, `guide/` the built-in guide |
| `downloads/` | The finished setup files |
| `updates/` | What the Update button reads |
| `tools/` | `make-update.js`, the guide's source (`guide/linux.py` builds the Linux page from `docs/linux.md`), the pictures, and innoextract 1.9 by Daniel Scharrer |
| `test/` | Tests. They need Linux, Xvfb and Wine. The two about hosting a world (`host.js`, `host-ui.js`) run a real Luanti: build one and point `UC_LUANTI` at it |

**Publishing an update:** raise `version` in `package.json`, run `node tools/make-update.js "What changed" "Another change"`, commit and push to `main`. Both programs look at `updates/latest.json` every few hours and show the Update button. If Electron or koffi changed, set `updateNeeds` in `package.json` to the new version and replace the files in `downloads/` as well.

Settings, artwork and play time live in `%APPDATA%\UnderGOG`.

**Games that aren't from GOG** live in `Other games` inside the backup folder, beside `Games` and `Tool`, one folder each. A `!game.json` in it names the game and the zip files that hold it (`packages`: `file`, `name`, `version`, `kind` base or dlc, `into`, `anchor`, `start`), and `!art` holds its pictures. `free.js` writes these for the games it fetches. `node test/free.js` and `node test/free-ui.js` test all of it against a pretend GitHub and ContentDB.
</details>

Not affiliated with GOG or Valve. Series lists come from Wikidata. Artwork and descriptions come from GOG's public pages.
