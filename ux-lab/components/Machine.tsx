// Side elevations. Fixed supports in slate, contact surfaces in the active accent.
const drawings: Record<string, [string, string, string]> = {
  leg_press_mid: [
    'M39 131L84 85H120L146 131M88 85L69 39M115 96L181 45M149 107L206 63M180 31L211 71',
    'M64 37L85 86H118M180 31L211 71',
    'M127 76L166 46m-16-1l16 1-3 15',
  ],
  horizontal_chest_press: [
    'M70 131V24H101L146 71M70 96H125L134 131M101 24L168 60',
    'M81 43V91H122M146 65V79M168 54V68',
    'M137 92H197m-10-10l10 10-10 10',
  ],
  incline_chest_press: [
    'M60 131L105 84L70 34M99 88H144L151 131M63 131L139 42M77 131L163 47',
    'M65 36L99 89H140M135 37L145 47M159 42L169 52',
    'M154 82L199 37m-15 0h15v15',
  ],
  lat_machine: [
    'M175 131V15H154L92 32M154 15L65 23M175 102H98V131M169 60L128 75',
    'M88 101H133M115 75H136M61 23H78M89 32H106',
    'M77 46L92 81m-15-6l15 6 6-14',
  ],
  chest_supported_machine_row: [
    'M75 131V98H110M74 111H171L193 131M163 111L177 39M166 64H128M171 111L153 48M171 111L194 58',
    'M69 94H106M123 49L128 76M150 45L155 58M192 52L195 66',
    'M173 83H109m11-10l-11 10 11 10',
  ],
  seated_leg_curl: [
    'M85 131V97H137L171 126M85 98L64 36M136 96L182 84M137 96L120 73',
    'M66 33L85 93H131M109 73H127M181 84h4',
    'M200 84Q198 122 163 124m11-11l-11 11 13 7',
  ],
};
export function Machine({ id }: { id: string }) {
  const paths = drawings[id];
  if (!paths) return null;
  return (
    <svg
      viewBox="0 0 260 155"
      className="machine"
      aria-hidden="true"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M22 135H238" stroke="#424751" strokeWidth="2" />
      <path d={paths[0]} stroke="#939ba7" strokeWidth="6" />
      <path d={paths[1]} stroke="var(--action)" strokeWidth="11" />
      <path d={paths[2]} stroke="white" strokeWidth="2.5" />
    </svg>
  );
}
