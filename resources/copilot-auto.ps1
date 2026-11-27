# Drives the Copilot app on Windows through UI Automation, so Oppgaveverksted
# can send a prompt and read the reply without the lecturer copying anything.
# Nothing here needs administrator rights. All AI work still happens in
# Copilot, in the lecturer's own signed-in Copilot app.
#
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -STA -File copilot-auto.ps1 -JobFile job.json
# job.json: { "messages": [..], "attachments": [..], "newChat": true,
#             "thinkDeeper": true, "returnHwnd": 0, "timeoutSec": 900 }
# Writes one JSON object per line to stdout: {"event":"step",...}, and at the
# end {"event":"result","text":"<base64 utf-8>"} or {"event":"error",...}.

param([Parameter(Mandatory = $true)][string]$JobFile)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Emit($obj) { [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress -Depth 4)); [Console]::Out.Flush() }
function Step($id, $text) { Emit @{ event = 'step'; id = $id; text = $text } }
function Warn($text) { Emit @{ event = 'warning'; text = $text } }
function Fail($code, $text) { Emit @{ event = 'error'; code = $code; text = $text }; exit 1 }

try {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
  Add-Type -Name U32 -Namespace OV -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h);
[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int n);
[DllImport("user32.dll")] public static extern bool IsIconic(System.IntPtr h);
[DllImport("user32.dll")] public static extern void keybd_event(byte v, byte s, uint f, System.UIntPtr e);
'@
} catch { Fail 'setup' "Kunne ikke laste Windows UI Automation: $($_.Exception.Message)" }

$job = Get-Content -Raw -Encoding UTF8 $JobFile | ConvertFrom-Json
$timeout = if ($job.timeoutSec) { [int]$job.timeoutSec } else { 900 }

$AE = [System.Windows.Automation.AutomationElement]
$TS = [System.Windows.Automation.TreeScope]
$CT = [System.Windows.Automation.ControlType]
$ANY = [System.Windows.Automation.Condition]::TrueCondition

# Names in English and Norwegian. Matching is with -like, so * is a wildcard.
$N = @{
  newChat    = @('New chat', 'Ny chat', 'Ny samtale')
  model      = @('*Model Selector*', '*modellvelger*', '*Modellvelger*')
  think      = @('Think deeper*', 'Tenk grundig*', 'Tenk dypere*')
  sources    = @('Add and manage sources', 'Legg til og administrer kilder', 'Legg til*kilder*', 'Add content*')
  upload     = @('Upload files', 'Last opp filer', 'Upload file*', 'Last opp fil*')
  copy       = @('Copy Response', 'Copy response', 'Kopier svar', 'Kopier svaret')
  stop       = @('Stop*', 'Stopp*')
  uploading  = @('*Uploading*', '*Laster opp*')
  failure    = @("*something happened*", '*reload to continue*', '*noe gikk galt*', '*last inn på nytt*')
}

function Like($name, $patterns) { foreach ($p in $patterns) { if ($name -like $p) { return $true } }; return $false }

function Elements($root) { $root.FindAll($TS::Descendants, $ANY) }

function FindEl($root, $patterns, [string[]]$types) {
  foreach ($e in (Elements $root)) {
    $c = $e.Current
    if ($c.Name -and (Like $c.Name $patterns)) {
      if (-not $types -or $types -contains $c.ControlType.ProgrammaticName.Replace('ControlType.', '')) { return $e }
    }
  }
  return $null
}

function CountEl($root, $patterns, [string[]]$types) {
  $n = 0
  foreach ($e in (Elements $root)) {
    $c = $e.Current
    if ($c.Name -and (Like $c.Name $patterns) -and (-not $types -or $types -contains $c.ControlType.ProgrammaticName.Replace('ControlType.', ''))) { $n++ }
  }
  return $n
}

function Act($e) {
  $p = $null
  if ($e.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$p)) { $p.Invoke(); return $true }
  if ($e.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$p)) { $p.Select(); return $true }
  if ($e.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$p)) { $p.Expand(); return $true }
  return $false
}

function WaitFor([scriptblock]$cond, [double]$seconds) {
  $end = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $end) { $r = & $cond; if ($r) { return $r }; Start-Sleep -Milliseconds 400 }
  return $null
}

function Front($hwnd) {
  $h = [IntPtr]$hwnd
  # A tap on Alt lets this process move another window to the front
  [OV.U32]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [OV.U32]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
  if ([OV.U32]::IsIconic($h)) { [OV.U32]::ShowWindow($h, 9) | Out-Null }
  [OV.U32]::SetForegroundWindow($h) | Out-Null
  Start-Sleep -Milliseconds 350
}

function Keys($k) { [System.Windows.Forms.SendKeys]::SendWait($k) }

function SetClip($text) {
  for ($i = 0; $i -lt 10; $i++) { try { [System.Windows.Forms.Clipboard]::SetText($text); return } catch { Start-Sleep -Milliseconds 150 } }
  Fail 'clipboard' 'Utklippstavlen var opptatt.'
}

function CopilotWindow {
  foreach ($w in $AE::RootElement.FindAll($TS::Children, $ANY)) {
    $c = $w.Current
    if ($c.ClassName -eq 'Chrome_WidgetWin_1' -and ($c.Name -eq 'Copilot' -or $c.Name -like '*Microsoft 365 Copilot*' -or $c.Name -like 'Copilot*')) {
      try { $p = Get-Process -Id $c.ProcessId -ErrorAction Stop; if ($p.ProcessName -match 'copilot|M365|OfficeHub') { return $w } } catch {}
    }
  }
  return $null
}

function StartCopilot {
  $exes = @(
    "${env:ProgramFiles(x86)}\Microsoft\Copilot\Application\copilotapp.exe",
    "$env:ProgramFiles\Microsoft\Copilot\Application\copilotapp.exe",
    "$env:LOCALAPPDATA\Microsoft\Copilot\Application\copilotapp.exe"
  )
  foreach ($x in $exes) { if (Test-Path $x) { Start-Process $x; return $true } }
  $app = Get-StartApps | Where-Object { $_.Name -eq 'Copilot' -or $_.Name -like 'Microsoft 365 Copilot*' } | Select-Object -First 1
  if ($app) { Start-Process explorer.exe "shell:AppsFolder\$($app.AppID)"; return $true }
  return $false
}

function Editor($w) {
  $e = $w.FindFirst($TS::Descendants, (New-Object System.Windows.Automation.PropertyCondition($AE::AutomationIdProperty, 'm365-chat-editor-target-element')))
  if ($e) { return $e }
  foreach ($x in (Elements $w)) { if ($x.Current.ControlType -eq $CT::Edit -and ($x.Current.Name -like '*Copilot*' -or $x.Current.Name -like '*melding*')) { return $x } }
  return $null
}

# ---------------------------------------------------------------- start
Step 'start' 'Finner Copilot'
$win = CopilotWindow
if (-not $win) {
  Step 'start' 'Starter Copilot'
  if (-not (StartCopilot)) { Fail 'notfound' 'Fant ikke Copilot-appen på denne maskinen.' }
  $win = WaitFor { CopilotWindow } 45
  if (-not $win) { Fail 'notfound' 'Copilot startet ikke.' }
}
$hwnd = $win.Current.NativeWindowHandle
# Chromium switches on its accessibility tree the first time it is asked
$ed = WaitFor { Editor $win } 30
if (-not $ed) { Fail 'noeditor' 'Fant ikke skrivefeltet i Copilot. Er du logget inn? Åpne Copilot og sjekk at du kan skrive en melding.' }

$savedClip = $null
try { if ([System.Windows.Forms.Clipboard]::ContainsText()) { $savedClip = [System.Windows.Forms.Clipboard]::GetText() } } catch {}

if ($job.newChat) {
  Step 'newchat' 'Starter en ny samtale'
  $nc = FindEl $win $N.newChat @('Hyperlink', 'Button', 'ListItem')
  if ($nc) { Act $nc | Out-Null; Start-Sleep -Milliseconds 1500 } else { Warn 'Fant ikke «New chat»; fortsetter i samtalen som er åpen.' }
  $ed = WaitFor { Editor $win } 15
}

if ($job.thinkDeeper) {
  Step 'model' 'Velger Think deeper'
  $ms = FindEl $win $N.model @('Button')
  if ($ms -and -not (Like $ms.Current.Name $N.think)) {
    Act $ms | Out-Null
    $td = WaitFor { FindEl $AE::RootElement $N.think @('RadioButton', 'MenuItem', 'ListItem', 'Button') } 5
    if ($td) { Act $td | Out-Null; Start-Sleep -Milliseconds 600 } else { Keys '{ESC}'; Warn 'Fant ikke «Think deeper»; Copilot bruker standardmodellen.' }
  } elseif (-not $ms) { Warn 'Fant ikke modellvelgeren; Copilot bruker standardmodellen.' }
}

$files = @($job.attachments | Where-Object { $_ -and (Test-Path $_) })
if ($files.Count -gt 0) {
  Step 'attach' ("Legger ved {0} fil{1}" -f $files.Count, $(if ($files.Count -eq 1) { '' } else { 'er' }))
  $src = FindEl $win $N.sources @('Button', 'MenuItem')
  if (-not $src) { Fail 'attach' 'Fant ikke knappen for å legge ved filer i Copilot.' }
  Act $src | Out-Null
  $up = WaitFor { FindEl $AE::RootElement $N.upload @('MenuItem', 'Button') } 5
  if (-not $up) { Keys '{ESC}'; Fail 'attach' 'Fant ikke «Upload files» i Copilot.' }
  Act $up | Out-Null
  $dlg = WaitFor { $AE::RootElement.FindFirst($TS::Descendants, (New-Object System.Windows.Automation.PropertyCondition($AE::ClassNameProperty, '#32770'))) } 10
  if (-not $dlg) { Fail 'attach' 'Fildialogen åpnet seg ikke.' }
  Front $dlg.Current.NativeWindowHandle
  SetClip (($files | ForEach-Object { '"' + $_ + '"' }) -join ' ')
  Keys '^a'; Keys '^v'; Start-Sleep -Milliseconds 300; Keys '{ENTER}'
  $gone = WaitFor { $d = $AE::RootElement.FindFirst($TS::Descendants, (New-Object System.Windows.Automation.PropertyCondition($AE::ClassNameProperty, '#32770'))); if (-not $d) { 'ok' } } 10
  if (-not $gone) { Keys '{ESC}'; Fail 'attach' 'Copilot godtok ikke filene. Er de for store, eller av en type Copilot ikke kan lese?' }
  # Wait until every file shows up and nothing is uploading any more
  $names = $files | ForEach-Object { [IO.Path]::GetFileNameWithoutExtension($_) }
  $ready = WaitFor {
    $all = @(Elements $win | ForEach-Object { $_.Current.Name })
    $seen = @($names | Where-Object { $n = $_; $short = $n.Substring(0, [Math]::Min(12, $n.Length)); $all | Where-Object { $_ -like "*$short*" } })
    $busy = @($all | Where-Object { Like $_ $N.uploading })
    if ($seen.Count -ge $names.Count -and $busy.Count -eq 0) { 'ok' }
  } 120
  if (-not $ready) { Warn 'Fikk ikke bekreftet at alle filene er lastet opp. Sjekk vedleggene i Copilot.' }
  Start-Sleep -Seconds 2
}

# ---------------------------------------------------------------- messages
$msgs = @($job.messages)
for ($i = 0; $i -lt $msgs.Count; $i++) {
  $label = if ($msgs.Count -gt 1) { "Sender melding $($i + 1) av $($msgs.Count)" } else { 'Sender meldingen' }
  Step 'send' $label
  $before = CountEl $win $N.copy @('Button')
  Front $hwnd
  $ed = Editor $win
  if (-not $ed) { Fail 'noeditor' 'Fant ikke skrivefeltet i Copilot.' }
  $ed.SetFocus(); Start-Sleep -Milliseconds 300
  SetClip ([string]$msgs[$i])
  Keys '^a'; Keys '^v'; Start-Sleep -Milliseconds 700; Keys '{ENTER}'
  Start-Sleep -Seconds 2

  Step 'wait' $(if ($i -lt $msgs.Count - 1) { 'Copilot leser materialet' } else { 'Copilot tenker og skriver' })
  $t0 = Get-Date
  $script:nextTick = 15
  $script:idleSince = $null
  $script:nudged = $false
  $done = WaitFor {
    $all = @(Elements $win)
    $names = $all | ForEach-Object { $_.Current.Name }
    if (@($names | Where-Object { Like $_ $N.failure }).Count) { return 'failed' }
    $busy = @($all | Where-Object { $_.Current.ControlType -eq $CT::Button -and (Like $_.Current.Name $N.stop) }).Count
    $copies = @($all | Where-Object { $_.Current.ControlType -eq $CT::Button -and (Like $_.Current.Name $N.copy) }).Count
    if ($busy -eq 0 -and $copies -gt $before) { return 'done' }
    # Chromium stops drawing a window that is hidden behind others, so the
    # reply's buttons never appear. If Copilot looks idle, bring it forward once.
    if ($busy -eq 0) {
      if (-not $script:idleSince) { $script:idleSince = Get-Date }
      elseif (-not $script:nudged -and ((Get-Date) - $script:idleSince).TotalSeconds -gt 6) { Front $hwnd; $script:nudged = $true }
    } else { $script:idleSince = $null; $script:nudged = $false }
    $sec = [int]((Get-Date) - $t0).TotalSeconds
    if ($sec -ge $script:nextTick) { Emit @{ event = 'tick'; seconds = $sec }; $script:nextTick = $sec + 15 }
    return $null
  } $timeout
  if ($done -eq 'failed') { Fail 'copilot' 'Copilot meldte en feil («something happened»). Prøv igjen, gjerne med færre oppgaver om gangen.' }
  if (-not $done) { Fail 'timeout' "Copilot svarte ikke innen $([int]($timeout / 60)) minutter." }
  Start-Sleep -Seconds 1
}

# ---------------------------------------------------------------- read the reply
Step 'read' 'Henter svaret'
Front $hwnd
$copies = @(Elements $win | Where-Object { $_.Current.ControlType -eq $CT::Button -and (Like $_.Current.Name $N.copy) })
if (-not $copies.Count) { Fail 'read' 'Fant ikke kopier-knappen under svaret.' }
try { [System.Windows.Forms.Clipboard]::Clear() } catch {}
Act $copies[-1] | Out-Null
$text = WaitFor { try { $t = [System.Windows.Forms.Clipboard]::GetText(); if ($t) { $t } } catch { $null } } 5
if (-not $text) { Fail 'read' 'Fikk ikke tak i svaret fra Copilot.' }
if ($null -ne $savedClip) { try { [System.Windows.Forms.Clipboard]::SetText($savedClip) } catch {} }
if ($job.returnHwnd) { Front $job.returnHwnd }
Emit @{ event = 'result'; text = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($text)) }
exit 0
