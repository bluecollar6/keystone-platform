"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { toast } from "sonner"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

interface Testimonial {
  name: string;
  text: string;
}

function BrandingTab() {
  const settings = useAuthedQuery(api.websiteSettings.get);
  const updateBranding = useMutation(api.websiteSettings.updateBranding);
  const [saving, setSaving] = useState(false);
  const [logoUrl, setLogoUrl] = useState("");
  const [primaryColor, setPrimaryColor] = useState("");
  const [secondaryColor, setSecondaryColor] = useState("");
  const [agentPhoto, setAgentPhoto] = useState("");
  const [agentBio, setAgentBio] = useState("");
  const [agentLicense, setAgentLicense] = useState("");
  const [agentBrokerage, setAgentBrokerage] = useState("");
  const [initialized, setInitialized] = useState(false);

  if (!settings) return <p className="text-on-surface-variant">Loading...</p>;

  if (!initialized) {
    setLogoUrl(settings.logoUrl ?? "");
    setPrimaryColor(settings.primaryColor ?? "#173e38");
    setSecondaryColor(settings.secondaryColor ?? "#edf2ec");
    setAgentPhoto(settings.agentPhoto ?? "");
    setAgentBio(settings.agentBio ?? "");
    setAgentLicense(settings.agentLicense ?? "");
    setAgentBrokerage(settings.agentBrokerage ?? "");
    setInitialized(true);
  }

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateBranding({
        logoUrl: logoUrl || undefined,
        primaryColor: primaryColor || undefined,
        secondaryColor: secondaryColor || undefined,
        agentPhoto: agentPhoto || undefined,
        agentBio: agentBio || undefined,
        agentLicense: agentLicense || undefined,
        agentBrokerage: agentBrokerage || undefined,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label className="mb-1">Logo URL</Label>
          <Input
            type="url"
            value={logoUrl}
            onChange={(e) => setLogoUrl(e.target.value)}
            placeholder="https://..."
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          />
          <p className="mt-1 text-xs text-on-surface-variant">
            Upload your logo elsewhere and paste the URL here.
          </p>
        </div>
        <div>
          <Label className="mb-1">Agent Photo URL</Label>
          <Input
            type="url"
            value={agentPhoto}
            onChange={(e) => setAgentPhoto(e.target.value)}
            placeholder="https://..."
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label className="mb-1">Primary Color</Label>
          <div className="flex gap-2 items-center">
            <input
              type="color"
              value={primaryColor}
              onChange={(e) => setPrimaryColor(e.target.value)}
              className="h-9 w-12 cursor-pointer rounded border p-0.5"
            />
            <Input
              type="text"
              value={primaryColor}
              onChange={(e) => setPrimaryColor(e.target.value)}
              className="flex-1 font-mono"
            />
          </div>
        </div>
        <div>
          <Label className="mb-1">
            Secondary Color
          </Label>
          <div className="flex gap-2 items-center">
            <input
              type="color"
              value={secondaryColor}
              onChange={(e) => setSecondaryColor(e.target.value)}
              className="h-9 w-12 cursor-pointer rounded border p-0.5"
            />
            <Input
              type="text"
              value={secondaryColor}
              onChange={(e) => setSecondaryColor(e.target.value)}
              className="flex-1 font-mono"
            />
          </div>
        </div>
      </div>

      <div>
        <Label className="mb-1">Agent Bio</Label>
        <Textarea
          value={agentBio}
          onChange={(e) => setAgentBio(e.target.value)}
          rows={4}
          placeholder="Tell visitors about yourself..."
          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label className="mb-1">
            License Number
          </Label>
          <Input
      type="text"
      value={agentLicense}
      onChange={(e) => setAgentLicense(e.target.value)}
      placeholder="FL-12345"
      
          />
        </div>
        <div>
          <Label className="mb-1">
            Brokerage Name
          </Label>
          <Input
      type="text"
      value={agentBrokerage}
      onChange={(e) => setAgentBrokerage(e.target.value)}
      placeholder="ABC Realty"
      
          />
        </div>
      </div>

      <Button onClick={handleSave} disabled={saving}>
        {saving ? "Saving..." : "Save Branding"}
      </Button>
    </div>
  );
}

function HomepageTab() {
  const settings = useAuthedQuery(api.websiteSettings.get);
  const updateHomepage = useMutation(api.websiteSettings.updateHomepage);
  const [saving, setSaving] = useState(false);
  const [heroImageUrl, setHeroImageUrl] = useState("");
  const [heroHeadline, setHeroHeadline] = useState("");
  const [heroSubheadline, setHeroSubheadline] = useState("");
  const [testimonials, setTestimonials] = useState<Testimonial[]>([]);
  const [initialized, setInitialized] = useState(false);

  if (!settings) return <p className="text-on-surface-variant">Loading...</p>;

  if (!initialized) {
    setHeroImageUrl(settings.heroImageUrl ?? "");
    setHeroHeadline(settings.heroHeadline ?? "");
    setHeroSubheadline(settings.heroSubheadline ?? "");
    setTestimonials(settings.testimonials ?? []);
    setInitialized(true);
  }

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateHomepage({
        heroImageUrl: heroImageUrl || undefined,
        heroHeadline: heroHeadline || undefined,
        heroSubheadline: heroSubheadline || undefined,
        testimonials,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const addTestimonial = () => {
    setTestimonials([...testimonials, { name: "", text: "" }]);
  };

  const updateTestimonial = (
    index: number,
    field: "name" | "text",
    value: string
  ) => {
    const updated = [...testimonials];
    updated[index] = { ...updated[index], [field]: value };
    setTestimonials(updated);
  };

  const removeTestimonial = (index: number) => {
    setTestimonials(testimonials.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-6">
      <div>
        <Label className="mb-1">Hero Image URL</Label>
        <Input
          type="url"
          value={heroImageUrl}
          onChange={(e) => setHeroImageUrl(e.target.value)}
          placeholder="https://..."
          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
        />
      </div>

      <div>
        <Label className="mb-1">Hero Headline</Label>
        <Input
     type="text"
     value={heroHeadline}
     onChange={(e) => setHeroHeadline(e.target.value)}
     placeholder="Your Dream Home Awaits"
     
        />
      </div>

      <div>
        <Label className="mb-1">
          Hero Subheadline
        </Label>
        <Input
     type="text"
     value={heroSubheadline}
     onChange={(e) => setHeroSubheadline(e.target.value)}
     placeholder="Expert guidance through every step of your real estate journey."
     
        />
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
          <Label>Testimonials</Label>
          <Button variant="outline" size="sm" onClick={addTestimonial}>
            Add Testimonial
          </Button>
        </div>
        {testimonials.length === 0 && (
          <p className="text-sm text-on-surface-variant">
            No testimonials yet. Add one to display on your homepage.
          </p>
        )}
        <div className="space-y-3">
          {testimonials.map((t, i) => (
            <div key={i} className="rounded-xl border border-border p-4 space-y-2">
              <Input
        type="text"
        value={t.name}
        onChange={(e) => updateTestimonial(i, "name", e.target.value)}
        placeholder="Client name"
        
              />
              <Textarea
                value={t.text}
                onChange={(e) => updateTestimonial(i, "text", e.target.value)}
                placeholder="What they said..."
                rows={2}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => removeTestimonial(i)}
              >
                Remove
              </Button>
            </div>
          ))}
        </div>
      </div>

      <Button onClick={handleSave} disabled={saving}>
        {saving ? "Saving..." : "Save Homepage"}
      </Button>
    </div>
  );
}

function BlogTab() {
  const settings = useAuthedQuery(api.websiteSettings.get);
  const toggleBlog = useMutation(api.websiteSettings.toggleBlog);
  const blogPosts = useAuthedQuery(api.blog.list);
  const [toggling, setToggling] = useState(false);

  if (!settings) return <p className="text-on-surface-variant">Loading...</p>;

  const handleToggle = async () => {
    setToggling(true);
    try {
      await toggleBlog({ enabled: !settings.blogEnabled });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to toggle blog");
    } finally {
      setToggling(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded border p-4">
        <div>
          <p className="font-medium">Blog</p>
          <p className="text-sm text-on-surface-variant">
            Show a blog section on your agent website.
          </p>
        </div>
        <Button
          variant={settings.blogEnabled ? "outline" : "default"}
          onClick={handleToggle}
          disabled={toggling}
        >
          {settings.blogEnabled ? "Disable Blog" : "Enable Blog"}
        </Button>
      </div>

      {settings.blogEnabled && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-medium">Blog Posts</h3>
            {/* TODO: Link to blog post editor */}
          </div>
          {!blogPosts || blogPosts.length === 0 ? (
            <p className="text-sm text-on-surface-variant">
              No blog posts yet. Create your first post to engage visitors.
            </p>
          ) : (
            <div className="divide-y rounded border">
              {blogPosts.map(
                (post: {
                  _id: string;
                  title: string;
                  slug: string;
                  isPublished: boolean;
                  createdAt: number;
                }) => (
                  <div
                    key={post._id}
                    className="flex flex-wrap items-center justify-between gap-3 p-3"
                  >
                    <div>
                      <p className="font-medium text-sm">{post.title}</p>
                      <p className="text-xs text-on-surface-variant">
                        /{post.slug} &middot;{" "}
                        {new Date(post.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-medium ${
                        post.isPublished
                          ? "text-success"
                          : "text-on-surface-variant"
                      }`}
                    >
                      {post.isPublished ? "Published" : "Draft"}
                    </span>
                  </div>
                )
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function WebsiteSettingsPage() {
  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="font-sans text-2xl font-semibold text-on-surface">Website Builder</h1>
      <p className="text-sm text-on-surface-variant">
        Customize your agent website branding, homepage, and blog.
      </p>

      <Tabs defaultValue="branding">
        <TabsList>
          <TabsTrigger value="branding">Branding</TabsTrigger>
          <TabsTrigger value="homepage">Homepage</TabsTrigger>
          <TabsTrigger value="blog">Blog</TabsTrigger>
        </TabsList>
        <TabsContent value="branding">
          <BrandingTab />
        </TabsContent>
        <TabsContent value="homepage">
          <HomepageTab />
        </TabsContent>
        <TabsContent value="blog">
          <BlogTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
