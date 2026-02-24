"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Check, ChevronsUpDown, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  table: string;
  column: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit: (value?: string) => void;
  disabled?: boolean;
}

export default function FilterValueCombobox({
  table,
  column,
  value,
  onChange,
  onSubmit,
  disabled,
}: Props) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchValues = useCallback(
    async (search: string) => {
      if (!table || !column) {
        setOptions([]);
        return;
      }
      setLoading(true);
      try {
        const params = new URLSearchParams({ table, column });
        if (search) params.set("search", search);
        const res = await fetch(`/api/distinct?${params.toString()}`);
        const json = await res.json();
        setOptions(json.values || []);
      } catch {
        setOptions([]);
      } finally {
        setLoading(false);
      }
    },
    [table, column]
  );

  // Fetch initial values when column changes or popover opens
  useEffect(() => {
    if (open && column) {
      fetchValues("");
    }
  }, [open, column, fetchValues]);

  // Debounced search
  const handleSearchChange = (search: string) => {
    setSearchInput(search);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      fetchValues(search);
    }, 300);
  };

  if (!column) {
    return (
      <Input
        placeholder="Value"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && onSubmit()}
        className="h-7 w-[160px] text-xs"
        disabled={disabled}
      />
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="h-7 w-[160px] justify-between text-xs font-normal"
          disabled={disabled}
        >
          <span className="truncate">
            {value || "Select value..."}
          </span>
          <ChevronsUpDown className="ml-1 h-3 w-3 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[220px] p-0" align="start">
        <Command shouldFilter={false}>
          <div className="flex items-center border-b px-2">
            <Input
              placeholder="Search values..."
              value={searchInput}
              onChange={(e) => handleSearchChange(e.target.value)}
              className="h-8 border-0 text-xs focus-visible:ring-0 shadow-none"
            />
            {loading && (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground shrink-0" />
            )}
          </div>
          <CommandList>
            <CommandEmpty className="py-2 text-center text-xs text-muted-foreground">
              {loading ? "Loading..." : "No values found."}
            </CommandEmpty>
            <CommandGroup className="max-h-[200px] overflow-y-auto">
              {options.map((opt) => (
                <CommandItem
                  key={opt}
                  value={opt}
                  onSelect={() => {
                    onChange(opt);
                    setOpen(false);
                    setSearchInput("");
                    onSubmit(opt);
                  }}
                  className="text-xs"
                >
                  <Check
                    className={cn(
                      "mr-1.5 h-3 w-3",
                      value === opt ? "opacity-100" : "opacity-0"
                    )}
                  />
                  <span className="truncate">{opt}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
          {/* Allow custom value entry */}
          <div className="border-t p-1.5">
            <Input
              placeholder="Or type custom value..."
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  setOpen(false);
                  onSubmit();
                }
              }}
              className="h-7 text-xs"
            />
          </div>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
