import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { cleanPost } from "../lib/blogPost";
import {
  AGENT_WEBSITES,
  CONTENT_MAX,
  CONTENT_MISSING,
  CONTENT_TOO_LONG,
  POSTS_A_DAY,
  POST_CHANGED,
  POST_GONE,
  RAW_CONTENT_MAX,
  SLUG_EMPTY,
  SLUG_FIXED,
  SLUG_MAX,
  SLUG_TAKEN,
  STILL_PUBLISHED,
  TAGS_MAX,
  TITLE_MAX,
  TITLE_MISSING,
  TITLE_TOO_LONG,
  TOO_MANY_POSTS,
  TOO_MUCH_FORMATTING,
  plainWords,
  slugFrom,
} from "../lib/blogWords";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

const NOW = new Date("2026-12-10T15:00:00Z");
// These tests read the public blog as it is once agent websites are open; while they are not, it shows nothing
// (blogClosedUntilWebsite.test.ts).
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  AGENT_WEBSITES.open = true;
});
afterEach(() => {
  vi.useRealTimers();
  AGENT_WEBSITES.open = false;
});

const FIRST = { paginationOpts: { numItems: 20, cursor: null } };

async function setup() {
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const other = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run(async (ctx) => {
    for (const role of ["admin", "agent", "assistant"] as const) {
      await ctx.db.insert("users", { organizationId: org, clerkUserId: `user_${role}`, role, name: role, email: `${role}@example.test`, createdAt: 1 });
    }
  });
  const as = (role: string) => t.withIdentity(makeIdentity("org_a", `user_${role}`));
  const admin = as("admin");
  const asB = t.withIdentity(makeIdentity("org_b", "user_b"));
  const write = (fields: { title?: string; slug?: string; content?: string; isPublished?: boolean } = {}, by = admin) =>
    by.mutation(api.blog.create, { title: "Market update", content: "<p>Hello</p>", isPublished: false, ...fields });
  const row = async (id: Id<"blogPosts">) => (await t.run((ctx) => ctx.db.get(id))) as Doc<"blogPosts">;
  const savedAt = async (id: Id<"blogPosts">) => (await admin.query(api.blog.get, { id }))!.savedAt;
  const old = (fields: Partial<Doc<"blogPosts">>) =>
    t.run((ctx) => ctx.db.insert("blogPosts", { organizationId: org, title: "Old", slug: "old", content: "<p>x</p>", isPublished: false, createdAt: 1, ...fields }));
  return { t, org, other, as, admin, asB, write, row, savedAt, old };
}

/** What the person is told. It has to be in `data`, or a live backend hides it. */
async function told(work: Promise<unknown>): Promise<unknown> {
  const error = await work.then(() => null, (cause: unknown) => cause);
  expect(error).toBeInstanceOf(ConvexError);
  return (error as ConvexError<string>).data;
}

describe("a post's text is cleaned as it is saved", () => {
  it("keeps ordinary writing as it is", () => {
    const post =
      '<h2>Big</h2><h3>Small</h3><p>One <strong>two</strong> <em>three</em> <u>four</u> <s>five</s><br />six</p><ul><li><p>a</p></li></ul>' +
      '<ol><li>b</li></ol><blockquote><p>c</p></blockquote><hr /><pre><code>d</code></pre><p><a href="https://example.com/a?b=1&amp;c=2#d">site</a> <a href="mailto:pat@example.com">mail</a></p>';
    expect(cleanPost(post)).toBe(post);
    expect(cleanPost(cleanPost(post))).toBe(post);
    expect(cleanPost("<h1>Main</h1>")).toBe("<h2>Main</h2>");
  });

  it("takes out scripts, styles and frames with what is in them, and every attribute but a link's address", () => {
    for (const bad of [
      "<script>steal()</script>", "<style>p{display:none}</style>", '<iframe src="https://x.example">inside</iframe>',
      "<SCRIPT SRC=//x.example/a.js></SCRIPT>", "<svg><script>steal()</script></svg>", "<noscript><p>hid</p></noscript>",
      "<math><mtext>hid</mtext></math>", "<template><p>hid</p></template>", "<!-- note -->", '<img src="x" onerror="steal()">',
    ]) {
      expect(cleanPost(`<p>Hi</p>${bad}<p>there</p>`), bad).toBe("<p>Hi</p><p>there</p>");
    }
    expect(cleanPost('<p onclick="x()" style="color:red" class="a" id="b" ONMOUSEOVER=x()>Hi</p>')).toBe("<p>Hi</p>");
    expect(cleanPost('<a href="https://a.example/" target="_blank" onclick="x()" title="t" style="x">Hi</a>')).toBe('<a href="https://a.example/">Hi</a>');
    // Other tags go and their words stay.
    expect(cleanPost('<form action="https://x.example"><div><font size="7">Words</font><input value="v"></div></form>')).toBe("Words");
  });

  it("nested and broken markup never puts a tag back together", () => {
    for (const bad of [
      "<scr<script>ipt>steal()</scr</script>ipt>", "<<script>script>steal()<</script>/script>", "<script><script>steal()</script></script>",
      "<script", "<script>steal()", "<p><script>steal()", '<p title="</p><script>steal()</script>">a', "<a href='https://a.example/' <script>x</script>>b",
      "<img src=x onerror=steal()//", '<p/onclick="steal()">a', "<p onclick=steal() <b>a", "</p></div></body><script>steal()</script>",
      "<pre><code></pre><img src=x onerror=steal()></code>", "<xmp><script>steal()</script></xmp>", "&lt;script&gt;steal()&lt;/script&gt;",
      "<svg><p><style><img src=x onerror=steal()></style></p></svg>", "<textarea></textarea><script>steal()</script>", "<![CDATA[<script>steal()</script>]]>",
    ]) {
      const clean = cleanPost(bad);
      // Every "<" left opens or closes one of the tags that are allowed, with nothing in it but a link's address.
      const left = clean.replace(/<\/?(?:p|br|h[2-4]|strong|b|em|i|u|s|ul|ol|li|blockquote|hr|code|pre)(?: \/)?>|<a(?: href="(?:https?:|mailto:)[^"<>]*")?>|<\/a>/g, "");
      expect(left, `${bad} => ${clean}`).not.toMatch(/[<>]/);
      expect(cleanPost(clean), bad).toBe(clean);
    }
  });

  it("closes what was left open, so a post cannot reach the page around it", () => {
    expect(cleanPost("<p>One <strong>two")).toBe("<p>One <strong>two</strong></p>");
    expect(cleanPost("</div></p></article>Out")).not.toContain("</div>");
    const deep = cleanPost("<blockquote>".repeat(500) + "deep" + "</blockquote>".repeat(500));
    expect(deep).toContain("deep");
    expect(deep.match(/<blockquote>/g)?.length).toBeLessThanOrEqual(20);
  });

  it("a link goes to a website or an email address, or it is not a link; its words stay", () => {
    const tab = String.fromCharCode(9);
    const nul = String.fromCharCode(0);
    const unseen = String.fromCodePoint(0x200b);
    for (const href of [
      "javascript:steal()", "JavaScript:steal()", " javascript:steal()", "JAVASCRIPT :steal()", "jav&#x61;script:steal()", "jav&#97;script:steal()",
      "&#106;avascript:steal()", "java&#x09;script:steal()", "java&#10;script:steal()", `java${tab}script:steal()`, `java\nscript:steal()`, `${nul}javascript:steal()`,
      `java${unseen}script:steal()`, "javascript&colon;steal()", "javascript&#58;steal()", "vbscript:x", "data:text/html,<b>x", "DATA:text/html;base64,eA==",
      "blob:https://a.example/1", "file:///etc/passwd", "ftp://a.example/", "tel:2395550101", "//x.example/a", "\\\\x.example/a", "/portal/blog", "#top", "example.com",
      "https:", "https://", "https:///x.example", "http:javascript", "mailto:", "mailto:nobody", "", " ",
    ]) {
      expect(cleanPost(`<p><a href="${href.replace(/"/g, "&quot;")}">words</a></p>`), JSON.stringify(href)).toBe("<p><a>words</a></p>");
    }
    expect(cleanPost('<a href="  HTTPS://Example.com/My page ">x</a>')).toBe('<a href="HTTPS://Example.com/My%20page">x</a>');
    expect(cleanPost('<a href="https://a.example/&quot;onclick=&quot;x()">x</a>')).not.toMatch(/"\s*onclick="/);
  });
});

describe("writing a post", () => {
  it("what is kept is the cleaned text and a tidy title; a picture's address is no longer taken", async () => {
    const { write, row, admin } = await setup();
    const id = await write({ title: "  Market\n update ", content: '<p onclick="x()">Hi<script>steal()</script></p>' });
    expect(await row(id)).toMatchObject({ title: "Market update", slug: "market-update", content: "<p>Hi</p>", isPublished: false, createdAt: NOW.getTime() });
    expect((await row(id)).publishedAt).toBeUndefined();
    const withPicture = { title: "A", content: "x", isPublished: false, featuredImageUrl: "https://x.example/1.jpg" };
    await expect(admin.mutation(api.blog.create, withPicture as never)).rejects.toThrow();
  });

  it("limits: a title, its length, the text's length before and after cleaning, and words before it is published", async () => {
    const { write, savedAt, admin, row } = await setup();
    const unseen = String.fromCodePoint(0x200b, 0x2060);
    for (const title of ["", "  ", unseen]) expect(await told(write({ title }))).toBe(TITLE_MISSING);
    expect(await told(write({ title: "a".repeat(TITLE_MAX + 1) }))).toBe(TITLE_TOO_LONG);
    expect(await told(write({ content: "a".repeat(CONTENT_MAX + 1) }))).toBe(CONTENT_TOO_LONG);
    expect(await told(write({ content: `<script>${"a".repeat(RAW_CONTENT_MAX)}</script>` }))).toBe(CONTENT_TOO_LONG);
    for (const content of ["", "<p></p>", "<p>&nbsp;</p><hr>", "<p><br></p>", `<p>${unseen}</p>`, "<script>only this</script>"]) {
      expect(await told(write({ content, isPublished: true })), content).toBe(CONTENT_MISSING);
    }
    // A draft may still be empty, but it cannot go up that way, nor can a post that is up be emptied.
    const id = await write({ content: "" });
    expect(await told(admin.mutation(api.blog.publish, { id, savedAt: await savedAt(id) }))).toBe(CONTENT_MISSING);
    const up = await write({ title: "Up", isPublished: true });
    expect(await told(admin.mutation(api.blog.update, { id: up, title: "Up", content: "<p></p>", savedAt: await savedAt(up) }))).toBe(CONTENT_MISSING);
    expect((await row(up)).content).toBe("<p>Hello</p>");
    // The most that fits does fit.
    await write({ title: "a".repeat(TITLE_MAX), content: "a".repeat(CONTENT_MAX), isPublished: true });
  });

  it("text made of tags is refused before any of it is cleaned; a long formatted post is not", async () => {
    const { write, row } = await setup();
    for (const tags of ["<b>".repeat(30_000), "<".repeat(90_000), "</b>".repeat(TAGS_MAX + 1)]) {
      expect(await told(write({ content: tags }))).toBe(TOO_MUCH_FORMATTING);
    }
    expect(await told(write({ content: "<b>".repeat(RAW_CONTENT_MAX) }))).toBe(CONTENT_TOO_LONG);
    // As many tags as are allowed: 1,000 list items, each with its own paragraph.
    const list = `${"<li><p>a home</p></li>".repeat(TAGS_MAX / 4)}`;
    expect((await row(await write({ content: list }))).content).toBe(list);
    // A typed "<" is not a tag.
    await write({ content: `<p>${"&lt;".repeat(TAGS_MAX + 1)}</p>` });
  });

  it("so many a day for one workspace, and a refused one is not counted", async () => {
    const { write, asB } = await setup();
    expect(await told(write({ title: "" }))).toBe(TITLE_MISSING);
    for (let at = 0; at < POSTS_A_DAY; at++) await write();
    expect(await told(write())).toBe(TOO_MANY_POSTS);
    await write({}, asB);
    vi.setSystemTime(new Date(NOW.getTime() + 24 * 60 * 60 * 1000 + 1));
    await write();
  });

  it("a save is refused when the post was saved elsewhere since it was opened, and nothing is lost", async () => {
    const { write, savedAt, admin, as, row } = await setup();
    const id = await write();
    const opened = await savedAt(id);
    const first = await as("admin").mutation(api.blog.update, { id, title: "First", content: "<p>First</p>", savedAt: opened });
    expect(first.savedAt).toBeGreaterThan(opened);
    expect(await told(admin.mutation(api.blog.update, { id, title: "Second", content: "<p>Second</p>", savedAt: opened }))).toBe(POST_CHANGED);
    // Nor does the other version go up, or get deleted, by someone who has not seen it.
    expect(await told(admin.mutation(api.blog.publish, { id, savedAt: opened }))).toBe(POST_CHANGED);
    expect(await told(admin.mutation(api.blog.remove, { id, savedAt: opened }))).toBe(POST_CHANGED);
    expect(await row(id)).toMatchObject({ title: "First", content: "<p>First</p>", isPublished: false });
    const second = await admin.mutation(api.blog.update, { id, title: "Second", content: "<p>2<script>x</script></p>", savedAt: first.savedAt });
    expect(await row(id)).toMatchObject({ title: "Second", content: "<p>2</p>", updatedAt: second.savedAt });
  });
});

describe("a post's address", () => {
  it("is made from words", () => {
    expect(slugFrom("Café & Co.: Pat’s “5 tips”")).toBe("cafe-co-pats-5-tips");
    expect(slugFrom("../../admin?x=<b>")).toBe("admin-x-b");
    expect(slugFrom("日本")).toBe("");
    expect(slugFrom(`${"a".repeat(SLUG_MAX - 1)} bcd`)).toBe("a".repeat(SLUG_MAX - 1));
  });

  it("from the title it is always a free one, within its length", async () => {
    const { write, row, asB } = await setup();
    const slugs = [];
    for (const title of ["Market update", "Market  Update!", "market update", "日本", "中国"]) slugs.push((await row(await write({ title }))).slug);
    expect(slugs).toEqual(["market-update", "market-update-2", "market-update-3", "post", "post-2"]);
    const long = "a".repeat(TITLE_MAX);
    await write({ title: long });
    const second = (await row(await write({ title: long }))).slug;
    expect(second).toHaveLength(SLUG_MAX);
    expect(second.endsWith("a-2")).toBe(true);
    // Another workspace has its own addresses.
    expect((await row(await write({}, asB))).slug).toBe("market-update");
  });

  it("after many of one name it still finds a free one", async () => {
    const { t, org, write, row } = await setup();
    await t.run(async (ctx) => {
      for (const slug of ["market-update", ...Array.from({ length: 30 }, (_, at) => `market-update-${at + 2}`)]) {
        await ctx.db.insert("blogPosts", { organizationId: org, title: "x", slug, content: "x", isPublished: false, createdAt: 1 });
      }
    });
    expect((await row(await write())).slug).toMatch(/^market-update-[a-z0-9]{6,}$/);
  });

  it("a typed one is tidied, and refused when it is taken or has nothing in it; its own is never taken", async () => {
    const { write, row, admin, savedAt } = await setup();
    const id = await write({ slug: " My Post " });
    expect((await row(id)).slug).toBe("my-post");
    expect(await told(write({ slug: "MY-post" }))).toBe(SLUG_TAKEN);
    expect(await told(write({ slug: "!!" }))).toBe(SLUG_EMPTY);
    const two = await write({ slug: "two" });
    const save = async (slug?: string) => admin.mutation(api.blog.update, { id: two, title: "T", content: "x", slug, savedAt: await savedAt(two) });
    expect(await told(save("my-post"))).toBe(SLUG_TAKEN);
    expect(await told(save("!!"))).toBe(SLUG_EMPTY);
    // Left blank, a draft never marked ready gets one made from its title (walk 22); left out, it keeps its own.
    for (const blank of ["", " "]) expect((await save(blank)).slug).toBe("t");
    expect((await save("two")).slug).toBe("two");
    expect((await save()).slug).toBe("two");
    expect((await save("three")).slug).toBe("three");
  });

  it("two saved at the same moment never share one", async () => {
    const { t, write } = await setup();
    await Promise.all(Array.from({ length: 5 }, () => write()));
    const typed = await Promise.allSettled([write({ slug: "same" }), write({ slug: "same" })]);
    expect(typed.filter((one) => one.status === "fulfilled")).toHaveLength(1);
    const slugs = await t.run(async (ctx) => (await ctx.db.query("blogPosts").collect()).map((post) => post.slug));
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("stays once the post has been on the website, also after it came off; a deleted post's is free again", async () => {
    const { write, admin, savedAt, row } = await setup();
    const id = await write({ slug: "first" });
    await admin.mutation(api.blog.publish, { id, savedAt: await savedAt(id) });
    const move = async (slug: string) => admin.mutation(api.blog.update, { id, title: "New title", content: "<p>New</p>", slug, savedAt: await savedAt(id) });
    expect(await told(move("second"))).toBe(SLUG_FIXED);
    expect((await move("First")).slug).toBe("first");
    expect((await move(" ")).slug).toBe("first");
    await admin.mutation(api.blog.unpublish, { id });
    expect(await told(move("second"))).toBe(SLUG_FIXED);
    expect(await admin.query(api.blog.get, { id })).toMatchObject({ slug: "first", slugFixed: true });
    expect(await told(write({ slug: "first" }))).toBe(SLUG_TAKEN);
    await admin.mutation(api.blog.remove, { id, savedAt: await savedAt(id) });
    expect((await row(await write({ slug: "first" }))).slug).toBe("first");
  });
});

describe("on the website and off it", () => {
  it("a visitor sees a post only while it is published, and a save shows at once", async () => {
    const { t, org, write, admin, savedAt } = await setup();
    const read = () => t.query(api.blog.getBySlug, { organizationId: org, slug: "market-update" });
    const listed = () => t.query(api.blog.listPublished, { organizationId: org });
    const id = await write();
    expect([await read(), await listed()]).toEqual([null, []]);
    await admin.mutation(api.blog.publish, { id, savedAt: await savedAt(id) });
    expect(await read()).toEqual({ title: "Market update", content: "<p>Hello</p>", publishedAt: NOW.getTime() });
    await admin.mutation(api.blog.update, { id, title: "Changed", content: "<p>Pat &amp; Co</p><p>Next</p>", savedAt: await savedAt(id) });
    expect(await listed()).toEqual([{ _id: id, title: "Changed", slug: "market-update", excerpt: "Pat & Co Next", publishedAt: NOW.getTime() }]);

    await admin.mutation(api.blog.unpublish, { id });
    await admin.mutation(api.blog.update, { id, title: "Hidden", content: "<p>Secret</p>", savedAt: await savedAt(id) });
    expect([await read(), await listed()]).toEqual([null, []]);

    // Back up a day later, it keeps its first date.
    vi.setSystemTime(new Date(NOW.getTime() + 24 * 60 * 60 * 1000));
    await admin.mutation(api.blog.publish, { id, savedAt: await savedAt(id) });
    expect(await read()).toMatchObject({ title: "Hidden", publishedAt: NOW.getTime() });
  });

  it("pressing twice does no harm", async () => {
    const { write, admin, savedAt, row } = await setup();
    const id = await write();
    const opened = await savedAt(id);
    const up = await admin.mutation(api.blog.publish, { id, savedAt: opened });
    expect(await admin.mutation(api.blog.publish, { id, savedAt: opened })).toEqual(up);
    const off = await admin.mutation(api.blog.unpublish, { id });
    expect(await admin.mutation(api.blog.unpublish, { id })).toEqual(off);
    expect((await row(id)).isPublished).toBe(false);
  });

  it("a published post is not deleted until it is off the website; a draft goes for good", async () => {
    const { write, admin, savedAt, row } = await setup();
    const id = await write({ isPublished: true });
    expect(await told(admin.mutation(api.blog.remove, { id, savedAt: await savedAt(id) }))).toBe(STILL_PUBLISHED);
    const { savedAt: last } = await admin.mutation(api.blog.unpublish, { id });
    await admin.mutation(api.blog.remove, { id, savedAt: last });
    expect(await row(id)).toBeNull();
    expect(await admin.query(api.blog.get, { id })).toBeNull();
    expect(await told(admin.mutation(api.blog.remove, { id, savedAt: last }))).toBe(POST_GONE);
  });

  it("posts from before this: cleaned as they go up, a shared address is refused, and one with no date keeps its address", async () => {
    const { old, admin, savedAt, row } = await setup();
    const first = await old({ slug: "same", content: "<p>Hi<script>x</script></p>" });
    const second = await old({ slug: "same" });
    expect(await told(admin.mutation(api.blog.publish, { id: first, savedAt: await savedAt(first) }))).toBe(SLUG_TAKEN);
    await admin.mutation(api.blog.remove, { id: second, savedAt: await savedAt(second) });
    await admin.mutation(api.blog.publish, { id: first, savedAt: await savedAt(first) });
    expect((await row(first)).content).toBe("<p>Hi</p>");

    const undated = await old({ slug: "undated", isPublished: true, createdAt: 7 });
    const { savedAt: after } = await admin.mutation(api.blog.unpublish, { id: undated });
    expect(await told(admin.mutation(api.blog.update, { id: undated, title: "T", content: "x", slug: "moved", savedAt: after }))).toBe(SLUG_FIXED);
    expect((await row(undated)).publishedAt).toBe(7);

    // An address that is not one is tidied as the post first goes up, refused when nothing is left of it, and left as it is
    // on a post that has been up.
    const publish = async (id: Id<"blogPosts">) => admin.mutation(api.blog.publish, { id, savedAt: await savedAt(id) });
    const untidy = await old({ slug: "My Post/1?" });
    await publish(untidy);
    expect((await row(untidy)).slug).toBe("my-post-1");
    expect(await told(publish(await old({ slug: "My post 1" })))).toBe(SLUG_TAKEN);
    expect(await told(publish(await old({ slug: "" })))).toBe(SLUG_EMPTY);
    const linked = await old({ slug: "Linked To", publishedAt: 5 });
    await publish(linked);
    expect((await row(linked)).slug).toBe("Linked To");
  });
});

describe("who may", () => {
  it("someone who can only edit or look changes nothing and cannot open a post's text, but sees the list", async () => {
    const { as, write, savedAt, row } = await setup();
    const id = await write();
    const at = await savedAt(id);
    for (const role of ["agent", "assistant"]) {
      const who = as(role);
      await expect(write({}, who), role).rejects.toThrow();
      await expect(who.query(api.blog.get, { id }), role).rejects.toThrow();
      await expect(who.mutation(api.blog.update, { id, title: "X", content: "x", savedAt: at }), role).rejects.toThrow();
      await expect(who.mutation(api.blog.publish, { id, savedAt: at }), role).rejects.toThrow();
      await expect(who.mutation(api.blog.unpublish, { id }), role).rejects.toThrow();
      await expect(who.mutation(api.blog.remove, { id, savedAt: at }), role).rejects.toThrow();
      const { page } = await who.query(api.blog.list, FIRST);
      expect(page).toEqual([{ _id: id, title: "Market update", slug: "market-update", isPublished: false, createdAt: NOW.getTime(), savedAt: at }]);
    }
    expect(await row(id)).toMatchObject({ title: "Market update", isPublished: false });
  });

  it("another workspace can neither see nor touch a post, and a stranger can do nothing but read what is published", async () => {
    const { t, other, asB, write, savedAt, row, org } = await setup();
    const id = await write({ isPublished: true });
    const at = await savedAt(id);
    expect((await asB.query(api.blog.list, FIRST)).page).toEqual([]);
    expect(await asB.query(api.blog.get, { id })).toBeNull();
    expect(await told(asB.mutation(api.blog.update, { id, title: "X", content: "x", savedAt: at }))).toBe(POST_GONE);
    expect(await told(asB.mutation(api.blog.publish, { id, savedAt: at }))).toBe(POST_GONE);
    expect(await told(asB.mutation(api.blog.unpublish, { id }))).toBe(POST_GONE);
    expect(await told(asB.mutation(api.blog.remove, { id, savedAt: at }))).toBe(POST_GONE);
    expect(await t.query(api.blog.getBySlug, { organizationId: other, slug: "market-update" })).toBeNull();
    expect(await t.query(api.blog.listPublished, { organizationId: other })).toEqual([]);
    await expect(t.query(api.blog.list, FIRST)).rejects.toThrow();
    await expect(t.query(api.blog.get, { id })).rejects.toThrow();
    await expect(t.mutation(api.blog.unpublish, { id })).rejects.toThrow();
    expect(await t.query(api.blog.getBySlug, { organizationId: org, slug: "market-update" })).not.toBeNull();
    expect((await row(id)).isPublished).toBe(true);
  });

  it("the list comes a page at a time, newest first, and never more than 20", async () => {
    const { t, org, admin } = await setup();
    await t.run(async (ctx) => {
      for (let at = 0; at < 25; at++) await ctx.db.insert("blogPosts", { organizationId: org, title: `Post ${at}`, slug: `post-${at}`, content: "x", isPublished: false, createdAt: at });
    });
    const first = await admin.query(api.blog.list, FIRST);
    expect(first.page.map((post) => post.title)).toEqual(Array.from({ length: 20 }, (_, at) => `Post ${24 - at}`));
    const rest = await admin.query(api.blog.list, { paginationOpts: { numItems: 20, cursor: first.continueCursor } });
    expect(rest.page).toHaveLength(5);
    expect(rest.isDone).toBe(true);
    for (const numItems of [0, 21, 1.5]) {
      expect(await told(admin.query(api.blog.list, { paginationOpts: { numItems, cursor: null } }))).toBe("Ask for 1 to 20 posts at a time.");
    }
  });

  it("the public list has every published post however many drafts came after, by the day it went up, and at most 50", async () => {
    const { t, org, old } = await setup();
    const titles = async () => (await t.query(api.blog.listPublished, { organizationId: org })).map((post) => post.title);
    await old({ title: "Up", slug: "up", isPublished: true, publishedAt: 10 });
    for (let at = 0; at < 50; at++) await old({ title: `Draft ${at}`, slug: `draft-${at}` });
    expect(await titles()).toEqual(["Up"]);
    // One written first and published last is the newest; one from before dates were kept is the oldest.
    await old({ title: "No date", slug: "no-date", isPublished: true });
    await old({ title: "Earlier", slug: "earlier", isPublished: true, publishedAt: 5 });
    await old({ title: "Taken off", slug: "off", publishedAt: 20 });
    expect(await titles()).toEqual(["Up", "Earlier", "No date"]);
    for (let at = 0; at < 50; at++) await old({ title: `New ${at}`, slug: `new-${at}`, isPublished: true, publishedAt: 100 + at });
    expect(await titles()).toEqual(Array.from({ length: 50 }, (_, at) => `New ${49 - at}`));
  });

  it("the short line never ends inside a character or a half-written one", async () => {
    const { t, org, old } = await setup();
    const line = async (slug: string, content: string) => {
      await old({ slug, content, isPublished: true, publishedAt: 1 });
      return (await t.query(api.blog.listPublished, { organizationId: org })).find((post) => post.slug === slug)?.excerpt;
    };
    // The first 5,000 characters are read: what is cut there is left out whole.
    const upTo = (length: number) => `<p>Pat${"<b></b>".repeat(710)}`.padEnd(length, " ");
    expect(await line("entity", `${upTo(4_997)}&amp; Co</p>`)).toBe("Pat");
    expect(await line("face", `${upTo(4_999)}${String.fromCodePoint(0x1f600)} hi</p>`)).toBe("Pat");
    expect(await line("whole", `${upTo(4_995)}&amp; Co</p>`)).toBe("Pat &");
  });
});

it("the short line on the public list reads as words", () => {
  expect(plainWords("<h2>One</h2>\n<p>Two &amp;amp; <b>th</b>ree</p><ul><li>a</li><li>b</li></ul><p>c<br />d &lt;b&gt;</p><p cut")).toBe("One Two &amp; three a b c d <b>");
});
