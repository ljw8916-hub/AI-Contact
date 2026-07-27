# Builds data/faq.json from FAQ/FAQ.xlsx (or FAQ_정리.xlsx) and copies images to assets/faq/
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent

$xlsxCandidates = @(
    (Join-Path $root 'FAQ\FAQ_정리.xlsx'),
    (Join-Path $root 'FAQ\FAQ.xlsx')
)
$xlsxPath = $xlsxCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $xlsxPath) {
    throw 'FAQ xlsx not found (FAQ_정리.xlsx or FAQ.xlsx).'
}

$imageSourceDir = Join-Path $root 'FAQ\FAQ image'
if (-not (Test-Path $imageSourceDir)) {
    throw "Image folder not found: $imageSourceDir"
}

$destImageDir = Join-Path $root 'assets\faq'
$outPath = Join-Path $root 'data\faq.json'

Add-Type -AssemblyName System.IO.Compression.FileSystem

function Get-ColumnIndex([string]$cellRef) {
    $letters = ($cellRef -replace '\d', '')
    $index = 0
    foreach ($ch in $letters.ToCharArray()) {
        $index = $index * 26 + ([int][char]$ch - [int][char]'A' + 1)
    }
    return $index - 1
}

function Get-SharedText($node) {
    if ($null -eq $node) { return '' }
    if ($node.t) {
        if ($node.t -is [System.Xml.XmlElement]) { return [string]$node.t.InnerText }
        return [string]$node.t
    }
    if ($node.r) {
        return (($node.r | ForEach-Object {
            if ($_.t) {
                if ($_.t -is [System.Xml.XmlElement]) { [string]$_.t.InnerText } else { [string]$_.t }
            } else { '' }
        }) -join '')
    }
    return ''
}

function Get-CellText($cell, [string[]]$shared) {
    if ($cell.t -eq 's') { return $shared[[int]$cell.v] }
    if ($cell.t -eq 'inlineStr' -and $cell.is) { return Get-SharedText $cell.is }
    if ($cell.v) { return [string]$cell.v }
    return ''
}

function Read-XlsxFirstSheet([string]$path) {
    $temp = Join-Path ([System.IO.Path]::GetTempPath()) ([System.Guid]::NewGuid().ToString())
    [System.IO.Compression.ZipFile]::ExtractToDirectory($path, $temp)
    try {
        $shared = @()
        $sharedPath = Join-Path $temp 'xl\sharedStrings.xml'
        if (Test-Path $sharedPath) {
            [xml]$sharedXml = Get-Content $sharedPath -Encoding UTF8
            foreach ($si in $sharedXml.sst.si) {
                $shared += Get-SharedText $si
            }
        }

        [xml]$workbook = Get-Content (Join-Path $temp 'xl\workbook.xml') -Encoding UTF8
        $relsPath = Join-Path $temp 'xl\_rels\workbook.xml.rels'
        [xml]$rels = Get-Content $relsPath -Encoding UTF8
        $relMap = @{}
        foreach ($rel in $rels.Relationships.Relationship) {
            $relMap[[string]$rel.Id] = [string]$rel.Target
        }

        $firstSheet = $workbook.workbook.sheets.sheet | Select-Object -First 1
        $rid = $firstSheet.GetAttribute('id', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships')
        if (-not $rid) { $rid = [string]$firstSheet.'r:id' }
        $target = $relMap[$rid].TrimStart('/')
        if ($target.StartsWith('xl/') -or $target.StartsWith('xl\')) {
            $sheetFile = Join-Path $temp ($target -replace '/', '\')
        } else {
            $sheetFile = Join-Path $temp ('xl\' + ($target -replace '/', '\'))
        }

        [xml]$sheetXml = Get-Content $sheetFile -Encoding UTF8
        $rows = @{}
        foreach ($row in $sheetXml.worksheet.sheetData.row) {
            $rowIndex = [int]$row.r - 1
            $cells = @{}
            foreach ($cell in $row.c) {
                $col = Get-ColumnIndex ([string]$cell.r)
                $cells[$col] = Get-CellText $cell $shared
            }
            $rows[$rowIndex] = $cells
        }
        return $rows
    }
    finally {
        Remove-Item $temp -Recurse -Force -ErrorAction SilentlyContinue
    }
}

function Get-CellValue($cells, [int]$index) {
    if ($cells.ContainsKey($index) -and $null -ne $cells[$index]) {
        return [string]$cells[$index]
    }
    return ''
}

function Parse-QuestionNumber([string]$questionText) {
    if ($questionText -match '(?i)\bQ\s*(\d+)\s*\.') {
        return [int]$Matches[1]
    }
    return $null
}

function Parse-ImageFileName([string]$fileName) {
    $base = [System.IO.Path]::GetFileNameWithoutExtension($fileName)
    if ($base -match '^(\d+)-(\d+)A?$') {
        return @{
            question = [int]$Matches[1]
            order = [int]$Matches[2]
            fileName = $fileName
        }
    }
    if ($base -match '^(\d+)A?$') {
        return @{
            question = [int]$Matches[1]
            order = 1
            fileName = $fileName
        }
    }
    return $null
}

function Replace-MarkdownImages([string]$answer, [string[]]$imagePaths) {
    $pattern = '!\[([^\]]*)\]\([^)]*\)'
    $index = 0
    $sb = New-Object System.Text.StringBuilder
    $lastPos = 0
    foreach ($match in [regex]::Matches($answer, $pattern)) {
        [void]$sb.Append($answer.Substring($lastPos, $match.Index - $lastPos))
        $alt = $match.Groups[1].Value
        if ($index -lt $imagePaths.Count) {
            $path = $imagePaths[$index]
            [void]$sb.Append('![' + $alt + '](' + $path + ')')
            $index++
        } else {
            [void]$sb.Append($match.Value)
        }
        $lastPos = $match.Index + $match.Length
    }
    [void]$sb.Append($answer.Substring($lastPos))
    return @{
        text = $sb.ToString()
        replaced = $index
    }
}

# --- Read FAQ rows (skip header row 0) ---
$sheetRows = Read-XlsxFirstSheet -path $xlsxPath
$faqItems = New-Object System.Collections.Generic.List[object]
$rowNum = 0

foreach ($rowIndex in ($sheetRows.Keys | Sort-Object { [int]$_ })) {
    if ([int]$rowIndex -eq 0) { continue }
    $cells = $sheetRows[$rowIndex]
    $category = (Get-CellValue $cells 0).Trim()
    $question = (Get-CellValue $cells 1).Trim()
    $answer = (Get-CellValue $cells 2).Trim()
    if ($question -eq '' -and $answer -eq '') { continue }

    $rowNum++
    $qFromText = Parse-QuestionNumber $question
    $qNum = if ($null -ne $qFromText) { $qFromText } else { $rowNum }

    $faqItems.Add([pscustomobject]@{
        rowOrder = $rowNum
        questionNum = $qNum
        category = $category
        question = $question
        answer = $answer
    }) | Out-Null
}

# --- Map image files ---
$allImages = Get-ChildItem -Path $imageSourceDir -File | Where-Object { $_.Extension -match '^\.(png|jpe?g|gif|webp)$' }
$imagesByQuestion = @{}
$unparsedImageFiles = New-Object System.Collections.Generic.List[string]

foreach ($img in $allImages) {
    $parsed = Parse-ImageFileName $img.Name
    if (-not $parsed) {
        $unparsedImageFiles.Add($img.Name) | Out-Null
        continue
    }
    $q = $parsed.question
    if (-not $imagesByQuestion.ContainsKey($q)) {
        $imagesByQuestion[$q] = New-Object System.Collections.Generic.List[object]
    }
    $imagesByQuestion[$q].Add([pscustomobject]@{
        order = $parsed.order
        fileName = $parsed.fileName
        sourcePath = $img.FullName
    }) | Out-Null
}

foreach ($key in @($imagesByQuestion.Keys)) {
    $imagesByQuestion[$key] = @($imagesByQuestion[$key] | Sort-Object { $_.order })
}

# Special: shared image for Q14, Q15, Q16 (single file covers all three)
$shared141516 = Join-Path $imageSourceDir '14_15_16Q.png'
if (Test-Path $shared141516) {
    foreach ($q in 14, 15, 16) {
        $existing = @()
        if ($imagesByQuestion.ContainsKey($q)) {
            $existing = @($imagesByQuestion[$q])
        }
        $existing += [pscustomobject]@{
            order = 999
            fileName = '14_15_16Q.png'
            sourcePath = $shared141516
        }
        $imagesByQuestion[$q] = $existing | Sort-Object { $_.order }
    }
    $idx = $unparsedImageFiles.IndexOf('14_15_16Q.png')
    if ($idx -ge 0) { $unparsedImageFiles.RemoveAt($idx) }
}

# --- Copy images & build JSON ---
if (-not (Test-Path $destImageDir)) {
    New-Item -ItemType Directory -Path $destImageDir -Force | Out-Null
}

$matchSummary = @{}
$result = New-Object System.Collections.Generic.List[object]

foreach ($item in $faqItems) {
    $q = $item.questionNum
    $imageList = @()
    if ($imagesByQuestion.ContainsKey($q)) {
        foreach ($img in $imagesByQuestion[$q]) {
            $destFile = Join-Path $destImageDir $img.fileName
            Copy-Item -Path $img.sourcePath -Destination $destFile -Force
            $imageList += ('assets/faq/' + $img.fileName)
        }
    }

    $placeholderCount = ([regex]::Matches($item.answer, '!\[[^\]]*\]\([^)]*\)')).Count
    $replaceResult = Replace-MarkdownImages -answer $item.answer -imagePaths $imageList
    $replaced = $replaceResult.replaced

    $matchSummary[$q] = @{
        question = $item.question
        imagesAvailable = $imageList.Count
        placeholders = $placeholderCount
        replaced = $replaced
    }

    $result.Add([ordered]@{
        category = $item.category
        question = $item.question
        answer = $replaceResult.text
    }) | Out-Null
}

$json = $result | ConvertTo-Json -Depth 5 -Compress:$false
[System.IO.File]::WriteAllText($outPath, $json, [System.Text.UTF8Encoding]::new($false))

Write-Host "Source xlsx: $xlsxPath"
Write-Host "Wrote $($result.Count) FAQ entries to $outPath"
Write-Host ''
Write-Host '=== Image matching per question ==='
foreach ($q in ($matchSummary.Keys | Sort-Object { [int]$_ })) {
    $m = $matchSummary[$q]
    Write-Host ("Q{0}: images={1}, placeholders={2}, replaced={3}" -f $q, $m.imagesAvailable, $m.placeholders, $m.replaced)
}

if ($unparsedImageFiles.Count -gt 0) {
    Write-Host ''
    Write-Host '=== Unmatched image files (naming pattern) ==='
    foreach ($f in $unparsedImageFiles) {
        Write-Host $f
    }
}

# Images mapped but no FAQ question number
$faqQuestionNums = @($faqItems | ForEach-Object { $_.questionNum })
foreach ($qKey in $imagesByQuestion.Keys) {
    if ($faqQuestionNums -notcontains $qKey) {
        Write-Host ("Warning: images for Q{0} but no FAQ row with that number" -f $qKey)
    }
}
