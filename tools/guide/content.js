// The guide's words. i: picture name, spots: numbered points on a picture [x%, y%, title, text].
const FACE = { play: 'library', host: 'server', web: 'web-games', folder: 'game' };
const PATHS = {
  play: { name: 'Play on my computer', sub: 'Someone at home already runs the server', steps: [
    { t: 'Get everything out of the zip', x: 'Right-click <b>UnderGOG-Setup.zip</b> and choose <b>Extract All</b>, then <b>Extract</b>. A normal folder opens with the setup file inside.', tip: 'Opening the setup file from inside the zip often fails. Extract first.' },
    { t: 'Run UnderGOG-Setup', i: 'warning', x: 'Double-click <b>UnderGOG-Setup.exe</b>. If a blue box says Windows protected your PC, click <b>More info</b>, then <b>Run anyway</b>.', tip: 'Windows shows that for any app without a paid certificate. UnderGOG installs by itself and opens when it’s done. This picture is a drawing; the real box looks a little different.' },
    { t: 'Choose “Connect to a server”', i: 'welcome', x: 'UnderGOG asks where your games are. The server is the computer at home that holds them.', tip: 'Be on the home Wi-Fi. It can’t connect from somewhere else.' },
    { t: 'Find the six numbers', i: 'server-code', x: 'On the computer that holds the games, open <b>UnderGOG Server</b>. The connect code is in the top right corner.', tip: 'No window? Look for the purple icon by the clock, sometimes behind the little arrow.' },
    { t: 'Type the code', i: 'connect', x: 'The server shows up by itself. Type the six numbers and press <b>Connect</b>. You only do this once.', tip: 'Nothing in the list? Press <b>Type an address instead</b> and type the address from the server window.' },
    { t: 'Pick a game and press Install', i: 'game-install', x: 'Click any cover, then the blue <b>Install</b> button. Check the list and press <b>Install</b> again.', tip: 'Windows may ask for permission once. That’s GOG’s own installer. Say yes.' },
    { t: 'Press Play', i: 'play', x: 'The button turns green when the game is ready. Your play time starts counting on its own.', tip: 'That’s it. You’re set up.' } ] },
  host: { name: 'Share my games', sub: 'Set up the computer that holds the GOG backup', steps: [
    { t: 'Go to the computer with the backup', x: 'Use the one whose drive holds your GOG backup folder, the one with <b>Games</b> and <b>Tool</b> inside. It should stay on when others want to download.', tip: 'One computer can run both programs. The server shares the games, and the app plays them.' },
    { t: 'Run UnderGOG-Server-Setup', i: 'warning', x: 'Double-click <b>UnderGOG-Server-Setup.exe</b>. If the blue box appears, click <b>More info</b>, then <b>Run anyway</b>.', tip: 'This picture is a drawing; the real box looks a little different.' },
    { t: 'Check the backup folder', i: 'server-backup', x: 'The server looks for your backup on its own. If it’s the wrong one, or none, press <b>Pick folder</b> or <b>Change folder</b> and choose the folder that has <b>Games</b> inside.', tip: 'The first look takes a few minutes with a big library.' },
    { t: 'Let the others through', i: 'server-computers', x: 'Press <b>Others can’t connect? Let them through the firewall</b> and say yes when Windows asks. It opens the server to your home network only.', tip: 'If Windows itself asks about UnderGOG Server and networks, allow <b>Private networks</b>.' },
    { t: 'Give out the code', i: 'server-address', x: 'Each person types the six numbers once. Anyone who only wants to download in a browser also needs the address. <b>Copy address and code</b> puts both on your clipboard.', tip: 'The code lets someone into your library, so share it with family only.' },
    { t: 'Leave it running', i: 'server', x: 'You can close the window. The server keeps going by the clock and starts again when you sign in to Windows.', tip: 'Stop it with <b>Stop the server</b>, or by right-clicking the icon by the clock.' } ] },
  web: { name: 'Just download in a browser', sub: 'Phone, tablet or any computer, nothing to install', steps: [
    { t: 'Open the address', x: 'On your home Wi-Fi, open a browser and type the address from the server window, for example <b>http://192.168.1.20:8470</b>.', tip: 'Never use 127.0.0.1. That means “this same device”, so it only works on the server itself.' },
    { t: 'Type the code', i: 'web-login', x: 'Six numbers, from the top right of the server window. The browser remembers you.', tip: 'Ten wrong tries lock it for ten minutes.' },
    { t: 'Find a game', i: 'web-games', x: 'Search, pick a type or scroll. Click a cover to see more.' },
    { t: 'Get the files', i: 'web-game', x: 'Press the blue button. If a game has several files, allow the browser to download more than one.', tip: 'Keep all the files of one game in the same folder.' },
    { t: 'Install it on a Windows computer', x: 'Open the file that starts with <b>setup_</b> and ends in <b>.exe</b>. Follow GOG’s installer.', tip: 'The browser can’t install, start or track games. For that, use the app.' } ] },
  folder: { name: 'Use a folder, no server', sub: 'My GOG backup is on this PC or a drive it can open', steps: [
    { t: 'Run UnderGOG-Setup', i: 'warning', x: 'Extract the zip, open <b>UnderGOG-Setup.exe</b>, and get past the blue box with <b>More info</b>, then <b>Run anyway</b>.' },
    { t: 'Choose “Use a folder”', i: 'welcome-folder', x: 'Pick the GOG backup folder. It’s the one with <b>Games</b> inside, not the Games folder itself.', tip: 'A shared folder on another computer works too, such as <b>\\\\COMPUTER\\GOG-Backup</b>.' },
    { t: 'Wait for the first look', i: 'library', x: 'UnderGOG reads the folder and saves artwork and details for offline use. After that it opens right away.' },
    { t: 'Install and play', i: 'game-install', x: 'Click a game, press <b>Install</b>, then <b>Play</b>.' } ] },
};

const TOUR = [
  ['library', 'Library', 'Your whole collection. It opens on what you played last.', [[1.8, 8, 'Show', 'Everything, only what’s installed, or only what isn’t.'], [1.8, 13, 'Search', 'Type any part of a name. Ctrl+F jumps here.'], [20.2, 13, 'Filter', 'By type of game, players, features, what it comes with and your own ratings.'], [1.8, 24.5, 'Your collections', 'Groups you make yourself. Right-click a game to put it in one.'], [24, 12, 'Recently played', 'Picks up where you left off.'], [61.3, 45, 'Filter and sort', 'Alphabetical, play time, release date, rating and more. The slider changes the cover size.'], [24, 58, 'A game', 'Click to open its page. Right-click for everything else.']]],
  ['game', 'A game’s page', 'Everything about one game.', [[22.2, 42, 'Install, Play or Update', 'Blue means it isn’t installed. Green means it’s ready.'], [43.2, 38, 'Your numbers', 'When you last played, for how long, and how big it is.'], [89, 37, 'Favorite', 'Puts it at the top of your list.'], [92.6, 47.5, 'Properties', 'Repair, uninstall, save backups, launch options and artwork.'], [96.2, 37, 'More', 'The same menu you get with a right-click.'], [70, 51, 'Game guide', 'Controls, how to play, crafting, cheats and fixes for this game. Works with no internet.'], [70, 79, 'Extras', 'Manuals, soundtracks, videos and wallpapers. Click a bar to open it here in the app.'], [24, 53, 'Screenshots', 'Saved for offline. Click for full screen.']]],
  ['settings-server', 'Settings', 'Where games come from and where they go.', [[22, 14, 'On a server', 'Your games come from a computer at home that runs UnderGOG Server.'], [52, 10.5, 'In a folder', 'Your games come from a backup folder this PC can open.'], [62.8, 26.6, 'Change server', 'Connect to a different one, or disconnect. Installed games stay.'], [38.8, 46.5, 'Your own GOG games', 'Adds your own backup next to the server’s games.'], [34.2, 68, 'Where games install', 'Add a second drive here.'], [40.2, 91, 'Offline copy', 'Shows whether every picture and description is saved on this PC.']]],
  ['server-address', 'Server window', 'The control room on the computer that holds the games.', [[20, 9, 'Running', 'A green dot means others can connect.'], [78.6, 12, 'Connect code', 'New computers and browsers type this once. “New code” changes it without disconnecting anyone.'], [13, 30.6, 'Change folder', 'Points the server at a different backup.'], [26, 30.6, 'Look for new games', 'It does this on its own. Press it if you can’t wait.'], [43, 30.6, 'Run my GOG backup', 'Starts your .bat file. It appears when there’s exactly one in the backup folder.'], [60, 30.6, 'Check every file', 'Compares the whole backup with GOG’s checksums. It can take hours.'], [2, 46.4, 'Address', 'What people type into a browser.'], [39, 69.5, 'Firewall', 'Press this if other computers can’t find the server.'], [16.6, 91.5, 'Stop the server', 'Closing the window does not stop it. This does.']]],
];

const FEATURES = [
  ['install', 'Installing', 'GOG’s own installer runs quietly in the background. Tick the DLC you want. Patches are off because the installer is already the newest version.', 'Games go to C:\\GOG Games unless you add another location.'],
  ['verify', 'Verify and repair', 'Open Properties, then Installed files, then Verify files. Every file is compared with GOG’s checksums. Repair puts back only what’s broken.', 'Mods change files on purpose, so a modded game will show differences.'],
  ['guide-bar', 'A guide for every game', 'The purple bar opens it in its own window, so you can read while you play. It has the controls, how to play, crafting, what everything means, cheats and commands, and fixes other players found.', 'New games get a guide by themselves. With internet, UnderGOG adds walkthroughs, pictures and fixes from wikis that allow it, and keeps them for offline.'],
  ['guide-open', 'Inside a guide', 'Pick a part on the left or search the whole guide. Click a picture to see it bigger.', 'In Settings, under Game guides, you can get them all at once or save every guide as its own file.'],
  ['extras', 'Manuals, music and more', 'Colored bars on the right of each game. Manuals open in a reader, soundtracks play while you browse, videos and wallpapers open full size.', 'The little arrow shows the files inside, with a button to save a copy.'],
  ['music', 'Music player', 'The soundtrack keeps playing while you look around or play something else.', 'Controls sit along the bottom.'],
  ['shot-saved', 'Screenshots', 'Press F12 while playing. A message pops up in the corner and you hear a camera click.', 'The game must have been started from UnderGOG. Change the key in Settings, under Keys.'],
  ['keys', 'Change the keys', 'Settings, then Keys. Click a key and press the new one. Ctrl, Alt and Shift work too.', '“Show UnderGOG” has no key until you give it one. It brings the window up during a game.'],
  ['profile', 'Your profile', 'Hours, most played, recent activity and ratings. It all stays on this computer, under your Windows login.', 'Nobody else on the server can see it.'],
  ['extras-all', 'All extras in one place', 'The Extras tab lists every manual, soundtrack, video and wallpaper you own.', 'Handy for putting on a soundtrack.'],
  ['filter', 'Filters', 'Combine as many as you like: co-op puzzle games you’ve never played, for example.', 'The small number shows how many games match.'],
  ['menu', 'Right-click menu', 'Install, favorites, collections, hide, open the folder, properties.', 'Works on covers and in the list.'],
  ['saves', 'Save backups', 'UnderGOG copies your saves each time you stop playing and keeps the last ten.', 'If it didn’t find the save folder, add it yourself here.'],
  ['artwork', 'Change the artwork', 'Use your own cover, banner, logo or icon.', 'Only you see your changes.'],
  ['own-games', 'Your own GOG games', 'Have your own GOG account? Add your own backup folder and both libraries show together.', 'See “My son has his own GOG account” under GOG downloads.'],
  ['update', 'Updates', 'A green Update button appears in the top right when there’s a new version. Click it, then restart.', 'Games, play time and settings stay. The server has the same button.'],
];

const PLACES = [
  ['Installed games', 'C:\\GOG Games', 'Settings, Where games install, Add location'],
  ['Screenshots', 'Documents\\UnderGOG Screenshots\\(game)', 'Settings, While playing, Keep screenshots somewhere else'],
  ['Save backups', 'Documents\\UnderGOG Saves\\(game)', 'Settings, While playing, Keep save backups somewhere else'],
  ['Play time, ratings, reviews, settings', '%APPDATA%\\UnderGOG', 'Stays here. Copy this folder to keep it safe'],
  ['Artwork, details and game guides for offline', '%APPDATA%\\UnderGOG\\art', 'Rebuilds itself if deleted'],
  ['The server’s settings and connected computers', '%APPDATA%\\UnderGOG Server', 'Stays here'],
  ['The programs themselves', '%LOCALAPPDATA%\\Programs', 'Leave these alone'],
  ['Browser downloads', 'Your browser’s Downloads folder', 'Your browser’s own settings'],
  ['Your GOG backup', 'Wherever you keep it, for example D:\\GOG-Backup', 'Server window, Change folder'],
];

const FOLDERS = `GOG-Backup
├─ Games
│  ├─ lantern_hollow            one folder for each game
│  │  ├─ setup_lantern_hollow_1.2.2a.exe      the installer
│  │  ├─ setup_lantern_hollow_1.2.2a-1.bin    its other parts
│  │  ├─ lantern_hollow_manual.zip            extras
│  │  ├─ !info.txt                            what’s in here
│  │  └─ !serial.txt                          a game key, if it needs one
│  ├─ !downloading              files still on their way
│  └─ !orphaned                 old files gogrepoc moved aside
├─ Tool
│  ├─ gogrepoc.py               the downloader
│  ├─ gog-manifest.dat          the list of everything you own
│  └─ gog-token.dat             your GOG login. Never share this file
└─ Update my games.bat          if you made one`;

const CMDS = [
  ['login', 'Sign in to GOG', 'python gogrepoc.py login', 'Asks for your GOG email and password, and a security code if GOG wants one. You do this once, or again when GOG signs you out.', 'Needs a real GOG login. If you normally use a Google or Discord button, set a GOG password on gog.com first.'],
  ['update', 'See what’s new', 'python gogrepoc.py update -os windows -lang en', 'Asks GOG what you own and which versions are newest, and writes it to the list. It doesn’t download games.', 'Always comes before download.'],
  ['download', 'Download it', 'python gogrepoc.py download "..\\Games"', 'Fetches everything on the list that you don’t have yet. Stop any time. It continues where it left off.', 'The folder in quotes is where the games go.'],
  ['verify', 'Check the files', 'python gogrepoc.py verify "..\\Games"', 'Compares every file with GOG’s size and checksum, and tests the zips.', 'Files that fail are moved to !orphaned unless you add -noclean.'],
  ['clean', 'Tidy up old versions', 'python gogrepoc.py clean "..\\Games" -dryrun', 'Moves files that GOG no longer lists into !orphaned. With -dryrun it only shows what it would move.', 'Run it with -dryrun first. Remove -dryrun to do it.'],
  ['trash', 'Delete the old versions', 'python gogrepoc.py trash "..\\Games" -dryrun', 'Permanently deletes matching files from !orphaned.', 'This can’t be undone. Look at the -dryrun list first.', 1],
  ['clear_partial_downloads', 'Delete half-finished downloads', 'python gogrepoc.py clear_partial_downloads "..\\Games" -dryrun', 'Permanently removes files that never finished.', 'This can’t be undone. They’ll start over next time.', 1],
  ['backup', 'Copy to another drive', 'python gogrepoc.py backup "..\\Games" "E:\\GOG-Backup\\Games"', 'Copies every known file to a second place. Only new files are copied the next time.', 'Use your own drive letter.'],
  ['import', 'Bring in files you already have', 'python gogrepoc.py import "C:\\Old GOG files" "..\\Games"', 'Finds GOG installers in an old folder and copies them in with the right names.', 'Run update first, so it knows what to look for.'],
];
const OPTS = [['-ids (name)', 'Only this game. The name is its folder name, for example lantern_hollow.'], ['-skipids (name)', 'Everything except this game.'], ['-os windows', 'Only Windows files. Also linux and mac.'], ['-lang en', 'Only English. Add more with a space: en de fr.'], ['-skipknown', 'With update: only look for newly bought games. Much faster.'], ['-updateonly', 'With update: only games GOG has marked as updated.'], ['-full', 'With update: look at every game again.'], ['-skipextras', 'With download: leave out manuals, music and so on.'], ['-dryrun', 'Show what would happen without doing it.'], ['-downloadlimit 50000', 'With download: stop after about this many MB.'], ['-wait 3', 'Start in this many hours.'], ['-h', 'Show the help for any command.']];

const FIX = {
  start: ['What’s going wrong?', [['I can’t connect to the server', 'conn'], ['The browser page won’t open', 'web'], ['F12 doesn’t take a screenshot', 'shot'], ['A game won’t install or start', 'game'], ['New games aren’t showing up', 'new'], ['Windows won’t let me run the setup', 'smart'], ['Something is missing or looks wrong', 'look']]],
  conn: ['Does the server window show a green dot and “Running”?', [['Yes', 'conn2'], ['No, or I can’t find the window', '!Open <b>UnderGOG Server</b> from the Start menu on the computer that holds the games. If it says <b>Not running</b>, restart that computer once and open it again.', 'server']]],
  conn2: ['Are both devices on the same home network?', [['Yes', 'conn3'], ['One is on guest Wi-Fi, mobile data or a VPN', '!Guest Wi-Fi and VPNs keep devices apart on purpose. Use the normal home Wi-Fi and pause the VPN, then try again.']]],
  conn3: ['Does the server appear in the list?', [['No', 'conn4'], ['Yes, but the code is refused', '!Codes are six numbers and change when someone presses <b>New code</b>. Read it again from the server window. After ten wrong tries, wait ten minutes.', 'server-code'], ['It worked before and now it’s offline', '!Check that the server computer is awake and signed in to Windows. UnderGOG looks again every half minute, even if the address changed. Installed games keep working meanwhile.', 'offline']]],
  conn4: ['Have you pressed the firewall button in the server window?', [['Not yet', '!Press <b>Others can’t connect? Let them through the firewall</b> and say yes. This fixes it most of the time.', 'server-computers'], ['Yes', '!Press <b>Type an address instead</b> and type the address shown in the server window, such as 192.168.1.20. If that fails too, another security program on the server computer may be blocking it. Allow UnderGOG Server there.', 'connect']]],
  web: ['What did you type?', [['127.0.0.1 or localhost', '!That only works on the server computer itself. Everyone else needs its home address. Press <b>Copy address</b> in the server window and send them that.', 'server-address'], ['The address from the server window', 'web2'], ['I left out the number at the end', '!The <b>:8470</b> at the end is needed, and so is <b>http://</b> at the front. Without them the browser goes somewhere else.']]],
  web2: ['Is the device on your home Wi-Fi?', [['No, mobile data or another house', '!It only answers on your home network, so it can’t be opened from elsewhere.'], ['Yes', '!Press the firewall button in the server window. If it worked last week, the computer’s address may have changed: copy it again. “Addresses and networks” in this guide shows how to keep it the same.', 'server-computers']]],
  shot: ['How did you start the game?', [['From UnderGOG', 'shot2'], ['From a desktop icon or somewhere else', '!UnderGOG only watches for the key in games it started. Press <b>Play</b> in UnderGOG, or make a shortcut in Properties with <b>Create desktop shortcut</b>.', 'play']]],
  shot2: ['What happens when you press the key?', [['A message says it didn’t work', '!Read the reason in the message. If the picture was blocked, set the game to <b>borderless</b> or <b>windowed</b> in its own video settings.'], ['Only a camera click, no message', '!It worked. Some full-screen games don’t allow a message on top, so you only hear it. Look in Documents, UnderGOG Screenshots.'], ['Nothing at all', '!Check that you have version 2.1 or newer. Version 2.0 had a bug with F12. Then try another key in Settings, under Keys. If the game itself runs as administrator, Windows keeps other programs from seeing your keys.', 'keys']]],
  game: ['Where does it stop?', [['While copying', '!The connection to the server was lost. Open <b>Downloads</b> and press <b>Retry</b>. It continues where it stopped.', 'downloads'], ['Windows asked for permission', '!Choose <b>Yes</b>. GOG’s installers need it. If you said no, open Downloads and press Retry.'], ['It says files are missing or half downloaded', '!The backup isn’t complete for that game. On the server, run your GOG backup again. Use verify if it keeps happening.'], ['It installed but won’t start', 'game2']]],
  game2: ['Have you verified its files?', [['Not yet', '!Open Properties, then Installed files, then <b>Verify files</b>. If anything is wrong, press <b>Repair</b>.', 'verify'], ['Yes, they’re all fine', '!Older games sometimes need a nudge. Right-click the game, open its folder and look for a settings or setup program. The store page’s Support link has GOG’s fixes for that game.']]],
  new: ['Did your GOG backup finish?', [['I haven’t run it', '!Press <b>Run my GOG backup</b> in the server window, or run your .bat file.', 'server-backup'], ['It’s still downloading', '!Games appear when their files are complete. The server waits until the folder has been quiet for a moment.'], ['Yes, it’s done', '!Give it a minute, or press <b>Look for new games</b> in the server window. The apps follow within half a minute.']]],
  smart: ['What do you see?', [['A blue box: Windows protected your PC', '!Click <b>More info</b>, then <b>Run anyway</b>.', 'warning'], ['My browser says the file isn’t commonly downloaded', '!Open the browser’s download list, click the three dots beside the file and choose <b>Keep</b>.'], ['Smart App Control blocked it', '!Some newer Windows 11 computers block every app without a paid certificate, with no button to continue. Use the browser version on that computer instead.'], ['Google Drive says it can’t scan the file', '!That’s because of its size. Choose <b>Download anyway</b>.']]],
  look: ['What’s missing?', [['Covers or screenshots', '!They’re still being saved. Look at <b>Offline copy</b> in Settings and press <b>Save anything missing now</b>. The server computer needs internet the first time.'], ['My play time', '!It’s kept per Windows login on each computer. Sign in to Windows as yourself. Play time from GOG Galaxy or Steam isn’t counted.'], ['A game I own', '!UnderGOG shows what’s in the backup. Turn on <b>Also list games I own that aren’t backed up yet</b> in Settings to see the rest.'], ['The Update button', '!It shows only when there’s a newer version. Press <b>Check for updates</b> in Settings, under App. It needs internet.', 'settings-app']]],
};

const FAQ = [
  ['Does UnderGOG need GOG Galaxy?', 'No. It never uses it.'],
  ['Does it need the internet?', 'Not for your library, installing, playing, artwork or extras. It’s used the first time artwork and guides are saved, for trailers, and to look for updates.'],
  ['A new game has only a short guide. Why?', 'It gets the basics right away and fills in the rest when there’s internet. If it stays short, the wikis don’t have a page for it yet. Press the three dots on the purple bar and choose Get this guide again to try later.'],
  ['Does it run on Linux?', 'Yes, on 64-bit Intel and AMD computers. Download the Linux file from the GitHub page, open a terminal in that folder and run bash UnderGOG-Linux.run, or bash UnderGOG-Server-Linux.run for the server. The Windows games in your backup run through Wine. If Wine is missing, UnderGOG shows the command that installs it. A Linux server and Windows computers work together, and the other way around.'],
  ['Can I reinstall without internet?', 'Yes. UnderGOG Server keeps a folder called UnderGOG Offline Install next to your GOG backup. It has both installers, every guide, picture and wiki, and your settings. Open UnderGOG-Server-Setup.exe from that folder, then press Put everything back. Without a server, pick a place for that folder in the app under Settings, If you ever have to reinstall.'],
  ['What’s the whole wiki under some guides?', 'The Elder Scrolls games, Stardew Valley and Terraria have complete wikis you can download and read offline. If you use UnderGOG Server, the server downloads the wiki once and keeps it, and every computer and phone at home reads it from there. You can also keep a copy on your own PC, for when the server is off. The big ones are over 1 GB, so they only download when you press the button.'],
  ['Can others see my play time or reviews?', 'No. They stay on your computer, under your Windows login. The server only knows the names of the computers connected to it.'],
  ['Two of us share one computer. Do we share a profile?', 'Only if you share one Windows login. With separate logins you each get your own.'],
  ['What happens to my games if the server is off?', 'Installed games keep working as always. You just can’t install new ones until it’s back.'],
  ['Can someone delete games from the server?', 'Not from the app or the browser. They can only look and download.'],
  ['Can my family connect from their own house?', 'No. The server only answers on your home network. That keeps strangers out.'],
  ['How many people can download at once?', 'There’s no set limit. They share the speed of your network and drive.'],
  ['Is a phone any use?', 'Yes, for browsing, manuals and soundtracks in the browser version. The games are for Windows.'],
  ['Why does Windows warn about the setup?', 'The app doesn’t have a paid certificate, so Windows hasn’t seen it before. It warns about every app like that.'],
  ['How do I move my games to another drive?', 'Add the new location in Settings, then uninstall and install the game there. Make a save backup first, in Properties.'],
  ['Does uninstalling UnderGOG delete my games?', 'No. Games, saves, screenshots and your play time stay.'],
  ['Does uninstalling a game delete my saves?', 'Usually not, and UnderGOG keeps its own copies. Press Back up now in Properties first to be safe.'],
  ['How do I move my play time to a new PC?', 'Close UnderGOG on both, then copy the folder %APPDATA%\\UnderGOG from the old PC to the same place on the new one.'],
  ['Can I use mods?', 'Yes. Open the game folder from the right-click menu. Don’t press Repair afterwards, because it puts the original files back.'],
  ['Are there achievements?', 'No. Offline GOG installers can’t record them.'],
  ['How do I change the connect code?', 'Press New code in the server window. Connected computers stay connected.'],
  ['How do I remove someone?', 'Press the × beside their computer in the server window, then press New code so they can’t come back with the old one.'],
  ['What does “half downloaded” mean?', 'Some of that game’s files are missing or too small in the backup. Run the GOG backup again.'],
  ['Where’s the patch notes section?', 'On each game’s page, below About, when GOG has published some.'],
  ['How do updates work?', 'New versions are put on the UnderGOG page on GitHub. The app and the server check there a few times a day. When there’s one, the green button appears.'],
  ['An update went wrong. Now what?', 'If a new version can’t start, the next start goes back to the last one that worked.'],
];
const WORDS = [['Server', 'The computer at home that holds the games, or the program that shares them.'], ['Connect code', 'Six numbers that let a new computer or browser in.'], ['GOG backup', 'Your folder of GOG installers, made by gogrepoc.'], ['gogrepoc', 'A free program that downloads everything in your GOG account.'], ['Manifest', 'gogrepoc’s list of what you own and which files belong to it.'], ['Installer', 'The setup file that puts a game on your PC.'], ['Extras', 'Manuals, soundtracks, videos, wallpapers and other bonus files.'], ['Verify', 'Comparing files with GOG’s originals to find damage.'], ['Checksum', 'A fingerprint of a file. If one letter changes, the fingerprint changes.'], ['IP address', 'A device’s number on your home network, like 192.168.1.20.'], ['Port', 'The door number on a computer. UnderGOG Server uses 8470.'], ['Firewall', 'The part of Windows that decides who may connect.'], ['.bat file', 'A small text file with commands that run when you double-click it.']];
