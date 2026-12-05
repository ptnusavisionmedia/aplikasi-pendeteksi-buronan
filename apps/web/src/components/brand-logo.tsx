import Image from "next/image";

const SIZE_PX: Record<"sm" | "md", number> = {
  sm: 32,
  md: 36,
};

/** App-wide brand mark: shield+CCTV logo next to the "Sigap Buronan" wordmark. */
export function BrandLogo({ size = "md" }: { size?: "sm" | "md" }) {
  const px = SIZE_PX[size];
  return (
    <div className="flex items-center gap-2.5">
      <Image src="/logo.png" alt="Sigap Buronan" width={px} height={px} priority className="shrink-0" />
      <span className={size === "sm" ? "font-extrabold text-[15px] tracking-tight" : "font-extrabold text-[17px] tracking-tight"}>
        Sigap Buronan
      </span>
    </div>
  );
}
