"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";

export function DashboardSearch() {
  const [query, setQuery] = useState("");
  const router = useRouter();

  const handleSubmit = () => {
    const trimmed = query.trim();
    if (!trimmed) return;
    router.push(`/dashboard/contacts?search=${encodeURIComponent(trimmed)}`);
    setQuery("");
  };

  return (
    <div className="relative">
      <Search
        className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant"
        strokeWidth={1.5}
      />
      <Input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            handleSubmit();
          }
        }}
        placeholder="Search contacts, properties, or leads..."
        className="w-80 rounded-full border-none bg-surface-container-low py-2.5 pl-10 pr-6 text-on-surface placeholder:text-on-surface-variant/60 focus:ring-2 focus:ring-primary-gold"
      />
    </div>
  );
}
