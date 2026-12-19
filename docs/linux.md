# Playing your games on Linux

<!-- The same text is inside UnderGOG: Settings, Where games install, How Windows games work on Linux. Built into the app by tools/guide/linux.py. -->

## Start here

There are two kinds of games in your library on Linux.

| | What it is | What you need |
| --- | --- | --- |
| **Linux version** | Made for Linux. GOG gives you a file that ends in `.sh`. | Nothing extra |
| **Windows version** | Made for Windows. GOG gives you a `.exe`, sometimes with `.bin` files. | Wine, or something built on it |

**The easy way:**

1. Install Wine once. The command for your Linux is under [Install Wine](#install-wine).
2. Open the game in UnderGOG and press **Install**.
3. Press **Play**.

UnderGOG picks the Linux version when your backup has one. For anything else it uses Wine, in a folder of its own.

**The do-it-yourself way:** press **Only download** in the Install window. You get the installer files in a folder, and nothing else happens. Then use any of the tools on these pages.

## Install Wine

Wine lets Windows programs run on Linux. It's free, and it doesn't need a copy of Windows.

Open a terminal and run the line for your Linux.

| Your Linux | Command |
| --- | --- |
| Ubuntu, Linux Mint, Debian, Pop!_OS | `sudo dpkg --add-architecture i386 && sudo apt update && sudo apt install wine wine32` |
| Fedora | `sudo dnf install wine` |
| Arch, Manjaro, EndeavourOS, CachyOS | `sudo pacman -S wine` |
| openSUSE | `sudo zypper install wine` |
| Bazzite, SteamOS | You can't add it the normal way. Use [Lutris, Heroic or Bottles](#other-launchers) instead |

Check that it works:

```
wine --version
```

UnderGOG notices Wine by itself. You don't have to restart it.

**About the i386 part:** GOG's installers are 32-bit programs. On Ubuntu and Debian, the 32-bit half of Wine is a separate package called `wine32`. Without it, installers stop with an error.

## Which Wine version

Any Wine from version 9 on is fine for most GOG games. If a game has trouble, a newer Wine is the first thing to try.

| Name | What it is | Pick it when |
| --- | --- | --- |
| **From your Linux** | The one the commands above install. It can be a year or more behind. | You want the easy way |
| **Stable** | One big release each January. Wine 11 came out in January 2026. | You want a current one that rarely changes |
| **Development** | A new one about every two weeks. | Stable doesn't run your game, and you want the newest fixes |
| **Staging** | Development plus fixes that are still being tested. | Someone on ProtonDB or WineHQ says it helps your game |
| **Proton** | Valve's Wine for games, made for Steam. It comes with the graphics parts built in. | Newer 3D games |
| **GE-Proton** | Proton with extra fixes and video support, made by a volunteer. | Intro videos or cutscenes don't show |

Stable, development and staging come from WineHQ. Its [download page](https://gitlab.winehq.org/wine/wine/-/wikis/Download) has steps for each Linux. Install only one of them at a time.

**What changed in Wine 11:** 32-bit games run without any 32-bit Linux packages when Wine was built the new way. With a Linux kernel from 6.14 on, many games also run smoother.

## Graphics

### Update your graphics driver first

Most game problems on Linux are an old or missing graphics driver.

- **AMD and Intel:** the driver is already part of Linux. Keep the system updated.
- **NVIDIA:** install NVIDIA's own driver. On Ubuntu and Mint, open **Driver Manager** or **Additional Drivers**. On Fedora, it's in the RPM Fusion collection.

To see if it's ready for newer games, install `vulkan-tools` and run:

```
vulkaninfo --summary
```

It should name your graphics card. If it only says `llvmpipe`, the driver is missing.

### DXVK and VKD3D-Proton

Windows games draw with DirectX, and Linux uses Vulkan. These two translate between them, and they are much faster than plain Wine.

| Part | For games that use |
| --- | --- |
| **DXVK** | DirectX 8, 9, 10 and 11 |
| **VKD3D-Proton** | DirectX 12 |

Proton, Lutris, Heroic and Bottles have them built in. Plain Wine doesn't. To add DXVK to the place where UnderGOG keeps its Windows games, close UnderGOG and run:

```
WINEPREFIX="$HOME/.config/UnderGOG/wine" winetricks dxvk
```

Older 2D games don't need it, and some run better without it.

## Where things are

Wine keeps a pretend Windows drive in a folder. People call that folder a **prefix**.

| | Folder |
| --- | --- |
| UnderGOG's Wine folder | `~/.config/UnderGOG/wine` |
| Its drive C: | `~/.config/UnderGOG/wine/drive_c` |
| Saves of most Windows games | `~/.config/UnderGOG/wine/drive_c/users/<your name>`, in Documents, Saved Games or AppData |
| Installed games | Where you chose in UnderGOG: **Settings**, then **Where games install** |
| Files from **Only download** | `Installers`, inside that same folder |

Your own `~/.wine` is never touched.

**To change Wine's settings for UnderGOG's games:**

```
WINEPREFIX="$HOME/.config/UnderGOG/wine" winecfg
```

**To start over:** close UnderGOG and rename `~/.config/UnderGOG/wine`. A new one is made next time. Back up your saves first, because many live in there. UnderGOG's **Save backups** does that for you.

## Set a game up yourself

Press **Only download** in the Install window. The files land in a folder named after the game.

### Keep all the files together

Big games come as one `.exe` and several `.bin` files. The `.exe` needs the others next to it. Don't move or rename one of them alone.

### Linux version (.sh)

```
bash name_of_the_file.sh
```

It asks where to put the game. Afterwards, start it with `start.sh` in that folder.

### Windows version, with plain Wine

A folder for each game keeps them from getting in each other's way.

```
export WINEPREFIX="$HOME/Games/wine/my-game"
wine setup_my_game.exe
```

When it's done, start the game:

```
cd "$WINEPREFIX/drive_c/GOG Games/My Game"
wine Game.exe
```

### Windows version, with Proton

You don't need Steam for this. A small program called **umu** runs Proton by itself. On Arch it's in the normal software list as `umu-launcher`. If your Linux doesn't have it, get it from its [page](https://github.com/Open-Wine-Components/umu-launcher/releases).

```
export WINEPREFIX="$HOME/Games/proton/my-game"
export GAMEID=umu-default STORE=gog PROTONPATH=GE-Proton
umu-run setup_my_game.exe
```

It downloads the newest GE-Proton the first time, so that once needs internet. Start the game the same way, with the game's own `.exe`.

### Put it back in UnderGOG

Save the commands that start your game in a file, such as `my-game.sh`:

```
#!/bin/bash
export WINEPREFIX="$HOME/Games/proton/my-game"
export GAMEID=umu-default STORE=gog PROTONPATH=GE-Proton
cd "$WINEPREFIX/drive_c/GOG Games/My Game"
exec umu-run Game.exe
```

Allow it to run:

```
chmod +x my-game.sh
```

Then right-click the game in UnderGOG and choose **Properties**, then **Installed files**. Press **It is installed, let me find it…** and pick that file. **Play** now starts it, and your play time counts.

## Other launchers

These are free, and they all work with files from **Only download**. They bring Proton and the graphics parts along, so you don't set those up by hand.

| Program | Good to know |
| --- | --- |
| **Lutris** | Has ready-made install scripts for many GOG games, and it asks for the files you downloaded. Also runs DOS games and other consoles. |
| **Heroic** | The simplest to look at. Use **Add Game** for something you downloaded. |
| **Bottles** | Makes a separate "bottle" for each game, with many switches to try. |
| **Steam** | **Games**, then **Add a Non-Steam Game**. In its **Properties**, under **Compatibility**, choose a Proton version. |

On Bazzite and SteamOS, get them from the software store (Flathub).

**Heroic and games in several parts:** its installer window may not find the `.bin` files. If it says a file is missing, put every file of the game together inside Heroic's folder for that game, then run the `.exe` from there.

**Steam and installers:** add the `setup_….exe` first and run it once. Then change the same entry so it points to the installed game.

Heroic and Lutris can also sign in to GOG and download from there. With your own backup you don't need that.

## Old games

Many old GOG games are DOS or adventure games with a free program around them. That free program has a Linux version, and it usually runs better than going through Wine.

| Kind of game | Use this on Linux |
| --- | --- |
| DOS games (a `DOSBOX` folder in the game) | [DOSBox Staging](https://www.dosbox-staging.org) |
| Point-and-click adventures (a `ScummVM` folder in the game) | [ScummVM](https://www.scummvm.org) |
| Doom, Heretic, Hexen | [GZDoom](https://zdoom.org) or [UZDoom](https://github.com/UZDoom/UZDoom) |
| Morrowind | [OpenMW](https://openmw.org) |
| Baldur's Gate, Icewind Dale and Planescape (the first versions) | [GemRB](https://gemrb.org) |
| Heroes of Might and Magic III | [VCMI](https://vcmi.eu) |
| Quake and Quake II | [vkQuake](https://github.com/Novum/vkQuake), [Yamagi Quake II](https://www.yamagi.org/quake2/) |
| RollerCoaster Tycoon 2 | [OpenRCT2](https://openrct2.org) |

Install the Windows version in UnderGOG first. Then point the free program at the game's folder.

**Windows 95 and 98 games** often want something older. In `winecfg`, add the game's `.exe` under **Applications** and pick **Windows 98** or **Windows XP** for it.

## Will my game run?

Look the game up before you spend time on it.

| Where | What it tells you |
| --- | --- |
| [ProtonDB](https://www.protondb.com) | What people say about the Steam version with Proton. The GOG version usually acts the same. |
| [WineHQ AppDB](https://appdb.winehq.org) | The same for plain Wine. Good for old games. |
| [PCGamingWiki](https://www.pcgamingwiki.com) | Fixes, save places and settings |
| [Are We Anti-Cheat Yet?](https://areweanticheatyet.com) | Online games with anti-cheat |

ProtonDB's grades: **Platinum** works right away, **Gold** works after small changes, **Silver** has small problems, **Bronze** has big ones, **Borked** doesn't run.

**What can't work:** some online games block Linux on purpose with their anti-cheat. No Wine version changes that. Single-player GOG games have no copy protection, so this is rarely a problem for them.

**What's different from Windows:** GOG Galaxy features like cloud saves and achievements aren't there. UnderGOG doesn't use Galaxy on any system.

## When something goes wrong

### The installer stops right away
On Ubuntu, Mint and Debian, the 32-bit part of Wine is usually missing. Run the full line under [Install Wine](#install-wine), then press **Retry** in UnderGOG.

### The installer stops halfway
Check the free space. A game needs room for its installer and for itself at the same time. Then check that no `.bin` file is missing: in UnderGOG, open the game's **Properties**, then **Backup files**.

### The quiet install doesn't work
In the Install window, open **More options** and turn on **Show GOG's own installer window**. Then click through it yourself.

### Black screen, or the game closes
1. Update your graphics driver.
2. Try a newer Wine, or Proton.
3. Add DXVK. If it's already there and the game is old, try without it.

### Videos are black or show colored bars
Use GE-Proton. It has the video parts that plain Wine leaves out.

### The game needs .NET, Visual C++ or DirectX files
Install **winetricks** with your software manager, then add the part the game asks for:

```
WINEPREFIX="$HOME/.config/UnderGOG/wine" winetricks vcrun2022
```

Others that help often: `d3dx9`, `d3dcompiler_47`, `dotnet48`, `corefonts`, `quartz`. Add one at a time, and only when a game needs it.

### The screen is too small, or stuck at the wrong size
Run `winecfg` as shown under [Where things are](#where-things-are). On the **Graphics** tab, turn on **Emulate a virtual desktop** and type your screen's size.

### No sound, or it crackles
Run `winecfg`, open the **Audio** tab and press **Test Sound**. For crackling, start the game with `PULSE_LATENCY_MSEC=60` in front of the command.

### The controller isn't seen
Start the controller before the game. Run `wine control joy.cpl` to see whether Wine finds it. Steam can help with stubborn ones, when you add the game there.

### It's slow
Check that the game uses your real graphics card (see [Graphics](#graphics)). Feral's **gamemode** can help on laptops: put `gamemoderun` in front of the command.

### The game is stuck and won't close
```
WINEPREFIX="$HOME/.config/UnderGOG/wine" wineserver -k
```

This closes every Windows game that UnderGOG started.

### Linux version: something is missing
Some older Linux games were made for older systems, and look for files yours no longer has. Start `start.sh` in a terminal to see what it asks for. When it's too much trouble, install the Windows version instead. In the Install window you can choose.

## Get Linux versions in your backup

Out of the box, gogrepoc on a Windows computer only downloads Windows installers. GOG has a Linux version of some games, and they can sit next to the Windows ones.

### With the button
On the computer with the backup, open **UnderGOG Server** and find **Linux versions**. Press **Add the Linux versions…**. It shows what it will download, how big it is, and what changes in your backup file. Nothing happens until you agree.

### By hand
In your backup file, find the line with `gogrepoc.py update` and add the systems you want:

```
python gogrepoc.py update -os windows linux
```

That gets Linux versions for new and updated games. For the ones you already have, run this once:

```
python gogrepoc.py update -full -os windows linux
```

Then run the download as always. If that line has `-os windows` in it, add `linux` there too.

UnderGOG finds the new files by itself.

## Which Linux for games

Any current Linux plays games. These make it easier:

| Linux | Why |
| --- | --- |
| **Linux Mint** | The easiest switch from Windows. It's calm and changes slowly. |
| **Fedora KDE** | Newer drivers and Wine, and still simple. |
| **Bazzite** | Made for games, with everything set up. Also good for a TV or a handheld. You can't install Wine the normal way on it, so use Lutris or Heroic. |
| **CachyOS, EndeavourOS** | The newest of everything, for people who like to tinker. |

A newer Linux usually matters more than which one. It brings newer graphics drivers and a newer Wine.

UnderGOG itself was tested on Ubuntu 24.04. It's made to run on any 64-bit Linux for Intel and AMD computers.
