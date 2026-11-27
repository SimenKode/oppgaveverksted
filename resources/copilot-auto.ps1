# Drives the Copilot app on Windows through UI Automation, so Oppgaveverksted
# can send a prompt and read the reply without the lecturer copying anything.
# Nothing here needs administrator rights. All AI work still happens in
# Copilot, in the lecturer's own signed-in Copilot app.
#
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -STA -File copilot-auto.ps1 -JobFile job.json
# job.json: { "messages": [{ "text": "..", "attachments": ["C:\\..."] }, ..],
#             "newChat": true, "thinkDeeper": true, "returnHwnd": 0, "timeoutSec": 900 }
# Each message's files are attached right before that message is sent.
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
[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern System.IntPtr SendMessage(System.IntPtr h, uint m, System.IntPtr w, string l);
[DllImport("user32.dll")] public static extern bool PostMessage(System.IntPtr h, uint m, System.IntPtr w, System.IntPtr l);
'@
} catch { Fail 'setup' "Kunne ikke laste Windows UI Automation: $($_.Exception.Message)" }

$job = Get-Content -Raw -Encoding UTF8 $JobFile | ConvertFrom-Json
$timeout = if ($job.timeoutSec) { [int]$job.timeoutSec } else { 900 }

$AE = [System.Windows.Automation.AutomationElement]
$TS = [System.Windows.Automation.TreeScope]
$CT = [System.Windows.Automation.ControlType]
$ANY = [System.Windows.Automation.Condition]::TrueCondition

# Names in English and Norwegian. Matching is with -like, so * is a wildcard.
$UI = @{
  newChat    = @('New chat', 'Ny chat', 'Ny samtale')
  model      = @('*Model Selector*', '*modellvelger*', '*Modellvelger*')
  think      = @('Think deeper*', 'Tenk grundig*', 'Tenk dypere*')
  sources    = @('Add and manage sources', 'Legg til og administrer kilder', 'Legg til*kilder*', 'Add content*')
  upload     = @('Upload files', 'Last opp filer', 'Upload file*', 'Last opp fil*')
  copy       = @('Copy Response', 'Copy response', 'Kopier svar', 'Kopier svaret')
  send       = @('Send', 'Send message', 'Submit', 'Send melding', 'Send meldingen', 'Sende')
  stop       = @('Stop*', 'Stopp*')
  uploading  = @('*Uploading*', '*Laster opp*')
  # A standing notice ("Uploading from device will send a copy to OneDrive") is not an upload in progress
  notBusy    = @('*OneDrive*', '*send a copy*', '*sender en kopi*', '*Manage uploads*', '*Behandle opplastinger*')
  removeFile = @('Remove attachment*', 'Fjern vedlegg*', 'Fjern*vedlegg*')
  fileLimit  = @('*up to * files*', '*maximum*file*', '*file limit*', '*too many files*', '*opptil * filer*', '*maks* filer*', '*for mange filer*')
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
  try {
    if ($e.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$p)) { $p.Invoke(); return $true }
    if ($e.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$p)) { $p.Select(); return $true }
    if ($e.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$p)) {
      # A menu left open counts as opened
      if ($p.Current.ExpandCollapseState -eq [System.Windows.Automation.ExpandCollapseState]::Expanded) { return $true }
      $p.Expand(); return $true
    }
  } catch {
    Start-Sleep -Milliseconds 400
    try { if ($e.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$p)) { $p.Invoke(); return $true } } catch {}
  }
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

function IsFront($hwnd) { [OV.U32]::GetForegroundWindow() -eq [IntPtr]$hwnd }

# Keystrokes go to whatever window has focus. Never type unless the window we
# mean is in front, so nothing ends up in another program.
function EnsureFront($hwnd, $what) {
  for ($i = 0; $i -lt 4; $i++) { if (IsFront $hwnd) { return }; Front $hwnd }
  if (IsFront $hwnd) { return }
  Fail 'focus' "Fikk ikke $what foran, så programmet stoppet før det skrev noe. Ikke bruk mus og tastatur mens Copilot styres. Prøv igjen."
}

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

# The text in Copilot's message field, or $null if it cannot be read
function EditorText($e) {
  $p = $null
  try { if ($e.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$p)) { return [string]$p.Current.Value } } catch {}
  try { if ($e.TryGetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern, [ref]$p)) { return [string]$p.DocumentRange.GetText(-1) } } catch {}
  return $null
}

# The send button sits next to the message field (it only exists while the field has text)
function SendButton($e) {
  $tw = [System.Windows.Automation.TreeWalker]::ControlViewWalker
  $isButton = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::Button)
  $box = $e
  for ($d = 0; $d -lt 6; $d++) {
    $box = $tw.GetParent($box)
    if (-not $box) { break }
    foreach ($b in $box.FindAll($TS::Descendants, $isButton)) { if (Like $b.Current.Name $UI.send) { return $b } }
  }
  return $null
}

# Paste one message, wait until all of it is in the field, press Send and
# check that Copilot took it. Long messages need close to a second to land in
# the field (more while Copilot is busy), so a fixed pause is not enough.
function PasteAndSend($text) {
  $want = ($text -replace "`r", '').TrimEnd().Length
  $min = [int]($want * 0.97)
  $readable = $null -ne (EditorText $script:ed)
  for ($attempt = 1; $attempt -le 3; $attempt++) {
    $cur = EditorText $script:ed
    if (-not $readable -or $null -eq $cur -or $cur.Length -lt $min) {
      EnsureFront $hwnd 'Copilot'
      $script:ed.SetFocus(); Start-Sleep -Milliseconds 300
      EnsureFront $hwnd 'Copilot'
      SetClip $text
      Keys '^a'; Keys '^v'
      if ($readable) {
        $script:lastLen = -1; $script:stable = 0
        $in = WaitFor {
          $t = EditorText $script:ed
          $n = if ($null -eq $t) { -1 } else { $t.TrimEnd().Length }
          if ($n -ge $min -and $n -eq $script:lastLen) { $script:stable++ } else { $script:stable = 0 }
          $script:lastLen = $n
          if ($script:stable -ge 2) { 'ok' }
        } 60
        if (-not $in) { Warn "Teksten kom ikke helt inn i Copilot (forsøk $attempt av 3)."; continue }
      } else {
        Start-Sleep -Milliseconds ([Math]::Min(8000, 1500 + $want / 10))
      }
    }
    $btn = WaitFor { $b = SendButton $script:ed; if ($b -and $b.Current.IsEnabled) { $b } } 10
    if ($btn) { Act $btn | Out-Null } else { EnsureFront $hwnd 'Copilot'; Keys '{ENTER}' }
    # Sent when the field empties, or Copilot shows its stop button
    $sent = WaitFor {
      $t = EditorText $script:ed
      if ($null -ne $t -and $t.Trim().Length -lt [Math]::Max(5, [int]($want * 0.05))) { return 'ok' }
      if ($null -eq $t -and (FindEl $win $UI.stop @('Button'))) { return 'ok' }
    } 15
    if ($sent) { return }
    Warn "Copilot tok ikke imot meldingen (forsøk $attempt av 3). Prøver igjen."
  }
  # Last resort: the lecturer presses Send. The field emptying means it went.
  Step 'send' 'Trykk Send i Copilot'
  Warn 'Programmet fikk ikke sendt meldingen. Trykk Send-knappen i Copilot, så fortsetter programmet.'
  $sent = WaitFor { $t = EditorText $script:ed; if ($null -ne $t -and $t.Trim().Length -lt 5) { 'ok' } } 180
  if (-not $sent) { Fail 'send' 'Meldingen ble ikke sendt i Copilot. Sjekk Copilot-vinduet og prøv igjen.' }
}

# Copilot's file dialog is a child of its window (and belongs to another
# process). Hidden Explorer dialogs share the class name, so never search the
# whole desktop for "#32770".
function FileDialog {
  $cls = New-Object System.Windows.Automation.PropertyCondition($AE::ClassNameProperty, '#32770')
  foreach ($d in $win.FindAll($TS::Children, $cls)) { return $d }
  foreach ($d in $AE::RootElement.FindAll($TS::Children, $cls)) { if (Like $d.Current.Name @('Open', 'Åpne', 'Upload*', 'Last opp*')) { return $d } }
  return $null
}

function DialogPart($dlg, $id, $cls) {
  foreach ($e in $dlg.FindAll($TS::Descendants, (New-Object System.Windows.Automation.PropertyCondition($AE::AutomationIdProperty, $id)))) {
    if ($e.Current.ClassName -eq $cls -and $e.Current.NativeWindowHandle) { return [IntPtr]$e.Current.NativeWindowHandle }
  }
  return [IntPtr]::Zero
}

# Type into the dialog's file name box and press Open, by window messages
# (no keystrokes, so nothing can end up in another window).
function DialogSubmit($dlg, $text) {
  $edit = DialogPart $dlg '1148' 'Edit'
  $ok = DialogPart $dlg '1' 'Button'
  if ($edit -eq [IntPtr]::Zero -or $ok -eq [IntPtr]::Zero) {
    EnsureFront $dlg.Current.NativeWindowHandle 'fildialogen'
    SetClip $text; Keys '^a'; Keys '^v'; Start-Sleep -Milliseconds 300; Keys '{ENTER}'
    return
  }
  [OV.U32]::SendMessage($edit, 0x000C, [IntPtr]::Zero, $text) | Out-Null   # WM_SETTEXT
  Start-Sleep -Milliseconds 200
  [OV.U32]::PostMessage($ok, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null   # BM_CLICK
}

function DialogCancel($dlg) {
  $c = DialogPart $dlg '2' 'Button'
  if ($c -ne [IntPtr]::Zero) { [OV.U32]::PostMessage($c, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null }
}

# Files waiting in the message box: one chip per file (with a remove button),
# and "+N" for the rest. Sent messages show chips too, so count only inside
# the bar that holds the remove buttons.
function AttachedCount {
  $tw = [System.Windows.Automation.TreeWalker]::ControlViewWalker
  $isButton = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::Button)
  $bar = $null
  foreach ($b in $win.FindAll($TS::Descendants, $isButton)) {
    if ($b.Current.Name -and (Like $b.Current.Name $UI.removeFile)) {
      $p = $b
      for ($k = 0; $k -lt 4 -and $p; $k++) { $p = $tw.GetParent($p); if ($p -and $p.Current.ControlType -eq $CT::ToolBar) { $bar = $p; break } }
      if (-not $bar) { $bar = $tw.GetParent($tw.GetParent($b)) }
      break
    }
  }
  if (-not $bar) { return 0 }
  $n = 0
  foreach ($b in $bar.FindAll($TS::Descendants, $isButton)) {
    $name = $b.Current.Name
    if (-not $name) { continue }
    if (Like $name $UI.removeFile) { $n++ } elseif ($name -match '^\+(\d+)$') { $n += [int]$Matches[1] }
  }
  return $n
}

$stageRoot = Join-Path $env:TEMP 'oppgaveverksted-vedlegg'
Get-ChildItem $stageRoot -Directory -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-1) } | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue

# One trip through the file dialog. Returns 'ok', or the most files Copilot
# said it takes at a time when it refused them.
function AttachBatch([string[]]$paths) {
  # The dialog takes several files only from one folder, so copy them into one
  $stage = Join-Path $stageRoot ([guid]::NewGuid().ToString('N').Substring(0, 8))
  New-Item -ItemType Directory -Force $stage | Out-Null
  $names = @()
  foreach ($p in $paths) {
    $name = [IO.Path]::GetFileName($p); $base = [IO.Path]::GetFileNameWithoutExtension($p); $ext = [IO.Path]::GetExtension($p); $k = 2
    while ($names -contains $name) { $name = "$base ($k)$ext"; $k++ }
    Copy-Item -LiteralPath $p -Destination (Join-Path $stage $name)
    $names += $name
  }
  $before = AttachedCount
  EnsureFront $hwnd 'Copilot'
  $src = WaitFor { FindEl $win $UI.sources @('Button', 'MenuItem') } 15
  if (-not $src) { Fail 'attach' 'Fant ikke knappen for å legge ved filer i Copilot.' }
  Act $src | Out-Null
  $up = WaitFor { FindEl $AE::RootElement $UI.upload @('MenuItem', 'Button') } 5
  if (-not $up) { EnsureFront $hwnd 'Copilot'; Keys '{ESC}'; Fail 'attach' 'Fant ikke «Upload files» i Copilot.' }
  Act $up | Out-Null
  $dlg = WaitFor { FileDialog } 10
  if (-not $dlg) { Fail 'attach' 'Fildialogen åpnet seg ikke.' }
  Start-Sleep -Milliseconds 500
  # Go to the folder first, then pick the files by name
  DialogSubmit $dlg $stage
  $leaf = Split-Path $stage -Leaf
  WaitFor { if (Elements $dlg | Where-Object { $_.Current.Name -like "Address:*$leaf" -or $_.Current.Name -like "Adresse:*$leaf" }) { 'ok' } } 5 | Out-Null
  Start-Sleep -Milliseconds 300
  DialogSubmit $dlg (($names | ForEach-Object { '"' + $_ + '"' }) -join ' ')
  $gone = WaitFor { if (-not (FileDialog)) { 'ok' } } 10
  if (-not $gone) {
    $d = FileDialog; if ($d) { DialogCancel $d }
    Fail 'attach' 'Copilot godtok ikke filene. Er de for store, eller av en type Copilot ikke kan lese?'
  }
  # Wait until every file is in the message box and nothing is uploading
  $want = $before + $names.Count
  $ready = WaitFor {
    $all = @(Elements $win | ForEach-Object { $_.Current.Name } | Where-Object { $_ })
    $lim = @($all | Where-Object { Like $_ $UI.fileLimit })
    if ($lim.Count) { $script:limitText = $lim[0]; return 'limit' }
    $busy = @($all | Where-Object { (Like $_ $UI.uploading) -and -not (Like $_ $UI.notBusy) }).Count
    if ($busy -eq 0 -and (AttachedCount) -ge $want) { return 'ok' }
  } 180
  if ($ready -eq 'limit') {
    $max = if ($script:limitText -match '(\d+)\s*(files|filer)') { [int]$Matches[1] } else { 0 }
    # The notice stays a few seconds; let it go before the next try
    WaitFor { if (-not @(Elements $win | Where-Object { $_.Current.Name -and (Like $_.Current.Name $UI.fileLimit) }).Count) { 'ok' } } 15 | Out-Null
    return $max
  }
  if (-not $ready) { Warn 'Fikk ikke bekreftet at alle filene er lastet opp. Sjekk vedleggene i Copilot.' }
  Start-Sleep -Seconds 1
  return 'ok'
}

# Send one message and wait for Copilot's reply
function SendAndWait([string]$text, [string]$sendLabel, [string]$waitLabel) {
  Step 'send' $sendLabel
  $before = CountEl $win $UI.copy @('Button')
  Front $hwnd
  $script:ed = Editor $win
  if (-not $script:ed) { Fail 'noeditor' 'Fant ikke skrivefeltet i Copilot.' }
  PasteAndSend $text
  Start-Sleep -Seconds 1

  Step 'wait' $waitLabel
  $t0 = Get-Date
  $script:nextTick = 15
  $script:idleSince = $null
  $script:nudged = $false
  $done = WaitFor {
    $all = @(Elements $win)
    $labels = $all | ForEach-Object { $_.Current.Name }
    if (@($labels | Where-Object { Like $_ $UI.failure }).Count) { return 'failed' }
    $busy = @($all | Where-Object { $_.Current.ControlType -eq $CT::Button -and (Like $_.Current.Name $UI.stop) }).Count
    $copies = @($all | Where-Object { $_.Current.ControlType -eq $CT::Button -and (Like $_.Current.Name $UI.copy) }).Count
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

# Copilot takes only so many files in one message (5 for a personal account
# in November 2026, 3 for some others). Fill each message up to the limit and
# send the rest in short in-between messages. If Copilot refuses files, the
# limit is read from its notice and used from then on.
$script:perMessage = if ($job.filesPerMessage) { [int]$job.filesPerMessage } else { 5 }
$script:extraTurns = 0
function SendFilesSoFar {
  $script:extraTurns++
  $t = if ($job.filesOnlyText) { [string]$job.filesOnlyText } else { 'Her er flere vedlegg til oppdraget som kommer. Les dem, men ikke gjør noe med dem ennå. Svar bare: «Mottatt».' }
  SendAndWait $t "Sender vedlegg (runde $($script:extraTurns))" 'Copilot tar imot vedleggene'
}

function AttachFiles([string[]]$paths) {
  $paths = @($paths | Where-Object { $_ -and (Test-Path -LiteralPath $_) })
  if (-not $paths.Count) { return }
  Step 'attach' ("Legger ved {0} fil{1}" -f $paths.Count, $(if ($paths.Count -eq 1) { '' } else { 'er' }))
  $i = 0
  $refused = 0
  while ($i -lt $paths.Count) {
    $inBox = AttachedCount
    $room = $script:perMessage - $inBox
    if ($room -le 0) { SendFilesSoFar; Step 'attach' 'Legger ved flere filer'; continue }
    $take = [Math]::Min($room, $paths.Count - $i)
    $r = AttachBatch $paths[$i..($i + $take - 1)]
    if ($r -eq 'ok') { $i += $take; $refused = 0; continue }
    $refused++
    if ($refused -gt 3) { Fail 'attachlimit' "Copilot tok ikke imot filene. Copilot sa: «$($script:limitText)»" }
    # The limit counts files already waiting in the message box too
    $limit = [int]$r
    if ($limit -le 0 -or $limit -ge $take + $inBox) { $script:perMessage = if ($inBox -gt 0) { $inBox } else { [Math]::Max(1, $take - 1) } }
    else { $script:perMessage = [Math]::Max(1, $limit) }
    Emit @{ event = 'filelimit'; value = $script:perMessage }
    Warn "Copilot tar bare $($script:perMessage) filer per melding. Programmet sender resten i flere runder."
  }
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
  $nc = FindEl $win $UI.newChat @('Hyperlink', 'Button', 'ListItem')
  if ($nc) { Act $nc | Out-Null; Start-Sleep -Milliseconds 1500 } else { Warn 'Fant ikke «New chat»; fortsetter i samtalen som er åpen.' }
  $ed = WaitFor { Editor $win } 15
}

if ($job.thinkDeeper) {
  Step 'model' 'Velger Think deeper'
  $ms = FindEl $win $UI.model @('Button')
  if ($ms -and -not (Like $ms.Current.Name $UI.think)) {
    Act $ms | Out-Null
    $td = WaitFor { FindEl $AE::RootElement $UI.think @('RadioButton', 'MenuItem', 'ListItem', 'Button') } 5
    if ($td) { Act $td | Out-Null; Start-Sleep -Milliseconds 600 } else { Keys '{ESC}'; Warn 'Fant ikke «Think deeper»; Copilot bruker standardmodellen.' }
  } elseif (-not $ms) { Warn 'Fant ikke modellvelgeren; Copilot bruker standardmodellen.' }
}

# ---------------------------------------------------------------- messages
$msgs = @($job.messages)
for ($i = 0; $i -lt $msgs.Count; $i++) {
  $m = $msgs[$i]
  $text = if ($m -is [string]) { $m } else { [string]$m.text }
  $files = if ($m -is [string]) { @() } else { @($m.attachments) }
  if ($files.Count) { AttachFiles $files }
  $label = if ($msgs.Count -gt 1) { "Sender melding $($i + 1) av $($msgs.Count)" } else { 'Sender meldingen' }
  SendAndWait $text $label $(if ($i -lt $msgs.Count - 1) { 'Copilot leser materialet' } else { 'Copilot tenker og skriver' })
}

# ---------------------------------------------------------------- read the reply
Step 'read' 'Henter svaret'
Front $hwnd
$copies = @(Elements $win | Where-Object { $_.Current.ControlType -eq $CT::Button -and (Like $_.Current.Name $UI.copy) })
if (-not $copies.Count) { Fail 'read' 'Fant ikke kopier-knappen under svaret.' }
try { [System.Windows.Forms.Clipboard]::Clear() } catch {}
Act $copies[-1] | Out-Null
$text = WaitFor { try { $t = [System.Windows.Forms.Clipboard]::GetText(); if ($t) { $t } } catch { $null } } 5
if (-not $text) { Fail 'read' 'Fikk ikke tak i svaret fra Copilot.' }
if ($null -ne $savedClip) { try { [System.Windows.Forms.Clipboard]::SetText($savedClip) } catch {} }
if ($job.returnHwnd) { Front $job.returnHwnd }
Emit @{ event = 'result'; text = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($text)) }
exit 0
