# ASDA Data Export

> **Proof of Concept** -- This application is provided as a proof of concept only and is **not intended for production use**. Customers are solely responsible for productionizing, securing, and authenticating any deployment derived from this project. See [Disclaimer](#disclaimer) for details.

A Next.js app for browsing, filtering, and exporting data from Databricks Lakebase, with AI-powered natural language queries via Genie.

## Features

- **Data Explorer** -- Browse tables, sort, filter, group by, and pivot
- **Paginated Display** -- Server-side pagination via the Lakebase Data API
- **CSV Export** -- Fast export via direct Postgres `COPY TO STDOUT`
- **Genie AI/BI** -- Ask natural language questions about your tables
- **Dark Mode** -- Toggle with ASDA brand green accent

## Quick Start

### 1. Edit `config.yml`

This is the **only file you need to change**:

```yaml
# Lakebase Data API endpoint
lakebase_api_url: "https://<endpoint>.database.<region>.cloud.databricks.com/api/2.0/workspace/<id>/rest/<database>"

# Schema containing your tables
lakebase_schema: "default"

# Postgres host (same hostname as the API URL)
pg_host: "<endpoint>.database.<region>.cloud.databricks.com"

# Postgres database name
pg_database: "<database>"

# SSL mode
pg_sslmode: "require"

# Genie space ID (from /genie/rooms/<space_id> URL, leave empty to disable)
genie_space_id: "<space_id>"

# App and bundle names
app_name: "asda-data-export"
bundle_name: "asda_data_export"
```

### 2. Deploy

```bash
databricks bundle deploy
databricks apps restart asda-data-export
```

That's it. The app reads `config.yml` at runtime.

### 3. Local development

```bash
# Export your Databricks service principal credentials
export DATABRICKS_HOST="https://your-workspace.cloud.databricks.com"
export DATABRICKS_CLIENT_ID="<service-principal-client-id>"
export DATABRICKS_CLIENT_SECRET="<service-principal-client-secret>"

npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Architecture

```
┌─────────────┐     ┌──────────────────────┐     ┌──────────────┐
│   Browser    │────>│  Next.js App (API)   │────>│  Lakebase    │
│              │     │                      │     │  Data API    │
│  DataExplorer│     │  /api/lakebase/*     │     │  (PostgREST) │
│  GenieChat   │     │  /api/tables         │     └──────────────┘
│              │     │  /api/distinct        │
│              │     │  /api/export/csv  ───────> Postgres (COPY)
│              │     │  /api/genie      ───────> Genie API
└─────────────┘     └──────────────────────┘
```

| Path | Purpose | Backend |
|------|---------|---------|
| `/api/lakebase/*` | Data browsing (paginated) | Lakebase Data API |
| `/api/tables` | Table discovery | Lakebase Data API (`table_list` view) |
| `/api/distinct` | Filter value autocomplete | Lakebase RPC |
| `/api/export/csv` | Full CSV export | Direct Postgres (`COPY TO STDOUT`) |
| `/api/genie` | Natural language queries | Databricks Genie API |

## Prerequisites

### Lakebase Setup

1. A Lakebase Autoscaling project with the Data API enabled
2. A `table_list` view in your schema (for table discovery):
   ```sql
   CREATE VIEW table_list AS
   SELECT table_name FROM information_schema.tables
   WHERE table_schema = 'default' AND table_type = 'BASE TABLE';
   ```
3. A service principal with:
   - `SELECT` on all tables in your schema
   - `EXECUTE` on RPC functions (e.g. `distinct_values`)
   - Postgres role created via `databricks_auth` extension

### Genie Setup (optional)

1. Create a Genie space in your workspace with UC/Delta tables
2. Grant the service principal access to the Genie space and underlying tables
3. Set `genie_space_id` in `config.yml`

## Granting Service Principal Access

After creating new tables, grant access to the app's service principal:

```sql
-- Grant on all existing tables
GRANT SELECT ON ALL TABLES IN SCHEMA "default"
TO "<service-principal-client-id>";

-- Auto-grant on future tables
ALTER DEFAULT PRIVILEGES IN SCHEMA "default"
GRANT SELECT ON TABLES TO "<service-principal-client-id>";
```

Then refresh the Lakebase schema cache.

## Config Reference

All configuration lives in **`config.yml`**. The app reads it directly at runtime.

| Key | Description | Required |
|-----|-------------|----------|
| `lakebase_api_url` | Lakebase Data API endpoint URL | Yes |
| `lakebase_schema` | Schema containing your tables | Yes |
| `pg_host` | Postgres hostname for direct CSV export | Yes |
| `pg_database` | Postgres database name | Yes |
| `pg_sslmode` | SSL mode (`require` or `disable`) | Yes |
| `genie_space_id` | Genie room ID for AI queries | No |
| `app_name` | Databricks App name | Yes |
| `bundle_name` | DAB bundle name | Yes |

## Auto-injected Environment Variables

These are provided by the Databricks Apps runtime (no config needed):

| Variable | Description |
|----------|-------------|
| `DATABRICKS_HOST` | Workspace URL |
| `DATABRICKS_CLIENT_ID` | Service principal client ID |
| `DATABRICKS_CLIENT_SECRET` | Service principal secret |
| `DATABRICKS_APP_PORT` | Port to listen on |

## Disclaimer

This project is a **proof of concept (PoC)** provided for demonstration and evaluation purposes only. It is **not production-ready**. 

The content provided here is for reference and educational purposes only.
It is not officially supported by Databricks under any Service Level Agreements (SLAs).
All materials are provided AS IS, without any guarantees or warranties, and are not intended for production use without proper review and testing.