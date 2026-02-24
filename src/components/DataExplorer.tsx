"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Download,
  X,
  Database,
  Search,
  Loader2,
  Plus,
  SlidersHorizontal,
  Columns3,
  Group,
  TableIcon,
  AlertCircle,
  LayoutGrid,
  ChevronLeft,
  ChevronRight,
  Sparkles,
} from "lucide-react";
import FilterValueCombobox from "@/components/FilterValueCombobox";
import GenieChat from "@/components/GenieChat";

// ── Types ──────────────────────────────────────────────
type Row = Record<string, unknown>;
type Filter = { col: string; op: string; val: string };
type GroupedRow = { value: string; count: number; rows: Row[] };
type ViewMode = "flat" | "group" | "pivot";
type AggFn = "count" | "sum" | "avg" | "min" | "max";

type PivotResult = {
  rowValues: string[];
  colValues: string[];
  cells: Map<string, number>;
};

const FILTER_OPS = [
  { value: "eq", label: "=" },
  { value: "neq", label: "!=" },
  { value: "gt", label: ">" },
  { value: "gte", label: ">=" },
  { value: "lt", label: "<" },
  { value: "lte", label: "<=" },
  { value: "like", label: "LIKE" },
  { value: "ilike", label: "ILIKE" },
  { value: "is", label: "IS" },
  { value: "in", label: "IN" },
];

const AGG_FNS: { value: AggFn; label: string }[] = [
  { value: "count", label: "Count" },
  { value: "sum", label: "Sum" },
  { value: "avg", label: "Average" },
  { value: "min", label: "Min" },
  { value: "max", label: "Max" },
];

interface Props {
  defaultSchema: string;
}

export default function DataExplorer({ defaultSchema }: Props) {
  // ── Table discovery ────────────────────────────────────
  const [tables, setTables] = useState<string[]>([]);
  const [tableSearch, setTableSearch] = useState("");
  const [tablesLoading, setTablesLoading] = useState(true);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);

  // ── Data state ─────────────────────────────────────────
  const [schema] = useState(defaultSchema);
  const [selectedTable, setSelectedTable] = useState("");
  const [data, setData] = useState<Row[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queryDurationMs, setQueryDurationMs] = useState<number | null>(null);

  // ── Row count ───────────────────────────────────────────
  const [totalCount, setTotalCount] = useState<number | null>(null);

  // ── Pagination ──────────────────────────────────────────
  const PAGE_SIZE = 500;
  const [page, setPage] = useState(0);

  // ── Sort ───────────────────────────────────────────────
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  // ── Filters ────────────────────────────────────────────
  const [filters, setFilters] = useState<Filter[]>([]);
  const [newFilterCol, setNewFilterCol] = useState("");
  const [newFilterOp, setNewFilterOp] = useState("eq");
  const [newFilterVal, setNewFilterVal] = useState("");

  // ── View mode ──────────────────────────────────────────
  const [viewMode, setViewMode] = useState<ViewMode>("flat");

  const switchViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    fetchData(selectedTable, sortCol, sortDir, filters);
  };

  // ── Group by ───────────────────────────────────────────
  const [groupByCol, setGroupByCol] = useState<string | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  // ── Pivot ──────────────────────────────────────────────
  const [pivotRow, setPivotRow] = useState<string | null>(null);
  const [pivotCol, setPivotCol] = useState<string | null>(null);
  const [pivotVal, setPivotVal] = useState<string | null>(null);
  const [pivotAgg, setPivotAgg] = useState<AggFn>("count");

  // ── Column visibility ──────────────────────────────────
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(new Set());

  // ── Export loading ──────────────────────────────────────
  const [exportLoading, setExportLoading] = useState(false);

  // ── Genie panel ─────────────────────────────────────────
  const [genieOpen, setGenieOpen] = useState(false);

  // ── Discover tables on mount ───────────────────────────
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/tables");
        const json = await res.json();
        if (json.tables?.length) {
          setTables(json.tables);
        } else if (json.error) {
          setDiscoveryError(json.error);
        }
      } catch {
        setDiscoveryError("Failed to connect to API");
      } finally {
        setTablesLoading(false);
      }
    })();
  }, []);

  // ── Fetch data ─────────────────────────────────────────
  const fetchData = useCallback(
    async (
      table: string,
      sort: string | null,
      dir: "asc" | "desc",
      activeFilters: Filter[],
      pageOffset: number = page * PAGE_SIZE
    ) => {
      if (!table) return;
      setLoading(true);
      setError(null);

      const params = new URLSearchParams();
      if (sort) params.set("order", `${sort}.${dir}`);
      for (const f of activeFilters) {
        params.set(f.col, `${f.op}.${f.val}`);
      }
      params.set("limit", String(PAGE_SIZE));
      params.set("offset", String(pageOffset));

      try {
        const res = await fetch(
          `/api/lakebase/${schema}/${table}?${params.toString()}`,
          { headers: { Prefer: "count=exact" } }
        );

        if (!res.ok) {
          const body = await res.text();
          let msg: string;
          try {
            msg = JSON.parse(body).message || JSON.parse(body).error || body;
          } catch {
            msg = body;
          }
          throw new Error(`${res.status}: ${msg}`);
        }

        const range = res.headers.get("content-range");
        if (range) {
          const m = range.match(/\/(\d+|\*)/);
          if (m && m[1] !== "*") setTotalCount(parseInt(m[1], 10));
          else setTotalCount(null);
        } else {
          setTotalCount(null);
        }

        const duration = res.headers.get("x-query-duration-ms");
        setQueryDurationMs(duration ? parseInt(duration, 10) : null);

        const rows: Row[] = await res.json();
        setData(rows);
        if (rows.length > 0) setColumns(Object.keys(rows[0]));
        else if (columns.length === 0) setColumns([]);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setData([]);
      } finally {
        setLoading(false);
      }
    },
    [schema, columns.length, page]
  );

  // ── Handlers ───────────────────────────────────────────
  const selectTable = (t: string) => {
    setSelectedTable(t);
    setData([]);
    setColumns([]);
    setTotalCount(null);
    setPage(0);
    setSortCol(null);
    setFilters([]);
    setViewMode("flat");
    setGroupByCol(null);
    setPivotRow(null);
    setPivotCol(null);
    setPivotVal(null);
    setPivotAgg("count");
    setHiddenCols(new Set());
    setExpandedGroups(new Set());
    fetchData(t, null, "asc", [], 0);
  };

  const handleSort = (col: string) => {
    const newDir = sortCol === col && sortDir === "asc" ? "desc" : "asc";
    setSortCol(col);
    setSortDir(newDir);
    setPage(0);
    fetchData(selectedTable, col, newDir, filters, 0);
  };

  const addFilter = (overrideVal?: string) => {
    const val = overrideVal ?? newFilterVal;
    if (!newFilterCol || !val) return;
    const next = [
      ...filters,
      { col: newFilterCol, op: newFilterOp, val },
    ];
    setFilters(next);
    setNewFilterCol("");
    setNewFilterVal("");
    setPage(0);
    fetchData(selectedTable, sortCol, sortDir, next, 0);
  };

  const removeFilter = (i: number) => {
    const next = filters.filter((_, idx) => idx !== i);
    setFilters(next);
    setPage(0);
    fetchData(selectedTable, sortCol, sortDir, next, 0);
  };

  const goToPage = (newPage: number) => {
    if (newPage < 0) return;
    if (totalCount !== null && newPage * PAGE_SIZE >= totalCount) return;
    setPage(newPage);
    fetchData(selectedTable, sortCol, sortDir, filters, newPage * PAGE_SIZE);
  };

  const toggleCol = (col: string) => {
    setHiddenCols((prev) => {
      const next = new Set(prev);
      if (next.has(col)) next.delete(col);
      else next.add(col);
      return next;
    });
  };

  const toggleGroup = (val: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(val)) next.delete(val);
      else next.add(val);
      return next;
    });
  };

  // ── Derived: visible columns ───────────────────────────
  const visibleCols = useMemo(
    () => columns.filter((c) => !hiddenCols.has(c)),
    [columns, hiddenCols]
  );

  // ── Derived: grouped data ──────────────────────────────
  const groupedData = useMemo<GroupedRow[] | null>(() => {
    if (viewMode !== "group" || !groupByCol || data.length === 0) return null;
    const map = new Map<string, Row[]>();
    for (const row of data) {
      const key = row[groupByCol] === null ? "NULL" : String(row[groupByCol]);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(row);
    }
    return Array.from(map.entries())
      .map(([value, rows]) => ({ value, count: rows.length, rows }))
      .sort((a, b) => b.count - a.count);
  }, [viewMode, groupByCol, data]);

  // ── Derived: pivot data ────────────────────────────────
  const pivotData = useMemo<PivotResult | null>(() => {
    if (viewMode !== "pivot" || !pivotRow || !pivotCol || data.length === 0)
      return null;

    const rowSet = new Set<string>();
    const colSet = new Set<string>();
    const buckets = new Map<string, number[]>();

    for (const row of data) {
      const rv = row[pivotRow] === null ? "NULL" : String(row[pivotRow]);
      const cv = row[pivotCol] === null ? "NULL" : String(row[pivotCol]);
      rowSet.add(rv);
      colSet.add(cv);

      const key = `${rv}|||${cv}`;
      if (!buckets.has(key)) buckets.set(key, []);

      if (pivotVal && pivotAgg !== "count") {
        const num = Number(row[pivotVal]);
        if (!isNaN(num)) buckets.get(key)!.push(num);
      } else {
        buckets.get(key)!.push(1);
      }
    }

    const cells = new Map<string, number>();
    for (const [key, vals] of buckets) {
      let result: number;
      switch (pivotAgg) {
        case "sum":
          result = vals.reduce((a, b) => a + b, 0);
          break;
        case "avg":
          result = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
          break;
        case "min":
          result = vals.length > 0 ? Math.min(...vals) : 0;
          break;
        case "max":
          result = vals.length > 0 ? Math.max(...vals) : 0;
          break;
        case "count":
        default:
          result = vals.length;
          break;
      }
      cells.set(key, result);
    }

    return {
      rowValues: Array.from(rowSet).sort(),
      colValues: Array.from(colSet).sort(),
      cells,
    };
  }, [viewMode, pivotRow, pivotCol, pivotVal, pivotAgg, data]);

  // ── CSV export ───────────────────────────────────────────
  const exportCSV = async () => {
    if (data.length === 0 && (viewMode === "flat" || !pivotData) && !groupedData)
      return;

    if (viewMode === "pivot" && pivotData) {
      const header = [pivotRow || "", ...pivotData.colValues].join(",");
      const rows = pivotData.rowValues.map((rv) =>
        [
          escapeCsvField(rv),
          ...pivotData.colValues.map((cv) => {
            const val = pivotData.cells.get(`${rv}|||${cv}`);
            return val !== undefined ? formatNum(val) : "";
          }),
        ].join(",")
      );
      downloadCsv([header, ...rows].join("\n"), `${selectedTable}_pivot.csv`);
    } else if (viewMode === "group" && groupedData) {
      const header = visibleCols.join(",");
      const csvRows: string[] = [];
      for (const group of groupedData) {
        for (const row of group.rows) {
          csvRows.push(visibleCols.map((c) => escapeCsvField(row[c])).join(","));
        }
      }
      downloadCsv([header, ...csvRows].join("\n"), `${selectedTable}_grouped.csv`);
    } else {
      // Flat view: fetch full data via direct PG export
      setExportLoading(true);
      const exportStart = performance.now();
      try {
        const params = new URLSearchParams();
        params.set("schema", schema);
        params.set("table", selectedTable);
        if (sortCol) params.set("order", `${sortCol}.${sortDir}`);
        params.set("filters", JSON.stringify(filters));
        if (visibleCols.length) params.set("columns", JSON.stringify(visibleCols));

        const res = await fetch(`/api/export/csv?${params.toString()}`);
        const text = await res.text();
        if (!res.ok) {
          throw new Error(text || `Export failed (${res.status})`);
        }
        if (text.startsWith("Error:")) {
          throw new Error(text.trim());
        }
        const exportMs = Math.round(performance.now() - exportStart);
        const sizeMB = (new Blob([text]).size / 1024 / 1024).toFixed(2);
        console.log(`[CSV export] ${selectedTable}: ${exportMs}ms, ${sizeMB}MB`);
        alert(`Export complete: ${exportMs}ms, ${sizeMB}MB`);
        downloadBlob(new Blob([text], { type: "text/csv" }), `${selectedTable}.csv`);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setExportLoading(false);
      }
    }
  };

  // ── TanStack columns ──────────────────────────────────
  const tableColumns = useMemo<ColumnDef<Row>[]>(
    () =>
      visibleCols.map((col) => ({
        accessorKey: col,
        header: () => (
          <Button
            variant="ghost"
            size="sm"
            className="-ml-3 h-8 font-semibold"
            onClick={() => handleSort(col)}
          >
            {col}
            {sortCol === col ? (
              sortDir === "asc" ? (
                <ArrowUp className="ml-1 h-3.5 w-3.5" />
              ) : (
                <ArrowDown className="ml-1 h-3.5 w-3.5" />
              )
            ) : (
              <ArrowUpDown className="ml-1 h-3.5 w-3.5 opacity-40" />
            )}
          </Button>
        ),
        cell: ({ getValue }: { getValue: () => unknown }) => {
          const val = getValue();
          if (val === null || val === undefined)
            return (
              <span className="text-muted-foreground italic text-xs">NULL</span>
            );
          if (typeof val === "object")
            return (
              <code className="text-xs text-muted-foreground">
                {JSON.stringify(val)}
              </code>
            );
          return <span className="truncate max-w-[300px] block">{String(val)}</span>;
        },
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleCols, sortCol, sortDir]
  );

  const table = useReactTable({
    data,
    columns: tableColumns,
    getCoreRowModel: getCoreRowModel(),
  });

  // ── Computed ───────────────────────────────────────────
  const filteredTables = tables.filter((t) =>
    t.toLowerCase().includes(tableSearch.toLowerCase())
  );

  // ── Render ─────────────────────────────────────────────
  return (
    <div className="flex flex-1 min-h-0">
      {/* ── Sidebar: Table List ─────────────────────────── */}
      <aside className="w-64 shrink-0 border-r bg-muted/30 flex flex-col">
        <div className="p-3 border-b">
          <div className="flex items-center gap-2 mb-2">
            <Database className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-semibold">Tables</span>
            {tablesLoading && (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
            )}
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search tables..."
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              className="pl-8 h-8 text-xs"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-1.5">
          {tablesLoading ? (
            <div className="flex items-center justify-center p-6">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            </div>
          ) : filteredTables.length > 0 ? (
            filteredTables.map((t) => (
              <button
                key={t}
                onClick={() => selectTable(t)}
                className={`w-full text-left px-2.5 py-1.5 rounded-md text-sm transition-colors ${
                  selectedTable === t
                    ? "bg-primary text-primary-foreground"
                    : "hover:bg-accent text-foreground"
                }`}
              >
                <div className="flex items-center gap-2">
                  <TableIcon className="h-3.5 w-3.5 shrink-0 opacity-60" />
                  <span className="truncate">{t}</span>
                </div>
              </button>
            ))
          ) : discoveryError ? (
            <div className="p-3 space-y-2">
              <div className="flex items-start gap-2 text-xs text-destructive">
                <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                <span>Could not discover tables.</span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Ensure the <code className="bg-muted px-1 rounded">table_list</code> view exists
                in Lakebase, the app SP has SELECT access, and the schema cache is refreshed.
              </p>
              <details className="text-[10px] text-muted-foreground">
                <summary className="cursor-pointer hover:text-foreground">Error details</summary>
                <pre className="mt-1 whitespace-pre-wrap break-all bg-muted p-2 rounded text-[10px]">
                  {discoveryError}
                </pre>
              </details>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground p-3 text-center">
              No tables found.
            </p>
          )}
        </div>
      </aside>

      {/* ── Main Content ────────────────────────────────── */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {!selectedTable ? (
          <div className="flex-1 flex items-center justify-center p-8">
            <div className="text-center space-y-3">
              <Database className="h-10 w-10 mx-auto text-muted-foreground/50" />
              <h2 className="text-lg font-semibold">Select a table</h2>
              <p className="text-sm text-muted-foreground max-w-sm">
                Pick a table from the sidebar to explore your data.
                Filter, sort, group by columns, and export as CSV.
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* ── Toolbar ───────────────────────────────── */}
            <div className="border-b px-4 py-2.5 space-y-2.5">
              {/* Row 1: Table info + view mode + actions */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="font-mono text-xs">
                    {schema}.{selectedTable}
                  </Badge>
                  {totalCount !== null && (
                    <span className="text-xs text-muted-foreground">
                      {totalCount.toLocaleString()} rows
                    </span>
                  )}
                  {queryDurationMs !== null && (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {queryDurationMs}ms
                    </span>
                  )}
                  {loading && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {/* View Mode Toggle */}
                  <div className="flex border rounded-md">
                    {(["flat", "group", "pivot"] as ViewMode[]).map((mode) => (
                      <Button
                        key={mode}
                        variant={viewMode === mode ? "secondary" : "ghost"}
                        size="sm"
                        className="h-7 text-xs px-2.5 rounded-none first:rounded-l-md last:rounded-r-md"
                        onClick={() => switchViewMode(mode)}
                      >
                        {mode === "flat" ? "Table" : mode === "group" ? "Group" : "Pivot"}
                      </Button>
                    ))}
                  </div>

                  {/* Column Visibility */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm" className="h-7 text-xs">
                        <Columns3 className="h-3.5 w-3.5 mr-1" />
                        Columns
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48 max-h-72 overflow-y-auto">
                      <DropdownMenuLabel>Toggle columns</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      {columns.map((col) => (
                        <DropdownMenuCheckboxItem
                          key={col}
                          checked={!hiddenCols.has(col)}
                          onCheckedChange={() => toggleCol(col)}
                        >
                          {col}
                        </DropdownMenuCheckboxItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>

                  {/* Export */}
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={exportCSV}
                    disabled={
                      exportLoading ||
                      (viewMode === "flat"
                        ? !selectedTable
                        : data.length === 0)
                    }
                  >
                    {exportLoading ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5 mr-1" />
                    )}
                    CSV
                  </Button>

                  {/* Genie toggle */}
                  <Button
                    variant={genieOpen ? "secondary" : "outline"}
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => setGenieOpen(!genieOpen)}
                  >
                    <Sparkles className="h-3.5 w-3.5 mr-1" />
                    Genie
                  </Button>
                </div>
              </div>

              {/* Row 2: Filters */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                {filters.map((f, i) => (
                  <Badge
                    key={i}
                    variant="secondary"
                    className="font-mono text-xs gap-1 pr-1"
                  >
                    {f.col} {f.op} {f.val}
                    <button
                      onClick={() => removeFilter(i)}
                      className="ml-0.5 hover:text-destructive"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
                <div className="flex items-center gap-1">
                  <Select value={newFilterCol || "__pick__"} onValueChange={(v) => setNewFilterCol(v === "__pick__" ? "" : v)}>
                    <SelectTrigger className="h-7 w-[120px] text-xs">
                      <SelectValue placeholder="Column" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__pick__" disabled>Column</SelectItem>
                      {columns.map((c) => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={newFilterOp} onValueChange={setNewFilterOp}>
                    <SelectTrigger className="h-7 w-[70px] text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FILTER_OPS.map((op) => (
                        <SelectItem key={op.value} value={op.value}>
                          {op.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FilterValueCombobox
                    table={selectedTable}
                    column={newFilterCol}
                    value={newFilterVal}
                    onChange={setNewFilterVal}
                    onSubmit={addFilter}
                    disabled={!newFilterCol}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    className="h-7 text-xs px-2"
                    onClick={() => addFilter()}
                    disabled={!newFilterCol || !newFilterVal}
                  >
                    <Plus className="h-3 w-3" />
                  </Button>
                </div>
              </div>

              {/* Row 3: View-specific controls */}
              {viewMode === "group" && (
                <div className="flex items-center gap-2">
                  <Group className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground">Group by:</span>
                  <Select
                    value={groupByCol ?? "__none__"}
                    onValueChange={(v) => setGroupByCol(v === "__none__" ? null : v)}
                  >
                    <SelectTrigger className="h-7 w-[160px] text-xs">
                      <SelectValue placeholder="Select column..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Select column...</SelectItem>
                      {columns.map((c) => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {viewMode === "pivot" && (
                <div className="flex items-center gap-2 flex-wrap">
                  <LayoutGrid className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground">Row:</span>
                  <Select value={pivotRow ?? "__none__"} onValueChange={(v) => setPivotRow(v === "__none__" ? null : v)}>
                    <SelectTrigger className="h-7 w-[130px] text-xs">
                      <SelectValue placeholder="Row..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Select...</SelectItem>
                      {columns.map((c) => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <span className="text-xs text-muted-foreground">Col:</span>
                  <Select value={pivotCol ?? "__none__"} onValueChange={(v) => setPivotCol(v === "__none__" ? null : v)}>
                    <SelectTrigger className="h-7 w-[130px] text-xs">
                      <SelectValue placeholder="Col..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Select...</SelectItem>
                      {columns.map((c) => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <span className="text-xs text-muted-foreground">Value:</span>
                  <Select value={pivotVal ?? "__count__"} onValueChange={(v) => setPivotVal(v === "__count__" ? null : v)}>
                    <SelectTrigger className="h-7 w-[130px] text-xs">
                      <SelectValue placeholder="Count" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__count__">Count (rows)</SelectItem>
                      {columns.map((c) => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={pivotAgg} onValueChange={(v) => setPivotAgg(v as AggFn)}>
                    <SelectTrigger className="h-7 w-[100px] text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {AGG_FNS.map((a) => (
                        <SelectItem key={a.value} value={a.value}>{a.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            {/* ── Error ─────────────────────────────────── */}
            {error && (
              <div className="mx-4 mt-3 flex items-start gap-2 rounded-md border border-destructive/50 bg-destructive/5 p-3 text-sm text-destructive">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <p>{error}</p>
              </div>
            )}

            {/* ── Data views ─────────────────────────────── */}
            <div className="flex-1 overflow-auto">
              {viewMode === "pivot" && pivotData ? (
                /* ── Pivot Table ────────────────────────── */
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs font-semibold sticky left-0 bg-background z-10">
                          {pivotRow}
                        </TableHead>
                        {pivotData.colValues.map((cv) => (
                          <TableHead key={cv} className="text-xs font-semibold text-right">
                            {cv}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pivotData.rowValues.map((rv) => (
                        <TableRow key={rv}>
                          <TableCell className="text-xs font-medium sticky left-0 bg-background z-10">
                            {rv}
                          </TableCell>
                          {pivotData.colValues.map((cv) => {
                            const val = pivotData.cells.get(`${rv}|||${cv}`);
                            return (
                              <TableCell key={cv} className="text-xs text-right tabular-nums">
                                {val !== undefined ? formatNum(val) : "-"}
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : viewMode === "pivot" && !pivotData ? (
                <div className="flex-1 flex items-center justify-center p-8 text-muted-foreground text-sm">
                  Select Row and Column dimensions above to build a pivot table.
                </div>
              ) : viewMode === "group" && groupedData ? (
                /* ── Grouped View ──────────────────────── */
                <div className="p-4 space-y-2">
                  <div className="text-xs text-muted-foreground mb-2">
                    Grouped by <strong>{groupByCol}</strong> &middot;{" "}
                    {groupedData.length} groups from {data.length} rows
                  </div>
                  {groupedData.map((group) => (
                    <Card key={group.value} className="overflow-hidden">
                      <button
                        className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-accent/50 transition-colors text-left"
                        onClick={() => toggleGroup(group.value)}
                      >
                        <Badge variant="outline" className="font-mono">
                          {group.value}
                        </Badge>
                        <Badge variant="secondary">{group.count} rows</Badge>
                      </button>
                      {expandedGroups.has(group.value) && (
                        <div className="border-t overflow-x-auto">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                {visibleCols.map((col) => (
                                  <TableHead key={col} className="text-xs font-semibold">
                                    {col}
                                  </TableHead>
                                ))}
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {group.rows.map((row, ri) => (
                                <TableRow key={ri}>
                                  {visibleCols.map((col) => (
                                    <TableCell key={col} className="text-xs py-1.5">
                                      {renderCellValue(row[col])}
                                    </TableCell>
                                  ))}
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      )}
                    </Card>
                  ))}
                </div>
              ) : viewMode === "group" && !groupByCol ? (
                <div className="flex-1 flex items-center justify-center p-8 text-muted-foreground text-sm">
                  Select a column to group by above.
                </div>
              ) : data.length > 0 ? (
                /* ── Flat Table ─────────────────────────── */
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      {table.getHeaderGroups().map((hg) => (
                        <TableRow key={hg.id}>
                          {hg.headers.map((header) => (
                            <TableHead key={header.id} className="text-xs">
                              {header.isPlaceholder
                                ? null
                                : flexRender(
                                    header.column.columnDef.header,
                                    header.getContext()
                                  )}
                            </TableHead>
                          ))}
                        </TableRow>
                      ))}
                    </TableHeader>
                    <TableBody>
                      {table.getRowModel().rows.map((row) => (
                        <TableRow key={row.id}>
                          {row.getVisibleCells().map((cell) => (
                            <TableCell key={cell.id} className="text-xs py-1.5">
                              {flexRender(
                                cell.column.columnDef.cell,
                                cell.getContext()
                              )}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : !loading ? (
                <div className="flex-1 flex items-center justify-center p-8 text-muted-foreground text-sm">
                  {error ? null : "No data returned."}
                </div>
              ) : null}
            </div>

            {/* ── Status bar + pagination ─────────────────── */}
            {data.length > 0 && (
              <div className="border-t px-4 py-2 flex items-center justify-between gap-4">
                <span className="text-xs text-muted-foreground tabular-nums">
                  {totalCount !== null
                    ? `Page ${page + 1} of ${Math.ceil(totalCount / PAGE_SIZE) || 1} (${totalCount.toLocaleString()} rows)`
                    : `${data.length.toLocaleString()} rows loaded`}
                  {queryDurationMs !== null && (
                    <span className="ml-2 opacity-60">({queryDurationMs}ms)</span>
                  )}
                </span>
                {totalCount !== null && totalCount > PAGE_SIZE && viewMode === "flat" && (
                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs px-2"
                      onClick={() => goToPage(page - 1)}
                      disabled={page === 0}
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Prev
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs px-2"
                      onClick={() => goToPage(page + 1)}
                      disabled={(page + 1) * PAGE_SIZE >= totalCount}
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>

      {/* ── Genie Chat Panel ─────────────────────────────── */}
      {selectedTable && genieOpen && (
        <GenieChat tableName={selectedTable} schema={schema} />
      )}
    </div>
  );
}

// ── Helpers ────────────────────────────────────────────────
function downloadCsv(content: string, filename: string) {
  const blob = new Blob([content], { type: "text/csv" });
  downloadBlob(blob, filename);
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeCsvField(val: unknown): string {
  if (val === null || val === undefined) return "";
  const str = String(val);
  return str.includes(",") || str.includes('"') || str.includes("\n")
    ? `"${str.replace(/"/g, '""')}"`
    : str;
}

function formatNum(n: number): string {
  return Number.isInteger(n) ? n.toLocaleString() : n.toFixed(2);
}

function renderCellValue(val: unknown) {
  if (val === null || val === undefined)
    return <span className="text-muted-foreground italic">NULL</span>;
  if (typeof val === "object")
    return (
      <code className="text-muted-foreground">{JSON.stringify(val)}</code>
    );
  return String(val);
}
