import { AuthenticatedContent } from "@/components/providers/authenticated-content";
import { ConvexClientProvider } from "@/components/providers/convex-client-provider";
import { Brand } from "@/components/shared/brand";
import Link from "next/link";
export default function AdminLayout({children}:{children:React.ReactNode}) {
  return <ConvexClientProvider><AuthenticatedContent><div className="min-h-screen bg-background"><header className="border-b border-border bg-background"><div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-4 px-5 py-5 sm:px-8"><Brand href="/admin"/><span className="eyebrow">Administration</span><nav aria-label="Administration" className="flex flex-wrap gap-x-7 gap-y-2 text-sm text-muted-foreground">{[['/admin','Overview'],['/admin/organizations','Organizations'],['/admin/mls','MLS connections'],['/admin/feature-flags','Feature flags']].map(([href,label])=><Link key={href} href={href} className="transition-colors hover:text-primary">{label}</Link>)}</nav><Link href="/dashboard" className="text-sm font-medium text-primary underline decoration-gold underline-offset-4 lg:ml-auto">Agent workspace</Link></div></header><main id="main-content" className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-12">{children}</main></div></AuthenticatedContent></ConvexClientProvider>;
}
