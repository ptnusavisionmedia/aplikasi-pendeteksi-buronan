import { BrandLogo } from "@/components/brand-logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-[400px]">
        <div className="mb-8 flex justify-center">
          <BrandLogo />
        </div>
        <div className="bento-cell shadow-card">{children}</div>
      </div>
    </div>
  );
}
