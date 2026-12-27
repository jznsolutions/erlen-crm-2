"use client";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function ChannelLink({ url, name }: { url: string; name: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(`Link für ${name} kopiert.`);
    } catch {
      toast.error(`Kopieren nicht möglich. Der Link lautet: ${url}`);
    }
  };
  return <Button size="sm" variant="ghost" onClick={copy} aria-label={`Bewerbungslink für ${name} kopieren`}><Copy />Link</Button>;
}
