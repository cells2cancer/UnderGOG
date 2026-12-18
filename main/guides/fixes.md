## Start
### Nothing happens when you press Play
1. Wait a full minute. The first start can be slow while Windows checks the files.
2. Right-click the game in UnderGOG and pick **Verify integrity of files**. If something is missing or damaged, press **Repair**.
3. Restart the computer and try again.
4. Open the game's folder from UnderGOG, right-click the game's program, pick **Properties**, then **Compatibility**, and tick **Run this program as an administrator**.

### Windows or the antivirus blocks it
Antivirus programs sometimes take a game's file away because it looks unusual. Open **Windows Security**, then **Virus & threat protection**, then **Protection history**. If a file from the game is listed, pick **Restore**. Then use **Verify integrity of files** in UnderGOG.

### It says a DLL is missing
- **MSVCP** or **VCRUNTIME** in the name: install Microsoft's Visual C++ Redistributable. GOG usually puts a copy in the game's folder, in a folder named `_CommonRedist`, `redist` or `__redist`.
- **d3dx9**, **xinput1_3** or **XAudio2** in the name: install the DirectX End-User Runtimes from the same kind of folder.
- **steam_api** or **Galaxy** in the name: a game file was removed. Use **Verify integrity of files**, then **Repair**.

### It crashes while you play
1. Update your graphics driver from NVIDIA, AMD or Intel.
2. Turn off overlays such as Discord, GeForce Experience and the Xbox Game Bar.
3. Lower the graphics settings one step. If that helps, the graphics card was running out of memory or getting too hot.
4. If it always crashes in the same place, load an older save and try another way through.
5. If you added mods, take them out and test again.

### Saves disappear or won't save
- Windows **Controlled folder access** can stop games from writing to Documents. Look in **Windows Security**, **Ransomware protection**, and allow the game.
- If your Documents folder is kept in OneDrive, the game may save in one copy and look in another. Right-click the game's save folder and pick **Always keep on this device**.
- Don't put old games in `Program Files`. Windows can quietly redirect their saves to another folder.

## Dos
### It runs too fast or too slow
Press `Ctrl + F12` to speed up or `Ctrl + F11` to slow down, a few presses at a time. To make it stick, open the file ending in `.conf` in the game's folder and change the number after `cycles=`.

### No sound, or the wrong music
Open the game's folder and look for a **Setup** or **Settings** program. Choose **Sound Blaster 16** with address **220**, IRQ **7** and DMA **1**. Those are the numbers DOSBox uses.

### The picture is stretched or blurry
Open **Graphic Mode Setup** in the game's folder. Turn on **aspect correction** to get the right shape, and pick a **scaler** to make edges cleaner.

### The mouse is stuck in the window
Press `Ctrl + F10`.

### A window flashes and closes
The game's settings file may be damaged. Use **Verify integrity of files** in UnderGOG, then **Repair**.

## Old
### Wrong colors, a black screen or a tiny picture
1. Right-click the game's program, pick **Properties**, then **Compatibility**.
2. Pick **Change high DPI settings**, tick **Override high DPI scaling behavior** and choose **Application**.
3. Try **Run this program in compatibility mode for Windows XP (Service Pack 3)**.
4. If there is a second program in the folder for changing video settings, pick a resolution with the same shape as your screen.

### It runs much too fast
Old games often expect a 60 frames-per-second screen. Turn on **V-Sync** in the game, or limit the game to 60 frames per second in your graphics card's control panel.

### It stutters or freezes on new processors
Start the game, press `Ctrl + Shift + Esc`, find it under **Details**, right-click it, pick **Set affinity** and leave only one processor ticked. If that fixes it, the game doesn't cope with many cores.

### It asks for DirectPlay
Windows can add it. Open **Turn Windows features on or off**, open **Legacy Components** and tick **DirectPlay**.

### Movies don't play or the game stops at a video
Install the **Windows Media Player** optional feature if it's missing, and make sure the game's movie files weren't removed by using **Verify integrity of files**.

## General
### The picture doesn't fit the screen
Set the game to the same resolution as your desktop. If the resolution isn't in the list, pick one with the same shape: 1920 × 1080, 1600 × 900 or 1280 × 720 for a wide screen.

### It's choppy
1. Close other programs, browsers most of all.
2. Lower **shadows** and **anti-aliasing** first. They cost the most.
3. On a laptop, plug in the charger and set Windows to **Best performance**.
4. If the laptop has two graphics chips, open **Graphics settings** in Windows, add the game and choose **High performance**.

### No sound
Click the speaker by the clock and check that the right device is picked. Plug headphones in before you start the game, because many games only look once.

### The controller does nothing, or the view keeps drifting
- Plug it in before you start the game.
- If the view moves by itself when you are *not* using a controller, unplug every controller, steering wheel and joystick. Old games listen to all of them.
- Games made before about 2006 often only know older controllers. Playing with keyboard and mouse is safer there.

### Still stuck?
Save the exact words of the message you see. The GOG support page for the game and its forum are linked at the bottom of its page in UnderGOG, for when you have internet.
