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

  if (!settings) return <p className="text-sm text-muted-foreground">Loading...</p>;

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
    <div className="max-w-3xl space-y-6 pt-6">
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <Label className="mb-1.5">Logo URL</Label>
          <Input
            type="url"
            value={logoUrl}
            onChange={(e) => setLogoUrl(e.target.value)}
            placeholder="https://..."
            className="w-full"
          />
          <p className="mt-1.5 text-xs text-muted-foreground">
            Upload your logo elsewhere and paste the URL here.
          </p>
        </div>
        <div>
          <Label className="mb-1.5">Agent Photo URL</Label>
          <Input
            type="url"
            value={agentPhoto}
            onChange={(e) => setAgentPhoto(e.target.value)}
            placeholder="https://..."
            className="w-full"
          />
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <Label className="mb-1.5">Primary Color</Label>
          <div className="flex gap-2 items-center">
            <input
              type="color"
              value={primaryColor}
              onChange={(e) => setPrimaryColor(e.target.value)}
              className="h-10 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-paper p-1"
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
          <Label className="mb-1.5">
            Secondary Color
          </Label>
          <div className="flex gap-2 items-center">
            <input
              type="color"
              value={secondaryColor}
              onChange={(e) => setSecondaryColor(e.target.value)}
              className="h-10 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-paper p-1"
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
        <Label className="mb-1.5">Agent Bio</Label>
        <Textarea
          value={agentBio}
          onChange={(e) => setAgentBio(e.target.value)}
          rows={4}
          placeholder="Tell visitors about yourself..."
          className="w-full"
        />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <Label className="mb-1.5">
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
          <Label className="mb-1.5">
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

      <div className="border-t pt-6">
        <Button onClick={handleSave} disabled={saving}>
          {saving ? "Saving..." : "Save Branding"}
        </Button>
      </div>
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

  if (!settings) return <p className="text-sm text-muted-foreground">Loading...</p>;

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
    <div className="max-w-3xl space-y-6 pt-6">
      <div>
        <Label className="mb-1.5">Hero Image URL</Label>
        <Input
          type="url"
          value={heroImageUrl}
          onChange={(e) => setHeroImageUrl(e.target.value)}
          placeholder="https://..."
          className="w-full"
        />
      </div>

      <div>
        <Label className="mb-1.5">Hero Headline</Label>
        <Input
     type="text"
     value={heroHeadline}
     onChange={(e) => setHeroHeadline(e.target.value)}
     placeholder="Your Dream Home Awaits"
     
        />
      </div>

      <div>
        <Label className="mb-1.5">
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
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-t pt-6">
          <Label>Testimonials</Label>
          <Button variant="outline" size="sm" onClick={addTestimonial}>
            Add Testimonial
          </Button>
        </div>
        {testimonials.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No testimonials yet. Add one to display on your homepage.
          </p>
        )}
        <div className="space-y-3">
          {testimonials.map((t, i) => (
            <div key={i} className="space-y-2.5 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]">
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
                className="w-full"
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

      <div className="border-t pt-6">
        <Button onClick={handleSave} disabled={saving}>
          {saving ? "Saving..." : "Save Homepage"}
        </Button>
      </div>
    </div>
  );
}

function BlogTab() {
  const settings = useAuthedQuery(api.websiteSettings.get);
  const toggleBlog = useMutation(api.websiteSettings.toggleBlog);
  const blogPosts = useAuthedQuery(api.blog.list);
  const [toggling, setToggling] = useState(false);

  if (!settings) return <p className="text-sm text-muted-foreground">Loading...</p>;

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
    <div className="max-w-3xl space-y-6 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-6">
        <div>
          <p className="font-display text-lg">Blog</p>
          <p className="mt-0.5 text-sm text-muted-foreground">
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
            <h3 className="text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Blog Posts</h3>
            {/* TODO: Link to blog post editor */}
          </div>
          {!blogPosts || blogPosts.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No blog posts yet. Create your first post to engage visitors.
            </p>
          ) : (
            <div className="divide-y divide-border overflow-hidden rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07]">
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
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                  >
                    <div>
                      <p className="font-medium text-sm">{post.title}</p>
                      <p className="text-xs text-muted-foreground">
                        /{post.slug} &middot;{" "}
                        {new Date(post.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <span
                      className={`inline-flex h-5 items-center rounded-md px-2 text-xs font-medium ${
                        post.isPublished
                          ? "bg-success-container text-success"
                          : "bg-muted text-muted-foreground"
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
    <div className="max-w-4xl">
      <h1 className="text-xl">Website Builder</h1>
      <p className="mb-6 mt-2 text-sm leading-6 text-muted-foreground">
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
