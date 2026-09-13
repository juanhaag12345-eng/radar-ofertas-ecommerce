const ICON_PATHS = {
  alimentos: (
    <>
      <path d="M7 3v7a2 2 0 0 0 2 2v9" />
      <path d="M7 3v7M10 3v7" />
      <path d="M17 3c-1.7 0-3 2-3 5s1.3 5 3 5v8" />
    </>
  ),
  hortifruti: (
    <>
      <path d="M12 21c-4-1-7-4.5-7-9 0-3.5 2-6 4.5-7.5C11 3 12 2 12 2s1 1 2.5 2.5C17 6 19 8.5 19 12c0 4.5-3 8-7 9z" />
      <path d="M12 12c0-3 1.5-5 3-6" />
    </>
  ),
  bebidas: (
    <>
      <path d="M7 3h10l-1.2 15a2 2 0 0 1-2 1.8H10.2a2 2 0 0 1-2-1.8L7 3z" />
      <path d="M6 3h12" />
      <path d="M8.5 9h7" />
    </>
  ),
  temperos: (
    <>
      <path d="M9 2h6l1 4H8l1-4z" />
      <path d="M8 6h8l1.2 12.5a2 2 0 0 1-2 2.5H8.8a2 2 0 0 1-2-2.5L8 6z" />
      <path d="M9.5 11h5M9.5 15h5" />
    </>
  ),
  limpeza: (
    <>
      <path d="M9 2h4l.5 3h-5L9 2z" />
      <path d="M8.5 5h5l1.5 3-2 1.5v9a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-9L7 8l1.5-3z" />
    </>
  ),
  higiene: (
    <>
      <path d="M12 2s5 5.5 5 10a5 5 0 0 1-10 0c0-4.5 5-10 5-10z" />
    </>
  ),
  bebe: (
    <>
      <rect x="7" y="6" width="10" height="15" rx="3" />
      <path d="M9 6V4a3 3 0 0 1 6 0v2" />
      <path d="M9 12h6" />
    </>
  ),
  pet: (
    <>
      <circle cx="7" cy="9" r="2" />
      <circle cx="12" cy="6" r="2" />
      <circle cx="17" cy="9" r="2" />
      <path d="M12 22c-3 0-5.5-1.8-5.5-4.3 0-2 1.8-3.2 2.8-4.8.8-1.3 1.4-2.4 2.7-2.4s1.9 1.1 2.7 2.4c1 1.6 2.8 2.8 2.8 4.8 0 2.5-2.5 4.3-5.5 4.3z" />
    </>
  ),
  casa: (
    <>
      <path d="M4 11.5 12 4l8 7.5" />
      <path d="M6 10v9a1 1 0 0 0 1 1h4v-6h2v6h4a1 1 0 0 0 1-1v-9" />
    </>
  ),
  congelados: (
    <>
      <path d="M12 3v18M4.5 6.5l15 11M19.5 6.5l-15 11" />
      <path d="M12 3l-1.5 2M12 3l1.5 2M12 21l-1.5-2M12 21l1.5-2" />
    </>
  ),
  padaria: (
    <>
      <path d="M12 3c1.5 0 2.5 1.5 2 3-1 0-2 1-2 2 0-1-1-2-2-2-.5-1.5.5-3 2-3z" />
      <path d="M5 10.5C5 8 8.5 7 12 7s7 1 7 3.5c0 1-.6 1.7-1.5 2.1.9.5 1.5 1.3 1.5 2.4 0 2.5-3.5 4-7 4s-7-1.5-7-4c0-1.1.6-1.9 1.5-2.4-.9-.4-1.5-1.1-1.5-2.1z" />
    </>
  ),
  outros: (
    <>
      <path d="M3 12 12 3l9 9-9 9-9-9z" />
      <circle cx="12" cy="12" r="1.6" />
    </>
  ),
};

export const CATEGORY_ICONS = [
  { key: 'alimentos', label: 'Alimentos' },
  { key: 'hortifruti', label: 'Hortifruti' },
  { key: 'bebidas', label: 'Bebidas' },
  { key: 'temperos', label: 'Óleos e temperos' },
  { key: 'padaria', label: 'Padaria' },
  { key: 'congelados', label: 'Congelados' },
  { key: 'limpeza', label: 'Limpeza' },
  { key: 'higiene', label: 'Higiene e beleza' },
  { key: 'bebe', label: 'Bebês' },
  { key: 'pet', label: 'Pet' },
  { key: 'casa', label: 'Casa' },
  { key: 'outros', label: 'Outros' },
];

export default function CategoryIcon({ icone, size = 24 }) {
  const path = ICON_PATHS[icone] || ICON_PATHS.outros;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {path}
    </svg>
  );
}
