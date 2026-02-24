"use client";

import { Database } from "lucide-react";
import ThemeToggle from "@/components/ThemeToggle";

export default function AppHeader() {
  return (
    <header className="h-[57px] shrink-0 border-b bg-background flex items-center px-4 gap-3">
      <Database className="h-5 w-5 text-primary" />
      <h1 className="text-sm font-semibold tracking-tight">
        <span className="dark:text-[#78BE20]">ASDA</span> Data Export
      </h1>
      <span className="text-[10px] font-medium tracking-wider uppercase text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
        Lakebase
      </span>
      <div className="ml-auto">
        <ThemeToggle />
      </div>
    </header>
  );
}
