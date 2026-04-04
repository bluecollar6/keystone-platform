"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useMutation } from "convex/react";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

export default function AccountPage() {
  const savedSearches = useQuery(api.searches.listByClient);
  const removeSavedSearch = useMutation(api.searches.remove);
  const updateSavedSearch = useMutation(api.searches.update);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editFrequency, setEditFrequency] = useState("daily");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const startEdit = (search: any) => {
    setEditingId(search._id);
    setEditName(search.name);
    setEditFrequency(search.alertFrequency);
  };

  const saveEdit = async () => {
    if (!editingId) return;
    await updateSavedSearch({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      id: editingId as any,
      name: editName,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      alertFrequency: editFrequency as any,
    });
    setEditingId(null);
  };

  const handleDelete = async (id: string) => {
    if (confirm("Are you sure you want to delete this saved search?")) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await removeSavedSearch({ id: id as any });
    }
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const formatCriteria = (criteria: any) => {
    const parts: string[] = [];
    if (criteria.minPrice || criteria.maxPrice) {
      const min = criteria.minPrice ? `$${criteria.minPrice.toLocaleString()}` : "Any";
      const max = criteria.maxPrice ? `$${criteria.maxPrice.toLocaleString()}` : "Any";
      parts.push(`Price: ${min} - ${max}`);
    }
    if (criteria.minBeds) parts.push(`${criteria.minBeds}+ beds`);
    if (criteria.minBaths) parts.push(`${criteria.minBaths}+ baths`);
    if (criteria.propertyTypes?.length) parts.push(criteria.propertyTypes.join(", "));
    if (criteria.keywords) parts.push(`"${criteria.keywords}"`);
    return parts.length > 0 ? parts.join(" | ") : "All listings";
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <h1 className="text-2xl font-bold">My Account</h1>

      {/* Navigation */}
      <div className="mt-4 flex gap-4 border-b pb-2 text-sm">
        <span className="border-b-2 border-black pb-2 font-medium">Saved Searches</span>
        <Link href="/portal/account/favorites" className="pb-2 text-muted-foreground hover:underline">
          Favorites
        </Link>
        <Link href="/portal/account/showings" className="pb-2 text-muted-foreground hover:underline">
          Showing Requests
        </Link>
      </div>

      {/* Saved searches */}
      <div className="mt-6">
        <h2 className="text-lg font-semibold">Saved Searches</h2>

        {savedSearches === undefined && (
          <p className="mt-4 text-muted-foreground">Loading...</p>
        )}

        {savedSearches?.length === 0 && (
          <Card className="mt-4 p-8 text-center">
            <p className="text-muted-foreground">No saved searches yet.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Save a search from the property search page to receive alerts.
            </p>
            <Link href="/portal/search">
              <Button className="mt-4" size="sm">
                Search Properties
              </Button>
            </Link>
          </Card>
        )}

        <div className="mt-4 space-y-3">
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          {savedSearches?.map((search: any) => (
            <Card key={search._id} className="p-4">
              {editingId === search._id ? (
                <div className="space-y-3">
                  <Input
          type="text"
          value={editName}
          onChange={(e) => setEditName(e.target.value)}
          
                  />
                  <Select value={editFrequency} onValueChange={(v) => v !== null && setEditFrequency(v)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="instant">Instant</SelectItem>
                      <SelectItem value="daily">Daily</SelectItem>
                      <SelectItem value="weekly">Weekly</SelectItem>
                    </SelectContent>
                  </Select>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={saveEdit}>
                      Save
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-medium">{search.name}</h3>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {formatCriteria(search.criteria)}
                      </p>
                      <div className="mt-2 flex gap-3 text-xs text-muted-foreground">
                        <span className="capitalize">Alerts: {search.alertFrequency}</span>
                        {search.lastAlertAt && (
                          <span>
                            Last alert: {new Date(search.lastAlertAt).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => startEdit(search)}>
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => handleDelete(search._id)}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
