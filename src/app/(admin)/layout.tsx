import { AuthenticatedContent } from "@/components/providers/authenticated-content";
import { ConvexClientProvider } from "@/components/providers/convex-client-provider";
import { Brand } from "@/components/shared/brand";
import Link from "next/link";
export default function AdminLayout({children}:{children:React.ReactNode}) {
  return <ConvexClientProvider><AuthenticatedContent><div className="min-h-screen bg-background"><header className="border-b"><div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-10 gap-y-4 px-5 py-5"><Brand href="/admin"/><span className="text-xs text-muted-foreground">Administration</span><nav aria-label="Administration" className="flex flex-wrap gap-5 text-sm text-muted-foreground">{[['/admin','Overview'],['/admin/organizations','Organizations'],['/admin/mls','MLS connections'],['/admin/feature-flags','Feature flags']].map(([href,label])=><Link key={href} href={href} className="hover:text-primary">{label}</Link>)}</nav><Link href="/dashboard" className="text-sm text-primary underline lg:ml-auto">Agent workspace</Link></div></header><main id="main-content" className="mx-auto max-w-7xl p-4 sm:p-8">{children}</main></div></AuthenticatedContent></ConvexClientProvider>;
}
