# Testing Standards

## Tools

| Tool | Purpose | Directory |
|------|---------|-----------|
| vitest | Unit tests, Convex function tests | `test/unit/`, `convex/__tests__/` |
| @testing-library/react | Component tests | `src/**/*.test.tsx` |
| convex-test | Convex query/mutation integration tests | `convex/__tests__/` |
| Playwright | End-to-end browser tests | `e2e/` |

## Running Tests

```bash
pnpm test           # Run all vitest tests once
pnpm test:watch     # Run vitest in watch mode
pnpm test:unit      # Run only unit tests
pnpm test:convex    # Run only Convex function tests
pnpm test:e2e       # Run Playwright E2E tests (requires dev server)
pnpm test:ci        # Full CI suite: lint + type check + vitest
```

## Rules

1. **Every Convex mutation/query must have a test.** If you add a new function to a Convex module, add a corresponding test in `convex/__tests__/<module>.test.ts`.

2. **Every test file must include a multi-tenant isolation test.** Verify that Org A cannot read, update, or delete Org B's data. This is the single most important category of test in the platform.

3. **Use convex-test for Convex function tests.** Create test instances with `createTestConvex()` from `convex/__tests__/helpers.ts`. Use `withIdentity()` to simulate authenticated users in different orgs.

4. **Use vitest + React Testing Library for component tests.** Place component tests alongside the component or in `test/unit/`.

5. **Use Playwright for E2E tests.** These live in `e2e/` and test full user flows in the browser. E2E tests are skipped in CI until auth mocking is configured.

6. **Test naming convention:** Use `describe("module:function", () => { ... })` to group tests by module and function.

7. **Fixtures and mocks:**
   - Shared test data lives in `test/fixtures/` (organizations, contacts, listings).
   - External API mocks live in `test/mocks/` (Resend, Twilio, Stripe, Clerk, MLS).
   - Use factory functions (`createTestOrg`, `createTestContact`) from helpers for dynamic test data.

8. **Do not test implementation details.** Test observable behavior: what a function returns, what it inserts into the database, what errors it throws. Do not assert on internal variable names or call order.

9. **Keep tests fast.** Each convex-test instance creates an in-memory database. Avoid unnecessary setup. Create only the data your test needs.

10. **Mock external APIs.** Never make real HTTP calls to Stripe, Resend, Twilio, or MLS APIs in tests. Use the mock factories in `test/mocks/`.
