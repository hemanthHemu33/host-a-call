$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

function Invoke-QualityStep {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][scriptblock]$Command
    )

    Write-Host "Running $Name..."
    & $Command
    if ($LASTEXITCODE -ne 0) {
        throw "$Name failed with exit code $LASTEXITCODE."
    }
}

Invoke-QualityStep 'format check' { pnpm format:check }
Invoke-QualityStep 'lint' { pnpm lint }
Invoke-QualityStep 'type check' { pnpm typecheck }
Invoke-QualityStep 'unit and configured integration tests' { pnpm test }
Invoke-QualityStep 'unused code and dependency analysis' { pnpm knip }
Invoke-QualityStep 'spelling check' { pnpm spellcheck }
Invoke-QualityStep 'production builds' { pnpm build }
Invoke-QualityStep 'diff whitespace validation' { git diff --check }
