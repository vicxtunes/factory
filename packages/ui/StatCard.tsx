// Value leads (big + bold), label sits underneath it, icon is large and
// unboxed on the right — replaced a small boxed icon on top with the
// value/label last and small.
export function StatCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
}) {
  return (
    // On a phone two sit side by side: smaller number and icon, and the label may take two lines rather than be cut.
    <div className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-surface p-3.5 shadow-theme-xs sm:gap-3 sm:p-5">
      <div className="min-w-0">
        <p className="text-2xl leading-tight font-extrabold whitespace-nowrap tnum sm:text-3xl lg:text-4xl">{value}</p>
        <p className="mt-1 line-clamp-2 text-xs leading-snug text-muted sm:text-sm">{label}</p>
      </div>
      <div className="shrink-0 self-start text-gray-400 sm:self-center dark:text-gray-500 [&_svg]:size-5 sm:[&_svg]:size-9">{icon}</div>
    </div>
  );
}
