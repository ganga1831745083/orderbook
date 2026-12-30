$ErrorActionPreference = 'Stop'
$root = 'c:\AI\VSCode\Project'
$owner = 'ganga1831745083'
$repo = 'orderbook'
$cfgPath = Join-Path $env:USERPROFILE '.codebuddy\mcp.json'
$cfg = [System.IO.File]::ReadAllText($cfgPath, [System.Text.Encoding]::UTF8)
$tok = [regex]::Match($cfg, '"GITHUB_PERSONAL_ACCESS_TOKEN"\s*:\s*"([^"]+)"').Groups[1].Value
if (-not $tok) { throw "GitHub token not found in $cfgPath" }
$headers = @{ Authorization = "Bearer $tok"; 'User-Agent' = 'orderbook-sync'; Accept = 'application/vnd.github+json' }
$api = "https://api.github.com/repos/$owner/$repo"

function Api($method, $url, $body) {
  $params = @{ Uri = $url; Method = $method; Headers = $headers; TimeoutSec = 90 }
  if ($body) { $params.Body = ($body | ConvertTo-Json -Depth 8 -Compress); $params.ContentType = 'application/json; charset=utf-8' }
  for ($attempt = 1; $attempt -le 4; $attempt++) {
    try { return Invoke-RestMethod @params }
    catch {
      $resp = $_.Exception.Response
      if (-not $resp) { throw }
      $code = [int]$resp.StatusCode
      if ($code -eq 401) { throw 'GitHub token expired or lacks permission; check ~/.codebuddy/mcp.json' }
      if ($code -eq 403 -and "$($_.Exception.Message)" -match 'rate limit') { $code = 429 }
      if ($code -eq 429 -or $code -ge 500) {
        $retry = 2 * $attempt
        try {
          $ra = $resp.Headers['Retry-After']
          if ($ra) { $retry = [Math]::Min(30, [int]($ra -join '')) }
        } catch {}
        if ($attempt -lt 4) { Start-Sleep -Seconds $retry; continue }
      }
      throw
    }
  }
}

$sha1 = [System.Security.Cryptography.SHA1]::Create()
function GitBlobSha([byte[]]$bytes) {
  $prefix = [System.Text.Encoding]::ASCII.GetBytes("blob $($bytes.Length)`0")
  $all = New-Object byte[] ($prefix.Length + $bytes.Length)
  [Array]::Copy($prefix, 0, $all, 0, $prefix.Length)
  [Array]::Copy($bytes, 0, $all, $prefix.Length, $bytes.Length)
  return [System.BitConverter]::ToString($sha1.ComputeHash($all)).Replace('-', '').ToLower()
}

$remoteTree = Api 'GET' "$api/git/trees/main?recursive=1"
if ($remoteTree.truncated) { throw 'GitHub tree truncated; sync manually' }
$remote = @{}
foreach ($e in $remoteTree.tree) { if ($e.type -eq 'blob') { $remote[$e.path] = $e.sha } }

$skipDirs = @('.codebuddy', '.git', 'node_modules', 'dist', 'uploads', '__pycache__')
$skipExt = @('.log', '.zip', '.ahk', '.key', '.pem', '.pfx', '.bak')
$files = Get-ChildItem $root -Recurse -File -Force | Where-Object {
  $rel = $_.FullName.Substring($root.Length + 1)
  $parts = $rel -split '\\'
  -not ($parts | Where-Object { $skipDirs -contains $_ }) -and
  -not ($skipExt -contains $_.Extension) -and
  $_.Name -ne '.DS_Store' -and $_.Name -ne 'Thumbs.db' -and
  ($_.Name -eq '.env.example' -or ($_.Name -ne '.env' -and $_.Name -notmatch '^\.env(\.|$)'))
} | Sort-Object FullName

$local = @{}
foreach ($f in $files) {
  $rel = $f.FullName.Substring($root.Length + 1).Replace('\', '/')
  $bytes = [System.IO.File]::ReadAllBytes($f.FullName)
  $local[$rel] = @{ sha = (GitBlobSha $bytes); bytes = $bytes }
}

$tree = @()
$added = 0; $updated = 0; $removed = 0
foreach ($rel in $local.Keys) {
  $cur = $local[$rel]
  if ($remote.ContainsKey($rel) -and $remote[$rel] -eq $cur.sha) { continue }
  $b64 = [Convert]::ToBase64String($cur.bytes)
  $blob = Api 'POST' "$api/git/blobs" @{ content = $b64; encoding = 'base64' }
  if ($remote.ContainsKey($rel)) { $updated++ } else { $added++ }
  $tree += @{ path = $rel; mode = '100644'; type = 'blob'; sha = $blob.sha }
}
foreach ($rel in $remote.Keys) {
  # Mirror local deletions while keeping protected README / LICENSE / .github files
  if ($local.ContainsKey($rel)) { continue }
  if ($rel -eq 'README.md' -or $rel -eq 'LICENSE' -or $rel -like '.github/*') { continue }
  $tree += @{ path = $rel; mode = '100644'; type = 'blob'; sha = $null }
  $removed++
}
if ($tree.Count -eq 0) {
  Write-Output "NO_CHANGES: GitHub $owner/$repo is up to date ($($local.Count) local files)"
  exit 0
}

$ref = Api 'GET' "$api/git/ref/heads/main"
$parentSha = $ref.object.sha
$commit0 = Api 'GET' "$api/git/commits/$parentSha"
$newTree = Api 'POST' "$api/git/trees" @{ base_tree = $commit0.tree.sha; tree = $tree }
$stamp = Get-Date -Format 'yyyy-MM-dd HH:mm'
$newCommit = Api 'POST' "$api/git/commits" @{
  message = "sync: $stamp (added=$added updated=$updated removed=$removed)"
  tree = $newTree.sha
  parents = @($parentSha)
}
Api 'PATCH' "$api/git/refs/heads/main" @{ sha = $newCommit.sha; force = $false } | Out-Null
Write-Output "SYNCED: added=$added updated=$updated removed=$removed commit=$($newCommit.sha)"
