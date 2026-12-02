/** Re-mounts on every navigation, so each page eases in like a native screen push. */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return <div className="animate-page-in">{children}</div>;
}
