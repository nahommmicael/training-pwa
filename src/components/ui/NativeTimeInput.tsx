interface Props {
  value: string;
  onChange: (value: string) => void;
  label: string;
  disabled?: boolean;
  className?: string;
}

export function NativeTimeInput({ value, onChange, label, disabled, className = '' }: Props) {
  return (
    <input
      type="time"
      aria-label={label}
      value={value}
      onChange={(event) => {
        if (event.target.value) onChange(event.target.value);
      }}
      disabled={disabled}
      className={`native-time-field w-full max-w-full min-w-0 box-border min-h-11 rounded-xl bg-black/35 border border-white/10 px-3 text-[16px] text-white tabular-nums disabled:opacity-45 ${className}`}
    />
  );
}
