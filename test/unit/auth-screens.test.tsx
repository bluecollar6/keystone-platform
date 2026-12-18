import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SignInPage from "@/app/sign-in/[[...sign-in]]/page";
import SignUpPage from "@/app/sign-up/[[...sign-up]]/page";
import { PLATFORM_NAME } from "@/lib/constants";

/**
 * The sign-in and sign-up screens, newly dressed: what they do stays exactly as it was. The Clerk form gets the same
 * routes and redirects; the logo is the one link home; the only heading is Clerk's own; every ornament is hidden from
 * screen readers.
 */

const seen = vi.hoisted(() => ({ props: [] as Record<string, unknown>[] }));
vi.mock("@clerk/nextjs", () => ({
  SignIn: (props: Record<string, unknown>) => {
    seen.props.push({ form: "SignIn", ...props });
    return <h1>Sign in to Estate Vision</h1>;
  },
  SignUp: (props: Record<string, unknown>) => {
    seen.props.push({ form: "SignUp", ...props });
    return <h1>Create your account</h1>;
  },
}));
afterEach(() => {
  cleanup();
  seen.props = [];
});

const LINE = "A connected workspace for your relationships, transactions, and client experience.";

for (const [name, Page, form, routes] of [
  ["sign-in", SignInPage, "SignIn", { signUpUrl: "/sign-up", forceRedirectUrl: "/dashboard" }],
  ["sign-up", SignUpPage, "SignUp", { signInUrl: "/sign-in", forceRedirectUrl: "/dashboard/onboarding" }],
] as const) {
  it(`${name}: the Clerk form keeps its routes and redirects, restyled to the brand`, () => {
    render(<Page />);
    expect(seen.props).toHaveLength(1);
    const props = seen.props[0];
    expect(props).toMatchObject({ form, ...routes });
    // Nothing else about the flow is set here: only how it looks.
    expect(Object.keys(props).sort()).toEqual(["appearance", "form", ...Object.keys(routes)].sort());
    const appearance = props.appearance as { variables: Record<string, string>; elements: Record<string, string> };
    expect(appearance.variables).toMatchObject({ colorPrimary: "#123f35", colorBackground: "#fffdf8", colorInput: "#fffdf8", colorRing: "#a67c2e" });
    expect(appearance.elements.formFieldInput).toContain("border-input");
  });

  it(`${name}: one heading (Clerk's), the logo as the link home, the calm line, and ornament hidden`, () => {
    const { container } = render(<Page />);
    expect(screen.getAllByRole("heading").map((one) => one.textContent)).toEqual([form === "SignIn" ? "Sign in to Estate Vision" : "Create your account"]);
    expect(container.querySelector("main#main-content")).not.toBeNull();
    // The logo on the forest panel and, on a phone, on the short band: each a link home, never two read out at once.
    const home = screen.getAllByRole("link", { name: "Estate Vision home" });
    expect(home.length).toBeGreaterThanOrEqual(1);
    for (const link of home) expect(link).toHaveAttribute("href", "/");
    expect(screen.getByText(LINE)).toBeInTheDocument();
    // The engraved linework and the monogram watermark are there, and only for the eye.
    const engraved = container.querySelectorAll(".engraved");
    const watermark = container.querySelectorAll(".watermark");
    expect(engraved.length).toBeGreaterThanOrEqual(1);
    expect(watermark.length).toBeGreaterThanOrEqual(1);
    for (const ornament of [...engraved, ...watermark]) expect(ornament.closest("[aria-hidden='true']")).not.toBeNull();
  });
}

it("sign in and sign up: every logo link home is a 44px tap target (found at 390 wide: 35px)", () => {
  for (const Page of [SignInPage, SignUpPage]) {
    render(<Page />);
    const homes = screen.getAllByRole("link", { name: `${PLATFORM_NAME} home` });
    expect(homes.length).toBeGreaterThan(0);
    for (const one of homes) expect(one.className).toMatch(/\bmin-h-11\b/);
    cleanup();
  }
});
