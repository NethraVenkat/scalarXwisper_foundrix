param(
    [string]$FrontendUrl = 'http://localhost:5173',
    [string]$BackendUrl = 'http://localhost:3000',
    [string]$AgentUrl = 'http://localhost:8001',
    [string]$ModelUrl = 'http://localhost:8000'
)

$checks = @(
    @{ Name = 'Voice Heat Sheet'; Url = "$($FrontendUrl.TrimEnd('/'))/voice-heat-sheet" },
    @{ Name = 'Foundry backend'; Url = "$($BackendUrl.TrimEnd('/'))/api/v1/health" },
    @{ Name = 'Model service'; Url = "$($ModelUrl.TrimEnd('/'))/health" },
    @{ Name = 'Speech Agent'; Url = "$($AgentUrl.TrimEnd('/'))/copilot/voice/status" }
)

$failed = $false
foreach ($check in $checks) {
    try {
        $response = Invoke-WebRequest -Uri $check.Url -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop
        if ([int]$response.StatusCode -ne 200) {
            throw "Unexpected HTTP status $($response.StatusCode)."
        }
        if ($check.Name -eq 'Speech Agent') {
            $voice = $response.Content | ConvertFrom-Json -ErrorAction Stop
            if ($null -eq $voice.stt_available) {
                throw 'Response missing speech readiness status.'
            }
            if ($voice.stt_available) {
                Write-Host "OK  Speech Agent ($($voice.stt_provider))"
            } else {
                Write-Host "OK  Speech Agent reachable. Agent transcription unavailable ($($voice.local_stt)). Test the browser mic." -ForegroundColor Yellow
            }
        } else {
            Write-Host "OK  $($check.Name)"
        }
    } catch {
        $failed = $true
        Write-Host "FAIL  $($check.Name) at $($check.Url) - $($_.Exception.Message)" -ForegroundColor Red
    }
}

if ($failed) { exit 1 }
Write-Host 'Services are reachable. Verify live microphone input and the report in the browser.'
