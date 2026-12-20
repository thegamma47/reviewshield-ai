"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { value: "light", icon: Sun, label: "Light" },
  { value: "dark", icon: Moon, label: "Dark" },
  { value: "system", icon: Monitor, label: "System" },
];

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  return (
    <div role="radiogroup" aria-label="Theme" className="inline-flex rounded-md border p-0.5">
      {OPTIONS.map(({ value, icon: Icon, label }) => (
        <button key={value} role="radio" aria-checked={mounted && theme === value} aria-label={label}
          onClick={() => setTheme(value)}
          className={cn("rounded p-1.5 text-muted-foreground transition-colors hover:text-foreground",
            mounted && theme === value && "bg-muted text-foreground")}>
          <Icon className="size-3.5" />
        </button>
      ))}
    </div>
  );
}
