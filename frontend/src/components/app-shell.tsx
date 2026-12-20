"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  BarChart3, Boxes, Cpu, GitCompare, LayoutDashboard, Menu, ScanText, Settings, X,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { useStoreResults } from "@/lib/settings";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/analyze", label: "Single review", icon: ScanText },
  { href: "/bulk", label: "Bulk analysis", icon: Boxes },
  { href: "/compare", label: "Compare", icon: GitCompare },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/model", label: "Model", icon: Cpu },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const store = useStoreResults();

  const nav = (
    <nav className="flex flex-col gap-0.5" aria-label="Main">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = path === href;
        return (
          <Link key={href} href={href} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined}
            className={cn("flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors",
              active ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>
            <Icon className="size-4" />
            {label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r bg-sidebar px-3 py-4 md:flex">
        <Link href="/" className="mb-6 px-2"><Logo /></Link>
        {nav}
        <div className="mt-auto space-y-3 px-1">
          <p className="text-xs text-muted-foreground">
            History: <span className="font-medium text-foreground">{store ? "saving" : "off"}</span>
          </p>
          <ThemeToggle />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b bg-background/90 px-4 py-3 backdrop-blur md:hidden">
          <Link href="/"><Logo /></Link>
          <button onClick={() => setOpen(!open)} aria-label={open ? "Close menu" : "Open menu"}
            className="rounded-md p-1.5 hover:bg-muted">{open ? <X className="size-5" /> : <Menu className="size-5" />}</button>
        </header>
        {open && <div className="border-b bg-background p-3 md:hidden">{nav}<div className="mt-3"><ThemeToggle /></div></div>}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 md:px-8">{children}</main>
      </div>
    </div>
  );
}
