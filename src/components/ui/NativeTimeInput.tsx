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
      className={`native-time-field tabular-nums disabled:opacity-45 ${className}`}
    />
  );
}
