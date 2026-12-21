interface LogoProps {
  size?: "sm" | "md" | "lg";
  showText?: boolean;
  variant?: "default" | "light";
}

export function Logo({ size = "md", showText = true, variant = "default" }: LogoProps) {
  const sizeMap = {
    sm: { icon: "w-5 h-5", text: "text-sm" },
    md: { icon: "w-6 h-6", text: "text-[16px]" },
    lg: { icon: "w-8 h-8", text: "text-lg" },
  };

  const dimensions = sizeMap[size];
  const colorClass = variant === "light" ? "text-white" : "text-foreground";

  return (
    <div className={`flex items-center gap-2.5 ${colorClass}`}>
      {/* Flat single-color geometric "F." mark — sliced horizontal planes with accent dot */}
      <svg
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${dimensions.icon} flex-shrink-0`}
        aria-hidden="true"
      >
        <path d="M4 3.5H24L20.4 9.2H4V3.5Z" fill="currentColor" />
        <path d="M4 11.6H9.6V24.5H4V11.6Z" fill="currentColor" />
        <path d="M11.3 11.6H20L16.8 16.9H11.3V11.6Z" fill="currentColor" />
        <circle cx="17.6" cy="21.4" r="3.1" fill="currentColor" fillOpacity="0.9" />
      </svg>

      {showText && (
        <span className={`font-semibold tracking-[-0.03em] leading-none ${dimensions.text}`}>
          FoundersIntel
        </span>
      )}
    </div>
  );
}
