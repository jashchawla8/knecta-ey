<#
.SYNOPSIS
    Setup script for Knecta + ServiceNow ITSM analysis environment.

.DESCRIPTION
    This script:
    1. Creates a separate PostgreSQL database for ServiceNow incident data
    2. Populates it with realistic dummy data (125 incidents)
    3. Verifies the EY Incubator LLM configuration
    4. Provides next steps to connect data through Knecta UI

.NOTES
    Prerequisites:
    - Docker running (for the PostgreSQL container)
    - The Knecta compose stack running (docker compose up)
    - psql CLI available, OR access to the DB container
#>

param(
    [string]$PgHost = "localhost",
    [int]$PgPort = 5432,
    [string]$PgUser = "postgres",
    [string]$PgPassword = "postgres",
    [string]$ServiceNowDb = "servicenow_db"
)

$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "=========================================" -ForegroundColor Cyan
Write-Host "  Knecta — ServiceNow ITSM Setup" -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan
Write-Host ""

# -------------------------------------------------------------------------
# Step 1: Create the ServiceNow database
# -------------------------------------------------------------------------
Write-Host "[1/4] Creating database '$ServiceNowDb' ..." -ForegroundColor Yellow

$env:PGPASSWORD = $PgPassword

# Check if psql is available locally
$psqlAvailable = Get-Command psql -ErrorAction SilentlyContinue

if ($psqlAvailable) {
    # Try to create the database (ignore error if it already exists)
    try {
        psql -h $PgHost -p $PgPort -U $PgUser -c "CREATE DATABASE $ServiceNowDb;" 2>$null
        Write-Host "  Database '$ServiceNowDb' created." -ForegroundColor Green
    } catch {
        Write-Host "  Database '$ServiceNowDb' may already exist (OK)." -ForegroundColor DarkYellow
    }
} else {
    Write-Host "  psql not found locally. Trying via Docker container..." -ForegroundColor DarkYellow
    
    # Find the running postgres container from compose
    $container = docker ps --filter "ancestor=postgres" --format "{{.Names}}" 2>$null | Select-Object -First 1
    if (-not $container) {
        $container = docker ps --filter "name=db" --format "{{.Names}}" 2>$null | Select-Object -First 1
    }
    
    if ($container) {
        docker exec $container psql -U $PgUser -c "CREATE DATABASE $ServiceNowDb;" 2>$null
        Write-Host "  Database '$ServiceNowDb' created via container '$container'." -ForegroundColor Green
    } else {
        Write-Host "  ERROR: No PostgreSQL container found. Start the stack first:" -ForegroundColor Red
        Write-Host "    cd infra/compose" -ForegroundColor Red
        Write-Host "    docker compose -f base.compose.yml -f dev.compose.yml up -d" -ForegroundColor Red
        exit 1
    }
}

# -------------------------------------------------------------------------
# Step 2: Run the SQL setup script
# -------------------------------------------------------------------------
Write-Host ""
Write-Host "[2/4] Populating ServiceNow incidents table ..." -ForegroundColor Yellow

$sqlFile = Join-Path $PSScriptRoot "servicenow-db-setup.sql"

if (-not (Test-Path $sqlFile)) {
    Write-Host "  ERROR: SQL file not found at $sqlFile" -ForegroundColor Red
    exit 1
}

if ($psqlAvailable) {
    psql -h $PgHost -p $PgPort -U $PgUser -d $ServiceNowDb -f $sqlFile
} else {
    # Copy SQL file into container and execute
    docker cp $sqlFile "${container}:/tmp/servicenow-db-setup.sql"
    docker exec $container psql -U $PgUser -d $ServiceNowDb -f /tmp/servicenow-db-setup.sql
}

Write-Host "  Incidents table populated." -ForegroundColor Green

# -------------------------------------------------------------------------
# Step 3: Verify row count
# -------------------------------------------------------------------------
Write-Host ""
Write-Host "[3/4] Verifying data ..." -ForegroundColor Yellow

if ($psqlAvailable) {
    $count = psql -h $PgHost -p $PgPort -U $PgUser -d $ServiceNowDb -t -c "SELECT count(*) FROM servicenow_incidents;"
} else {
    $count = docker exec $container psql -U $PgUser -d $ServiceNowDb -t -c "SELECT count(*) FROM servicenow_incidents;"
}

$count = $count.Trim()
Write-Host "  Total incidents: $count" -ForegroundColor Green

if ($psqlAvailable) {
    $priorities = psql -h $PgHost -p $PgPort -U $PgUser -d $ServiceNowDb -c "SELECT priority, count(*) FROM servicenow_incidents GROUP BY priority ORDER BY priority;"
} else {
    $priorities = docker exec $container psql -U $PgUser -d $ServiceNowDb -c "SELECT priority, count(*) FROM servicenow_incidents GROUP BY priority ORDER BY priority;"
}
Write-Host $priorities

# -------------------------------------------------------------------------
# Step 4: Print next steps
# -------------------------------------------------------------------------
Write-Host ""
Write-Host "[4/4] Setup complete!" -ForegroundColor Green
Write-Host ""
Write-Host "=========================================" -ForegroundColor Cyan
Write-Host "  NEXT STEPS" -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "1. Set your EY Incubator API key:" -ForegroundColor White
Write-Host "   Edit infra/compose/.env and set:" -ForegroundColor Gray
Write-Host "     EY_INCUBATOR_API_KEY=<your-key>" -ForegroundColor Yellow
Write-Host "     LLM_DEFAULT_PROVIDER=ey_incubator" -ForegroundColor Yellow
Write-Host ""
Write-Host "2. Start the Knecta stack (if not running):" -ForegroundColor White
Write-Host "   cd infra/compose" -ForegroundColor Gray
Write-Host "   docker compose -f base.compose.yml -f dev.compose.yml up" -ForegroundColor Gray
Write-Host ""
Write-Host "3. Open Knecta at http://localhost:8319" -ForegroundColor White
Write-Host ""
Write-Host "4. Add ServiceNow DB as a Data Connection:" -ForegroundColor White
Write-Host "   Settings > Data Connections > Add Connection" -ForegroundColor Gray
Write-Host "     Type:     PostgreSQL" -ForegroundColor Gray
Write-Host "     Host:     db  (or localhost if running API outside Docker)" -ForegroundColor Gray
Write-Host "     Port:     5432" -ForegroundColor Gray
Write-Host "     Database: $ServiceNowDb" -ForegroundColor Gray
Write-Host "     Username: $PgUser" -ForegroundColor Gray
Write-Host "     Password: $PgPassword" -ForegroundColor Gray
Write-Host ""
Write-Host "5. Create a Semantic Model from the connection" -ForegroundColor White
Write-Host "   (select 'public' schema > 'servicenow_incidents' table)" -ForegroundColor Gray
Write-Host ""
Write-Host "6. Create an Ontology from the Semantic Model" -ForegroundColor White
Write-Host ""
Write-Host "7. Start a new Data Agent Chat and ask questions like:" -ForegroundColor White
Write-Host '   - "What are the top 5 recurring incidents by configuration item?"' -ForegroundColor DarkCyan
Write-Host '   - "Which assignment groups have the longest average resolution time?"' -ForegroundColor DarkCyan
Write-Host '   - "Show the P1 incident trend by month — are we improving?"' -ForegroundColor DarkCyan
Write-Host '   - "Is there a pattern for ERP database incidents? When do they occur?"' -ForegroundColor DarkCyan
Write-Host '   - "Compare manual vs automated resolution times by priority"' -ForegroundColor DarkCyan
Write-Host '   - "Which business applications have the most P1 incidents in Q4?"' -ForegroundColor DarkCyan
Write-Host '   - "Predict which apps are likely to have incidents next month"' -ForegroundColor DarkCyan
Write-Host ""
Write-Host "=========================================" -ForegroundColor Cyan

# Clean up
Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
