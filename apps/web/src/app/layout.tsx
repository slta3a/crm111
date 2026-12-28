/**
 * Root layout — pass-through. `/` → `/ar` redirect happens in middleware;
 * `<html>`/`<body>` are owned by the `[locale]` layout so `dir`/`lang` can
 * follow the active locale.
 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return children;
}
