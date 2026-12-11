[CmdletBinding()]
param(
  [Parameter(Mandatory = $false)]
  [ValidatePattern('^(fast|full)$')]
  [string]$Tier = 'fast',

  [Parameter(Mandatory = $false)]
  [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if ($Tier -notmatch '^(fast|full)$') {
  throw "Invalid Tier: $Tier"
}

$repoRoot = (Get-Location).Path
if (-not (Test-Path -LiteralPath (Join-Path $repoRoot 'package.json')) -or
    -not (Test-Path -LiteralPath (Join-Path $repoRoot 'cloudbuild.p1-verify.yaml'))) {
  throw 'Run scripts/gcp/verify-cloud.ps1 from the repository or worktree root.'
}

$inWorkTree = (& git rev-parse --is-inside-work-tree 2>$null)
if ($LASTEXITCODE -ne 0 -or ($inWorkTree -join '').Trim() -ne 'true') {
  throw 'Current directory is not a git repository or worktree.'
}

$runId = [guid]::NewGuid().ToString('D')
if ($runId -notmatch '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') {
  throw "Generated run ID failed validation: $runId"
}

$tempBase = 'D:\temp'
$tempDir = Join-Path $tempBase ("or-p1-verify-" + $runId)
$exitCode = 1

try {
  [System.IO.Directory]::CreateDirectory($tempDir) | Out-Null

  $prevEnc = [Console]::OutputEncoding
  try {
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    $rawFiles = & git -c core.quotePath=false ls-files -co --exclude-standard
    if ($LASTEXITCODE -ne 0) {
      throw "git ls-files failed with exit code $LASTEXITCODE"
    }
  } finally {
    [Console]::OutputEncoding = $prevEnc
  }

  $excludeRegex = '(^|/|\\)(\.bridge|\.p1-inputs|node_modules|\.git|\.review-credentials\.local\.json)(/|\\|$)|(^|/|\\)\.env($|\.)'
  $copied = 0

  foreach ($rel in $rawFiles) {
    if ([string]::IsNullOrWhiteSpace($rel)) { continue }
    if ($rel -match $excludeRegex) { continue }
    $normRel = $rel.Replace('/', [System.IO.Path]::DirectorySeparatorChar)
    $src = Join-Path $repoRoot $normRel
    if (-not (Test-Path -LiteralPath $src -PathType Leaf)) { continue }
    $dst = Join-Path $tempDir $normRel
    $dstParent = [System.IO.Path]::GetDirectoryName($dst)
    if ($dstParent) {
      [System.IO.Directory]::CreateDirectory($dstParent) | Out-Null
    }
    [System.IO.File]::Copy($src, $dst, $true)
    $copied++
  }

  $configPath = Join-Path $tempDir 'cloudbuild.p1-verify.yaml'
  if (-not (Test-Path -LiteralPath $configPath -PathType Leaf)) {
    throw 'cloudbuild.p1-verify.yaml missing from snapshot.'
  }

  $substitutions = "_TIER=$Tier,_RUN_ID=$runId"
  if ($DryRun) {
    Write-Output "DRY_RUN: snapshot=$tempDir files=$copied tier=$Tier run_id=$runId"
    Write-Output "DRY_RUN: gcloud builds submit `"$tempDir`" --config=`"$configPath`" --region=us-central1 --project=or-review-client --substitutions=$substitutions"
    $exitCode = 0
  } else {
    Write-Output "Submitting snapshot ($copied files) to Cloud Build: tier=$Tier run_id=$runId"
    & gcloud builds submit $tempDir "--config=$configPath" '--region=us-central1' '--project=or-review-client' "--substitutions=$substitutions"
    $exitCode = $LASTEXITCODE
  }
} finally {
  if ($tempDir -and (Test-Path -LiteralPath $tempDir)) {
    Remove-Item -LiteralPath $tempDir -Recurse -Force
  }
}

exit $exitCode
