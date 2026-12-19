'use strict';
// Keeps one game off the internet with rules in Windows' own firewall, for every program in the game's folder. The rules are grouped, so they can be taken away again.
const path = require('path'), { walk, isWin } = require('./util'), win = require('./win');
const SKIP = /^unins|redist|vc_?red|dxsetup|dxwebsetup|dotnet|oalinst|physx/i;
async function programs(inst) {
  const out = inst.exe ? [path.resolve(inst.exe)] : []; for await (const f of walk(inst.path)) { if (!/\.exe$/i.test(f) || SKIP.test(f) || /(^|[\\/])_*(common)?redist/i.test(f)) continue; const p = path.resolve(inst.path, f); if (!out.some(x => x.toLowerCase() === p.toLowerCase())) out.push(p); if (out.length >= 25) break; } return out;
}
const script = d => `$ErrorActionPreference='Stop'
try {
$d=ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(JSON.stringify(d)).toString('base64')}')))
Get-NetFirewallRule -Group $d.group -ErrorAction SilentlyContinue | Remove-NetFirewallRule
if($d.on){
foreach($p in @($d.files)){ foreach($w in 'Outbound','Inbound'){ $null=New-NetFirewallRule -DisplayName $d.name -Group $d.group -Direction $w -Program $p -Action Block -Profile Any } }
if(@(Get-NetFirewallRule -Group $d.group -ErrorAction SilentlyContinue).Count -lt 2*@($d.files).Count){ exit 20 }
if(@(Get-NetFirewallProfile -PolicyStore ActiveStore | Where-Object { "$($_.Enabled)" -eq 'False' }).Count){ exit 21 }
} elseif(@(Get-NetFirewallRule -Group $d.group -ErrorAction SilentlyContinue).Count){ exit 20 }
exit 0
} catch { exit 20 }`;
const command = d => ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script(d), 'utf16le').toString('base64')].join(' ');
// Returns the programs that are blocked now.
async function apply(key, title, inst, on, run = win.runAsAdmin) {
  if (!isWin && run === win.runAsAdmin) throw new Error('This works with Windows Firewall, so only on Windows.');
  const files = on ? await programs(inst) : []; if (on && !files.length) throw new Error('No program was found in this game’s folder.');
  const c = await run(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), command({ on, group: `UnderGOG ${key}`, name: `UnderGOG: no internet for ${title.replace(/[^\p{L}\p{N} .,&'():-]/gu, '')}`, files }));
  if (c === 1223) throw new Error('Windows asked for permission and it was not given, so nothing changed.');
  if (c === 21) return { files, off: true };
  if (c !== 0) throw new Error('Windows Firewall didn’t accept the change. If another security program handles your firewall, block the game there.');
  return { files };
}
module.exports = { apply, programs, script };
