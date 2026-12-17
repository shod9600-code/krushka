param(
    [int]$Port = 8080
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$RootDir = $PSScriptRoot
if (-not $RootDir) { $RootDir = (Get-Location).Path }

function Read-DotEnv {
    param([string]$EnvPath)
    $vars = @{}
    if (-not (Test-Path -LiteralPath $EnvPath)) { return $vars }
    foreach ($line in (Get-Content -LiteralPath $EnvPath -Encoding UTF8)) {
        $trimmed = $line.Trim()
        if (-not $trimmed -or $trimmed.StartsWith("#")) { continue }
        $idx = $trimmed.IndexOf("=")
        if ($idx -lt 1) { continue }
        $key = $trimmed.Substring(0, $idx).Trim()
        $val = $trimmed.Substring($idx + 1).Trim()
        if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
            $val = $val.Substring(1, $val.Length - 2)
        }
        $vars[$key] = $val
    }
    return $vars
}

function Send-JsonResponse {
    param(
        [System.Net.HttpListenerResponse]$Response,
        [int]$StatusCode,
        [hashtable]$Data
    )
    $json = $Data | ConvertTo-Json -Depth 5 -Compress
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    $Response.StatusCode = $StatusCode
    $Response.ContentType = "application/json; charset=utf-8"
    $Response.ContentLength64 = $bytes.Length
    $Response.OutputStream.Write($bytes, 0, $bytes.Length)
    $Response.OutputStream.Close()
}

function Escape-CsvField {
    param([string]$Value)
    if ($null -eq $Value) { return '""' }
    $escaped = $Value.Replace('"', '""').Replace("`r", " ").Replace("`n", " ")
    return '"' + $escaped + '"'
}

function Append-LeadCsv {
    param(
        [string]$CsvPath,
        $Lead
    )
    $needHeader = -not (Test-Path -LiteralPath $CsvPath)
    $utf8Bom = New-Object System.Text.UTF8Encoding($true)
    $writer = New-Object System.IO.StreamWriter($CsvPath, $true, $utf8Bom)
    try {
        if ($needHeader) {
            $writer.WriteLine("Дата;Источник;Имя;Телефон;Доп. контакт;Способ связи;Курс;Формат;Комментарий")
        }
        $now = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
        $row = @(
            (Escape-CsvField $now),
            (Escape-CsvField ([string]$Lead.source)),
            (Escape-CsvField ([string]$Lead.name)),
            (Escape-CsvField ([string]$Lead.phone)),
            (Escape-CsvField ([string]$Lead.contactExtra)),
            (Escape-CsvField ([string]$Lead.preferredChannel)),
            (Escape-CsvField ([string]$Lead.course)),
            (Escape-CsvField ([string]$Lead.format)),
            (Escape-CsvField ([string]$Lead.comment))
        ) -join ";"
        $writer.WriteLine($row)
    }
    finally {
        $writer.Dispose()
    }
}

function Send-TelegramNotification {
    param(
        [string]$Token,
        [string]$ChatId,
        $Lead
    )
    if (-not $Token -or -not $ChatId) { return $false }

    $lines = @(
        "Новая заявка с сайта учебного центра",
        "Источник: $([string]$Lead.source)",
        "Имя: $([string]$Lead.name)",
        "Телефон: $([string]$Lead.phone)"
    )
    if ($Lead.contactExtra) { $lines += "Доп. контакт: $($Lead.contactExtra)" }
    if ($Lead.preferredChannel) { $lines += "Способ связи: $($Lead.preferredChannel)" }
    if ($Lead.course) { $lines += "Курс: $($Lead.course)" }
    if ($Lead.format) { $lines += "Формат: $($Lead.format)" }
    if ($Lead.comment) { $lines += "Комментарий: $($Lead.comment)" }

    $payload = @{
        chat_id = $ChatId
        text    = ($lines -join "`n")
    } | ConvertTo-Json -Compress

    $uri = "https://api.telegram.org/bot$Token/sendMessage"
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($payload)
    Invoke-RestMethod -Uri $uri -Method Post -ContentType "application/json; charset=utf-8" -Body $bytes | Out-Null
    return $true
}

$envVars = Read-DotEnv -EnvPath (Join-Path $RootDir ".env")
if ($envVars["PORT"] -and ($envVars["PORT"] -as [int])) {
    $Port = [int]$envVars["PORT"]
}

$listener = New-Object System.Net.HttpListener
$prefix = "http://localhost:$Port/"
$listener.Prefixes.Add($prefix)
$listener.Start()

Write-Host "Сайт учебного центра запущен: $prefix" -ForegroundColor Green
Write-Host "Заявки сохраняются в файл: $(Join-Path $RootDir 'leads.csv')"
if ($envVars["TELEGRAM_BOT_TOKEN"] -and $envVars["TELEGRAM_CHAT_ID"]) {
    Write-Host "Отправка заявок в Telegram: ВКЛЮЧЕНА" -ForegroundColor Cyan
} else {
    Write-Host "Отправка заявок в Telegram: отключена (заполните TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID в .env при необходимости)" -ForegroundColor Yellow
}
Write-Host "Нажмите Ctrl+C, чтобы остановить сервер."

$mimeTypes = @{
    ".html" = "text/html; charset=utf-8"
    ".css"  = "text/css; charset=utf-8"
    ".js"   = "application/javascript; charset=utf-8"
    ".json" = "application/json; charset=utf-8"
    ".svg"  = "image/svg+xml"
    ".png"  = "image/png"
    ".jpg"  = "image/jpeg"
    ".ico"  = "image/x-icon"
}

try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $request = $context.Request
        $response = $context.Response

        try {
            $path = $request.Url.AbsolutePath

            if ($request.HttpMethod -eq "GET" -and $path -eq "/api/health") {
                Send-JsonResponse -Response $response -StatusCode 200 -Data @{ ok = $true }
                continue
            }

            if ($request.HttpMethod -eq "POST" -and ($path -eq "/api/leads" -or $path -eq "/api/ariza")) {
                $reader = New-Object System.IO.StreamReader($request.InputStream, [System.Text.Encoding]::UTF8)
                $bodyText = $reader.ReadToEnd()
                $reader.Dispose()

                $lead = $bodyText | ConvertFrom-Json
                if (-not $lead -or -not ([string]$lead.name).Trim() -or -not ([string]$lead.phone).Trim()) {
                    Send-JsonResponse -Response $response -StatusCode 400 -Data @{ ok = $false; error = "Не заполнены имя или контакт" }
                    continue
                }

                # Перечитываем .env, чтобы подхватить изменения без перезапуска
                $currentEnv = Read-DotEnv -EnvPath (Join-Path $RootDir ".env")
                $csvPath = Join-Path $RootDir "leads.csv"
                Append-LeadCsv -CsvPath $csvPath -Lead $lead

                $telegramSent = $false
                $telegramError = $null
                if ($currentEnv["TELEGRAM_BOT_TOKEN"] -and $currentEnv["TELEGRAM_CHAT_ID"]) {
                    try {
                        $telegramSent = Send-TelegramNotification -Token $currentEnv["TELEGRAM_BOT_TOKEN"] -ChatId $currentEnv["TELEGRAM_CHAT_ID"] -Lead $lead
                    }
                    catch {
                        $telegramError = $_.Exception.Message
                        Write-Warning "Ошибка отправки в Telegram: $telegramError"
                    }
                }

                Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Новая заявка: $($lead.name) ($($lead.phone))" -ForegroundColor Green
                Send-JsonResponse -Response $response -StatusCode 200 -Data @{
                    ok           = $true
                    saved        = "leads.csv"
                    telegramSent = $telegramSent
                }
                continue
            }

            if ($path -eq "/") { $path = "/index.html" }
            $relative = $path.TrimStart("/").Replace("/", "\")
            $fullPath = [System.IO.Path]::GetFullPath((Join-Path $RootDir $relative))

            if (-not $fullPath.StartsWith($RootDir, [System.StringComparison]::OrdinalIgnoreCase)) {
                $response.StatusCode = 403
                $response.OutputStream.Close()
                continue
            }

            if ((Test-Path -LiteralPath $fullPath -PathType Leaf) -and ($relative -notmatch '^\.env')) {
                $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
                $response.ContentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { "application/octet-stream" }
                $bytes = [System.IO.File]::ReadAllBytes($fullPath)
                $response.StatusCode = 200
                $response.ContentLength64 = $bytes.Length
                $response.OutputStream.Write($bytes, 0, $bytes.Length)
                $response.OutputStream.Close()
            } else {
                $response.StatusCode = 404
                $notFound = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found")
                $response.ContentLength64 = $notFound.Length
                $response.OutputStream.Write($notFound, 0, $notFound.Length)
                $response.OutputStream.Close()
            }
        }
        catch {
            Write-Warning "Ошибка обработки запроса: $($_.Exception.Message)"
            try {
                Send-JsonResponse -Response $response -StatusCode 500 -Data @{ ok = $false; error = "Ошибка сервера" }
            } catch {}
        }
    }
}
finally {
    $listener.Stop()
    $listener.Close()
}
