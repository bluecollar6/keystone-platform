import type { ReactNode } from "react";
import { inkOn, readableOnWhite } from "../../../convex/lib/look";
import type { WebsiteHome, WebsitePage } from "../../../convex/lib/website";

const dollars = (amount: number) => `$${Math.round(amount).toLocaleString("en-US")}`;
const plural = (count: number, one: string, many: string) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

/** "3 beds · 2 baths · 1,850 sq ft", with what is not known left out. */
const factsOf = (home: WebsiteHome) =>
  [
    home.beds === null ? "" : plural(home.beds, "bed", "beds"),
    home.baths === null ? "" : plural(home.baths, "bath", "baths"),
    home.sqft === null ? "" : `${home.sqft.toLocaleString("en-US")} sq ft`,
  ]
    .filter(Boolean)
    .join(" · ");

function Home({ home, textColor }: { home: WebsiteHome; textColor: string }) {
  const place = [home.city, [home.state, home.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const facts = factsOf(home);
  return (
    <li className="overflow-hidden rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07]">
      {home.photoUrls.length > 0 ? (
        // Scrolls sideways through the photos; focusable, so the arrow keys move it too.
        <div role="group" tabIndex={0} aria-label={`Photos of ${home.address}`} className="flex snap-x snap-mandatory overflow-x-auto">
          {home.photoUrls.map((url, at) => (
            // eslint-disable-next-line @next/next/no-img-element -- a storage link, not a static asset
            <img
              key={url}
              src={url}
              alt={`${home.address}, photo ${at + 1} of ${home.photoUrls.length}`}
              loading="lazy"
              className="aspect-[4/3] w-full shrink-0 snap-start object-cover"
            />
          ))}
        </div>
      ) : null}
      <div className="space-y-2 p-5">
        {home.photoUrls.length > 1 ? <p className="text-xs text-muted-foreground">{home.photoUrls.length} photos. Slide sideways to see them.</p> : null}
        <p className="text-xs font-medium" style={{ color: textColor }}>
          {home.standing}
        </p>
        <h3 className="break-words font-display text-lg font-normal">{home.address}</h3>
        {place ? <p className="break-words text-sm text-muted-foreground">{place}</p> : null}
        {home.price !== null ? <p className="font-display text-xl tabular-nums">{dollars(home.price)}</p> : null}
        {facts ? <p className="text-sm">{facts}</p> : null}
        {home.headline ? <p className="break-words text-sm font-medium">{home.headline}</p> : null}
        {home.description ? <p className="whitespace-pre-line break-words text-sm leading-6 text-muted-foreground">{home.description}</p> : null}
      </div>
    </li>
  );
}

/**
 * The agent's one-page website. It sizes itself by its own width, so it looks the same in the settings' preview as on
 * a phone. `noBrokerage`: what stands where the brokerage's name goes while it is missing (the preview says so).
 * `live`: the phone number and the email can be pressed (in the preview they are only words), and the agent's name is
 * the page's main heading.
 */
export function AgentPage({ page, noBrokerage, live = false }: { page: WebsitePage; noBrokerage?: ReactNode; live?: boolean }) {
  const { agent, bio, quotes, homes } = page;
  // The page's main heading when it is the page; in the preview it sits under the settings page's own.
  const Name = live ? "h1" : "h2";
  const textColor = readableOnWhite(agent.accentColor);
  const ink = inkOn(agent.accentColor);
  const contact = (text: string, href: string) =>
    live ? (
      <a href={href} className="break-words underline underline-offset-2">
        {text}
      </a>
    ) : (
      <span className="break-words">{text}</span>
    );
  return (
    <div className="@container bg-background text-foreground">
      <header className="px-5 py-10 @2xl:px-10 @2xl:py-14" style={{ background: agent.accentColor, color: ink }}>
        <div className="mx-auto flex max-w-4xl flex-col gap-6 @2xl:flex-row @2xl:items-center">
          {agent.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- a storage link, not a static asset
            <img src={agent.photoUrl} alt={agent.name ?? ""} className="h-28 w-28 shrink-0 rounded-full object-cover" />
          ) : null}
          <div className="min-w-0 space-y-2">
            {agent.name ? <Name className="break-words font-display text-3xl font-normal">{agent.name}</Name> : null}
            {agent.title ? <p className="break-words text-sm">{agent.title}</p> : null}
            {/* Florida: the brokerage's name stands right beside the way to reach the agent. */}
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              {agent.brokerage ? <span className="break-words font-medium">{agent.brokerage}</span> : noBrokerage}
              {agent.phone ? contact(agent.phone, `tel:${agent.phone.replace(/[^\d+]/g, "")}`) : null}
              {agent.email ? contact(agent.email, `mailto:${agent.email}`) : null}
            </p>
            {agent.license ? <p className="text-xs">License {agent.license}</p> : null}
          </div>
          {agent.logoUrl ? (
            <span className="shrink-0 self-start rounded-lg bg-card p-3 @2xl:ml-auto @2xl:self-center">
              {/* eslint-disable-next-line @next/next/no-img-element -- a storage link, not a static asset */}
              <img src={agent.logoUrl} alt={agent.brokerage ? `${agent.brokerage} logo` : "Logo"} className="max-h-16 max-w-40 object-contain" />
            </span>
          ) : null}
        </div>
      </header>
      <div className="mx-auto max-w-4xl space-y-12 px-5 py-10 @2xl:px-10 @2xl:py-14">
        {bio ? (
          <section>
            <h2 className="font-display text-2xl font-normal" style={{ color: textColor }}>
              About {agent.name ?? "me"}
            </h2>
            <p className="mt-3 whitespace-pre-line break-words text-sm leading-7">{bio}</p>
          </section>
        ) : null}
        {homes.length > 0 ? (
          <section>
            <h2 className="font-display text-2xl font-normal" style={{ color: textColor }}>
              Homes
            </h2>
            <ul className="mt-4 grid gap-6 @2xl:grid-cols-2">
              {homes.map((home, at) => (
                <Home key={at} home={home} textColor={textColor} />
              ))}
            </ul>
          </section>
        ) : null}
        {quotes.length > 0 ? (
          <section>
            <h2 className="font-display text-2xl font-normal" style={{ color: textColor }}>
              What clients say
            </h2>
            <ul className="mt-4 grid gap-6 @2xl:grid-cols-2">
              {quotes.map((quote, at) => (
                <li key={at}>
                  <figure className="space-y-2 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]">
                    <blockquote className="whitespace-pre-line break-words text-sm leading-6">&ldquo;{quote.text}&rdquo;</blockquote>
                    <figcaption className="break-words text-xs text-muted-foreground">{quote.name}</figcaption>
                  </figure>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}
