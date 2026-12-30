$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$project = Join-Path $root 'src/Luodai/Luodai.csproj'
$target = Join-Path $root 'artifacts/publish'
$properties = ([xml](Get-Content -LiteralPath $project -Raw -Encoding UTF8)).Project.PropertyGroup
$version = $properties.Version
$zip = Join-Path $root "artifacts/Luodai-$version-win-x64.zip"
dotnet publish $project --configuration Release --output $target --nologo
if ($LASTEXITCODE -ne 0) { throw "Publish failed ($LASTEXITCODE)" }

# Never package the whole publish directory. It may contain a live profile.
$files = @(
    (Join-Path $target ($properties.AssemblyName + '.exe'))
    (Join-Path $root 'LICENSE')
    (Join-Path $root 'README.md')
    (Join-Path $root 'src/Luodai/ui/lucide.txt')
    (Join-Path $root 'src/Luodai/ui/notice.txt')
)
Compress-Archive -LiteralPath $files -DestinationPath $zip -Force
Get-FileHash -LiteralPath $zip -Algorithm SHA256
