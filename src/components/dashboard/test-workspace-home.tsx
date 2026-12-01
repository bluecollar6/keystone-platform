import Link from "next/link";
import { ArrowRight } from "lucide-react";

export function TestWorkspaceHome() {
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-2xl font-semibold tracking-tight">Your workspace</h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        Keep your contacts, household details, and follow-up work together.
      </p>
      <section className="mt-8 border-y">
        {[
          {
            href: "/dashboard/contacts",
            title: "Contacts & households",
            description:
              "Find a person, review both addresses, and keep notes and tags up to date.",
          },
          {
            href: "/dashboard/contacts/import",
            title: "Import contacts",
            description:
              "Review your Excel or CSV file, match fields, and choose how to handle duplicates.",
          },
          {
            href: "/dashboard/tasks",
            title: "Follow-up tasks",
            description:
              "Create a reminder, set a due date, and mark work complete.",
          },
        ].map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="group flex items-center justify-between gap-5 border-b px-2 py-6 last:border-0 hover:bg-accent/50"
          >
            <div>
              <h2 className="text-base font-semibold">{item.title}</h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                {item.description}
              </p>
            </div>
            <ArrowRight
              aria-hidden="true"
              className="h-5 w-5 shrink-0 text-primary"
            />
          </Link>
        ))}
      </section>
    </div>
  );
}
