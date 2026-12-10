import Link from "next/link";

/** Three roster cells, one highlighted. */
export function LogoMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="1" y="1" width="22" height="22" rx="5" fill="#1f2a44" />
      <rect x="5" y="6" width="6" height="5" rx="1.2" fill="#e9edf7" />
      <rect x="13" y="6" width="6" height="5" rx="1.2" fill="#e9edf7" />
      <rect x="5" y="13" width="6" height="5" rx="1.2" fill="#e9edf7" />
      <rect x="12.4" y="12.2" width="7" height="5.6" rx="1.2" fill="#ffd23f" transform="rotate(-8 16 15)" />
    </svg>
  );
}

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2 font-bold tracking-tight" aria-label="ShiftBoard home">
      <LogoMark />
      <span className="text-[15px]">ShiftBoard</span>
    </Link>
  );
}
