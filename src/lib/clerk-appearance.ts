/**
 * How the Clerk sign-in and sign-up forms look: paper fields with the darker input edge, a forest primary button and a
 * gold focus ring, in the brand's type. Only the look: the flow, its routes and redirects are set on each page.
 *
 * Clerk works out its own shades from these colours, so it needs real colour values rather than the CSS variables;
 * each one is the token of the same name in src/app/globals.css (and DESIGN.md), and changes with it.
 */
export const AUTH_APPEARANCE = {
  variables: {
    colorPrimary: "#123f35", // primary / forest
    colorPrimaryForeground: "#f6f0e2", // primary-foreground
    colorBackground: "#fffdf8", // card / paper
    colorInput: "#fffdf8", // paper
    colorInputForeground: "#1b2a25", // foreground
    colorForeground: "#1b2a25", // foreground
    colorMutedForeground: "#5a655c", // muted-foreground
    colorNeutral: "#1b2a25", // foreground: borders and hovers are shades of the ink, never grey
    colorBorder: "#e6dfcf", // border / sand
    colorRing: "#a67c2e", // ring / gold
    colorShadow: "#1b2a25", // foreground
    colorDanger: "#a8362f", // destructive
    colorSuccess: "#2a6b47", // success
    colorWarning: "#85600f", // warning
    borderRadius: "0.375rem",
    fontFamily: "var(--font-inter), sans-serif",
    fontFamilyButtons: "var(--font-inter), sans-serif",
  },
  elements: {
    rootBox: "w-full max-w-[25rem]",
    cardBox: "w-full rounded-xl! shadow-soft! ring-1 ring-foreground/[0.07]",
    headerTitle: "font-display! text-[1.75rem]! leading-tight! font-normal! tracking-[-0.01em]! text-foreground!",
    headerSubtitle: "text-muted-foreground",
    formFieldLabel: "font-medium text-foreground",
    formFieldInput:
      // No grey example text in the box (it reads as something already typed): the label above says what goes there.
      "min-h-11 border! border-input! bg-paper! shadow-none! transition-[border-color,box-shadow] placeholder:text-transparent! focus:border-ring! focus:shadow-[0_0_0_3px_rgb(166_124_46/0.18)]!",
    formButtonPrimary:
      "min-h-11 bg-primary! text-primary-foreground! shadow-none! hover:bg-forest-soft! focus-visible:outline-2! focus-visible:outline-offset-3! focus-visible:outline-ring!",
    // The phone box is a country picker and a field in one: the edge goes round both, not round the field alone.
    phoneInputBox:
      "border! border-input! bg-paper! shadow-none! focus-within:border-ring! focus-within:shadow-[0_0_0_3px_rgb(166_124_46/0.18)]! [&_input]:border-0! [&_input]:shadow-none!",
    // Like the outline buttons: paper with a sand edge that warms to gold, no shadow.
    socialButtonsBlockButton: "min-h-11 border! border-sand! bg-paper! shadow-none! hover:border-gold! hover:bg-accent!",
    // Clerk greys these words to 4.34:1 on paper; full ink passes.
    socialButtonsBlockButtonText: "text-foreground!",
    // The phone box's country picker has no focus mark of its own.
    selectButton: "focus-visible:outline-2! focus-visible:outline-offset-2! focus-visible:outline-ring!",
    dividerLine: "bg-sand!",
    footer: "bg-surface-container-low",
    // Clerk draws these links at 16–18px tall; a finger needs 44 (found at 390 wide).
    // The words stay on their sentence's line; the 44px target is an invisible layer around them.
    footerActionLink: "relative! font-medium text-primary! underline-offset-4 hover:underline after:absolute! after:-inset-x-2! after:-inset-y-3.5!",
    formFieldAction: "relative! text-primary! after:absolute! after:-inset-x-2! after:-inset-y-3.5!",
    formFieldInputShowPasswordButton: "min-h-11! min-w-11!",
    identityPreviewEditButton: "text-primary!",
  },
};
