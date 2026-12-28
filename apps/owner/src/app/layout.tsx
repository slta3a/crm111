/**
 * Root layout — a pass-through. The redirect of `/` to `/ar` happens in
 * `src/middleware.ts`; `<html>`/`<body>` are owned by the `[locale]` layout so
 * `dir`/`lang` can follow the active locale.
 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return children;
}
