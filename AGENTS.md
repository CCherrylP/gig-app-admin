<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Two things particular to this repo

**The look is the AdHoc app's, kept simple.** The colours and type in
`app/globals.css` and `app/layout.tsx` come from the mobile app (gig-app's
`constants/colors.ts` and `constants/typography.ts`): deep indigo, Nunito, white
pages with softly lifted cards, and the app's six pastels for section colours
(`components/dashboard/section-look.ts`). Change them there first and mirror
them here. The components in `components/ui/*` started as careerhop-admin's kit
and are no longer kept in step with it; style through the theme tokens rather
than editing the kit. Forms and dialogs use `components/dashboard/form.tsx`.

**The lib/ types are copies of gig-app-api's `src/contract/admin.ts`.** The
repos share no package. Changing a shape on one side means changing it on the
other, by hand, or the drift shows up as a runtime `undefined` rather than a
type error.
