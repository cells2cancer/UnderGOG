W="env -i HOME=/root PATH=/usr/bin:/bin WINEPREFIX=/tmp/wp2 WINEDEBUG=-all DISPLAY=:77"
EXE=/home/claude/undercroft/dist/win-unpacked/Undercroft.exe
rm -rf /tmp/fx/data-win /tmp/fx/lib/*; cp -r /tmp/fx/data /tmp/fx/data-win
B=$(python3 -c "
import json,base64
d='Z:\\\\\\\\tmp\\\\\\\\fx\\\\\\\\GOG-Backup\\\\\\\\Games\\\\\\\\silence\\\\\\\\'.replace('\\\\\\\\','\\\\')
a='/SP- /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /NOCANCEL /NOGUI /NOICONS /DIR=\"Z:\\\\tmp\\\\fx\\\\lib\\\\Silence\"'
print(base64.b64encode(json.dumps([dict(file=d+f,args=a) for f in('setup_silence_1.2.2a_(12082).exe','setup_silence_bonus_chapter_1.0_(12090).exe')]).encode()).decode())")
timeout 90 $W wine $EXE --no-sandbox "--run-setups=$B"; echo "helper exit $?"; ls /tmp/fx/lib/Silence
$W UC_DATA='Z:\tmp\fx\data-win' UC_ROOT='Z:\tmp\fx\GOG-Backup' UC_LIB='Z:\tmp\fx\lib' timeout 100 wine $EXE --no-sandbox --disable-gpu --in-process-gpu > /tmp/win.log 2>&1 &
sleep 75; import -window root -display :77 /tmp/shots/win.png 2>/dev/null || ffmpeg -y -loglevel error -f x11grab -video_size 1600x1000 -i :77 -frames:v 1 /tmp/shots/win.png
ls -la /tmp/fx/data-win /tmp/fx/data-win/cache 2>/dev/null; tail -5 /tmp/win.log
python3 -c "
import json;l=json.load(open('/tmp/fx/data-win/library.json'));print(len(l),'games read by the Windows build');print(json.load(open('/tmp/fx/data-win/cache/ids.json')) and [v for v in json.load(open('/tmp/fx/data-win/cache/ids.json')).values() if v]);print({k:v for k,v in json.load(open('/tmp/fx/data-win/sizes.json')).items()})"
