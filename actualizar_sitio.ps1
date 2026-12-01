# Actualiza el sitio de suscripción en un solo paso.
#
#   .\actualizar_sitio.ps1               datos + página (todo)
#   .\actualizar_sitio.ps1 -SoloDatos    partidos, mercados, parlays, resultados y análisis (lo más común)
#   .\actualizar_sitio.ps1 -SoloPagina   textos, diseño o código de la página (public\)
#
# Necesita las variables de usuario de Windows SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (para los datos)
# y haber hecho una vez "npx.cmd wrangler login" (para la página). La llave nunca se imprime.
param([switch]$SoloDatos, [switch]$SoloPagina)
$ErrorActionPreference = 'Stop'

$py     = 'C:\Users\cesar\AppData\Local\Python\bin\python.exe'
$web    = 'C:\Users\cesar\Documents\Pronosticos Futbol\web'
$datos  = 'C:\Users\cesar\.claude\skills\futbol-predictor\datos'
$hoy    = Get-Date -Format 'yyyy-MM-dd'
$env:FUTBOL_DATA_DIR  = $datos
$env:PYTHONIOENCODING = 'utf-8'

function Paso($texto) { Write-Host ''; Write-Host "== $texto" -ForegroundColor Yellow }

if (-not $SoloPagina) {
    Paso 'Marcadores del día y análisis'
    Push-Location "$datos\analisis"
    try {
        & $py resultados.py $hoy | Out-String | ForEach-Object { ($_.Trim() -split "`n")[-1] }
        # incentivo por posición: rival de la siguiente ronda si gana o si no gana (si falla, el análisis sale sin esa sección)
        & $py ..\..\scripts\cruces.py proximos | Select-Object -Last 1
        & $py diario.py armar
        if ($LASTEXITCODE) { throw 'diario.py armar falló' }
    } finally { Pop-Location }

    # 27-nov-2026: momios de referencia de Caliente y Playdoit (unos 3 min); si falla, el sitio sale sin ellos
    Paso 'Momios de Caliente y Playdoit'
    try { & $py "$web\herramientas\casas.py" | Select-Object -Last 3 } catch { Write-Host "(sin momios de casas: $_)" }

    Paso 'Subiendo datos al sitio'
    $env:SUPABASE_URL = [Environment]::GetEnvironmentVariable('SUPABASE_URL', 'User')
    $env:SUPABASE_SERVICE_ROLE_KEY = [Environment]::GetEnvironmentVariable('SUPABASE_SERVICE_ROLE_KEY', 'User')
    if (-not $env:SUPABASE_URL -or -not $env:SUPABASE_SERVICE_ROLE_KEY) {
        throw 'Faltan las variables de usuario SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.'
    }
    & $py "$web\herramientas\publicar_web.py" --subir
    if ($LASTEXITCODE) { throw 'La subida de datos falló' }
}

if (-not $SoloDatos) {
    Paso 'Armando la página (sin datos de demo ni llaves)'
    $salida = & $py "$web\herramientas\preparar_publicacion.py" 2>&1
    if ($LASTEXITCODE) { $salida | Write-Host; throw 'preparar_publicacion.py falló' }
    $salida | Select-Object -First 1 | Write-Host

    Paso 'Publicando en Cloudflare'
    Push-Location $web
    try { & npx.cmd wrangler deploy; if ($LASTEXITCODE) { throw 'wrangler deploy falló' } } finally { Pop-Location }
}

Write-Host ''
Write-Host 'Listo. Abre https://webpronos.carrillo-torres92.workers.dev/ y recarga con Ctrl+F5.' -ForegroundColor Green
