import { useId, type CSSProperties, type ReactNode } from 'react';

const PALETTES: readonly [string, string, string, string][] = [
  ['#1c524b', '#a5bf74', '#172f2c', '#f8dc9b'], // 0: goblin_glade
  ['#21386a', '#82dbec', '#182647', '#caf7ff'], // 1: crystal_cavern
  ['#8c483a', '#ebaa62', '#492c30', '#ffe6a9'], // 2: desert_ruins
  ['#164758', '#75b6b6', '#182f43', '#ffe4a9'], // 3: abyss_archipelago
  ['#294a31', '#b2ba63', '#182e2b', '#e1ef9c'], // 4: toxic_jungle
  ['#3c5471', '#a6c8d8', '#233951', '#edf6ff'], // 5: snowy_peaks
];

const CHAPTER_SCENE_INDEX: Record<string, number> = {
  goblin_glade: 0,
  crystal_cavern: 1,
  desert_ruins: 2,
  abyss_archipelago: 3,
  toxic_jungle: 4,
  snowy_peaks: 5,
};

function Pine({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      d="M0 0 8 15 5 14 13 26 8 24 17 37 3 33 2 42h-4l1-9-14 5 8-13-6 2 9-12-5 2Z"
      fill="var(--deep)"
      stroke="var(--light)"
      strokeWidth=".7"
    />
  );
}

const SCENES: readonly ReactNode[] = [
  <>
    <path d="M0 140Q67 103 118 134T214 123Q277 79 335 115T420 111V190H0Z" fill="#486342" />
    <path d="M0 168Q82 151 125 160t100-7q54-27 111-22l84 16v43H0Z" fill="#243f33" />
    <path d="M138 190q28-20 78-21t87-29q-10 24-58 35t-48 15" fill="#ab9b5d" />
    {[31, 69, 104, 185, 322, 358, 391, 417].map((x, i) => (
      <Pine
        key={x}
        x={x}
        y={[89, 100, 82, 110, 105, 89, 66, 96][i]!}
        s={[1.9, 1.35, 1.5, 0.66, 0.9, 1.05, 1.85, 1.7][i]!}
      />
    ))}
    <path
      d="m245 140 5-27 24-8 20 10 3 23m-50-22 18-18 30 15m-36 21 3-12 11-1 4 12m31 0 7-19 23-1 12 24m-41-21 18-13 22 10"
      fill="#906746"
      stroke="#e2b481"
      strokeWidth="1.3"
    />
    <path
      d="M227 141q25-8 43-5m26 10 16-7 24 2m-82 8 26-4"
      stroke="#b4af74"
      fill="none"
    />
  </>,
  <>
    <path
      d="m0 0 92 0 42 48 15-11 54 49 51-64 33 11 33-33h100v144l-36-34-62-8-32-13-47 26-55-14-60 26L0 159Z"
      fill="#17243f"
      stroke="#687baa"
    />
    <path d="m0 162 66-22 47 10 77-32 52 19 40-11 44 14 94-18v68H0Z" fill="#1b2b4b" />
    {[
      [152, 107, 0.65],
      [199, 109, 1],
      [242, 124, 0.78],
      [292, 52, 1.45],
      [345, 96, 1.05],
      [388, 76, 1.22],
    ].map(([x, y, s]) => (
      <g
        key={x}
        transform={`translate(${x} ${y}) scale(${s})`}
        stroke="#b6f2fa"
        strokeWidth=".9"
      >
        <path d="m-13 35-1-44L2-30l15 13 7 47-22 14Z" fill="#447ebe" />
        <path d="m2-30-1 25 14 5 2-17m-31 8 15 4L2 44m-1-49 14 5 9 30-22 14" fill="#6bceeb" />
        <path d="m0 11 4 22 7-16-4-15Z" fill="#b4f9f2" opacity=".8" />
      </g>
    ))}
    <path
      d="M37 183q72-27 113-16t87-3l72-18m-69 36 38-11 63 1 46-12"
      fill="none"
      stroke="#79c3e8"
      opacity=".6"
    />
  </>,
  <>
    <path d="M0 136q94-52 182-28t154-3q49-14 84-2v87H0Z" fill="#ad6447" />
    <path d="M0 173q98-55 174-29t168-15q49-28 78-8v69H0Z" fill="#cc8553" />
    <path
      d="m204 142 5-57 23-7 11 8 1 39 69-15V57l16-7 10 7v46l40-7 1-29 12-11 15 6 1 70-165 35Z"
      fill="#764537"
      stroke="#ffc786"
      strokeWidth="1.2"
    />
    <path
      d="m230 86 1 62m99-92-1 58m62-48-2 71M245 139l76-22 72-14m-99 43 29-9m21 7 32-9"
      fill="none"
      stroke="#eea467"
    />
    <path d="m264 137 1-25 10-12 9 4-1 29m55-13v-15l10-10 8 2v19" fill="#3d2c34" />
    <path
      d="M21 178q57-22 106-25t78 6m-35 17q39 9 95-6m-33 19q71-10 112-26t76-11"
      fill="none"
      stroke="#edb178"
    />
  </>,
  <>
    <path d="M0 102q69 11 141-3t150 5q53 13 129-6v92H0Z" fill="#326879" />
    <path d="M0 131q26 8 59 0t68 1q56 14 95-5t91 1q65 13 107-3v65H0Z" fill="#275363" />
    <path
      d="m142 132 25-15 11-43 23-9 14 17 1 30 22 10-33 16Zm108 11 32-13 18-34 11-58 20-12 24 18 7 53 20 39 35 14-62 13Z"
      fill="#283d49"
      stroke="#b8b7a2"
    />
    <path
      d="m286 142 27-44 9-52 10-14 1 53 18 63m-179-22 18-23 15-23 3 35 16 12"
      fill="none"
      stroke="#719a95"
      strokeWidth="2"
    />
    <path
      d="m301 160 31-2-6-6m-86 24 45-9 15 2m-139-11-35 1-19-4-46 5m52 12-19 4-43-5m162-29-50 5-14-4m227 34 46-8"
      fill="none"
      stroke="#9ed6c9"
      strokeWidth="1.2"
    />
    <path d="M369 106 367 88l-9 15Zm-14 2 25-1-6 5h-14Z" fill="#f3d29d" />
  </>,
  <>
    <path d="M0 61q63 23 75 75t78 13q70-46 139-33t128-18v92H0Z" fill="#466044" />
    <path d="M0 145q97 26 162-11t145 9q53 25 113-4v51H0Z" fill="#263e35" />
    <path d="M159 190q5-18 58-21t69-15q5 17-40 25l-12 11" fill="#73975c" />
    <path
      d="M420 13q-28 18-75 16-54-4-76 40 28-24 57-16-2 62-69 108 23-3 38-16 23-6 40-27l-3 47 49-10-8-40q-8-53 47-65Z"
      fill="#28372d"
      stroke="#9a9e68"
    />
    <path
      d="M363 155q-13-32-9-63-34 46-55 47m46-2q-3-24 7-46m-55-27q21-15 50-8-1-20 14-29m23 45q-11 40 14 61"
      fill="none"
      stroke="#727e51"
      strokeWidth="1.8"
    />
    <path
      d="M302 117q-35 10-42-18l9-10 8 14 5-10 12 5q-4-17 7-23l11 1-2 12 15-5-5 19Z"
      fill="#a46a58"
      stroke="#e8c282"
      strokeWidth="1.4"
    />
    {[69, 111, 206, 245, 397].map((x, i) => (
      <g
        key={x}
        transform={`translate(${x} ${[159, 174, 159, 148, 158][i]}) scale(${i % 2 ? 0.8 : 1.1})`}
      >
        <path
          d="M0 13Q3-6-12-18 4-17 6 3q9-19 21-17Q22 0 6 5L3 13Z"
          fill="#667c47"
          stroke="#aabb72"
          strokeWidth=".8"
        />
        <circle cx="12" cy="-17" r="1.4" fill="#f4e6a6" />
      </g>
    ))}
  </>,
  <>
    <path
      d="m0 140 98-80 49 42 59-67 42 40 66-58 106 107v66H0Z"
      fill="#587a98"
      stroke="#ced8e1"
    />
    <path
      d="m166 80 40-45 45 44-35-11-9 5-13-14Zm87-8 61-55 77 80-47-24-14 3-15-25-13 11-12-3ZM55 96l43-36 34 29-29-10-13 8-9-2Z"
      fill="#dce7eb"
    />
    <path
      d="M0 133q74-19 161 1 55 13 115-8t144 16v48H0Z"
      fill="#8ba9bb"
      stroke="#deebeb"
    />
    <path d="M0 165q55-24 127-10t139 4q61-24 154-2v33H0Z" fill="#517891" />
    {[28, 110, 171, 288, 357, 399].map((x, i) => (
      <Pine
        key={x}
        x={x}
        y={[109, 122, 139, 116, 107, 119][i]!}
        s={[1.4, 0.9, 0.8, 1, 1.1, 1.4][i]!}
      />
    ))}
    <path
      d="M23 176q85-13 146-3t141-8q43-10 97-5m-153 24 63-6 47 2"
      fill="none"
      stroke="#cadae5"
    />
  </>,
];

const WORLD_IMAGES: Record<string, string> = {
  goblin_glade: '/assets/worlds/world-goblin_glade.webp',
  crystal_cavern: '/assets/worlds/world-crystal_cavern.webp',
  desert_ruins: '/assets/worlds/world-desert_ruins.webp',
  abyss_archipelago: '/assets/worlds/world-abyss_archipelago.webp',
  toxic_jungle: '/assets/worlds/world-toxic_jungle.webp',
  snowy_peaks: '/assets/worlds/world-snowy_peaks.webp',
};

/** Illustrated landscape backdrop for each PvE campaign chapter. */
export function WorldArt({
  chapterId,
  className = '',
}: {
  chapterId: string;
  className?: string;
}) {
  const id = useId();
  const imageSrc = WORLD_IMAGES[chapterId];
  if (imageSrc) {
    return (
      <img
        src={imageSrc}
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
        className={`${className} object-cover`}
      />
    );
  }
  const idx = CHAPTER_SCENE_INDEX[chapterId] ?? 0;
  const [sky, light, deep, sun] = PALETTES[idx] ?? PALETTES[0]!;

  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 420 190"
      preserveAspectRatio="xMidYMid slice"
      style={{ '--deep': deep, '--light': light } as CSSProperties}
    >
      <defs>
        <linearGradient id={`${id}-sky`} x2="0" y2="1">
          <stop stopColor={sky} />
          <stop offset="1" stopColor={light} />
        </linearGradient>
        <pattern id={`${id}-ink`} width="6" height="8" patternUnits="userSpaceOnUse">
          <path d="m1 2 2-1m2 5-3 1" stroke={deep} strokeWidth=".55" opacity=".42" />
          <path d="M4 3h1M0 6h1" stroke={sun} strokeWidth=".45" opacity=".52" />
        </pattern>
      </defs>
      <rect width="420" height="190" fill={`url(#${id}-sky)`} />
      <circle cx="295" cy="63" r="40" fill={sun} opacity=".86" />
      <circle cx="295" cy="63" r="45" fill="none" stroke={sun} opacity=".4" />
      <path
        d="M0 119 34 99 69 102l46-24 48 23 50-28 48 25 38-18 50 24 27-16 44 19v49H0Z"
        fill={deep}
        opacity=".36"
      />
      <path
        d="M0 54q49-10 91-2t88-5m-133 14 38-2 55 4m183-21 51-3 47 3M59 91l35-4 42 5"
        fill="none"
        stroke={sun}
        opacity=".45"
      />
      {SCENES[idx]}
      <rect width="420" height="190" fill={`url(#${id}-ink)`} />
    </svg>
  );
}
