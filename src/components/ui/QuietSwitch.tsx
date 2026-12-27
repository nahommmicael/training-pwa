interface Props {
  checked: boolean;
  onChange: () => void;
  label: string;
}

export function QuietSwitch({ checked, onChange, label }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className="shrink-0 w-14 min-h-11 flex justify-center items-center rounded-full active:opacity-80"
    >
      <span className="relative w-12 h-7 rounded-full p-[3px] transition-colors"
        style={{
          backgroundColor: checked ? 'rgba(var(--app-action-rgb), .66)' : 'rgba(255,255,255,.13)',
          boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.08)',
        }}>
        <span className="absolute left-[3px] top-[3px] w-[22px] h-[22px] rounded-full bg-white shadow-sm transition-transform motion-reduce:transition-none"
          style={{ transform: checked ? 'translateX(20px)' : 'translateX(0)' }} />
      </span>
    </button>
  );
}
