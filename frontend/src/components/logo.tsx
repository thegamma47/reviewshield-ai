import { ShieldCheck } from "lucide-react";

export function Logo() {
  return (
    <span className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="grid size-7 place-items-center rounded-md bg-foreground text-background">
        <ShieldCheck className="size-4" />
      </span>
      ReviewShield
    </span>
  );
}
