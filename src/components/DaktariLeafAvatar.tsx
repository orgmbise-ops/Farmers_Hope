import React, { useEffect, useState } from 'react';

export type DaktariAvatarMode = 'resting' | 'listening' | 'generating' | 'speaking';

interface DaktariLeafAvatarProps {
  mode: DaktariAvatarMode;
  ariaLabel: string;
  onClick?: () => void;
}

const SPEECH_CADENCE: ReadonlyArray<0 | 1 | 2 | 3> = [1, 3, 2, 0, 2, 3, 1, 2, 3, 2, 1, 0];

export const DaktariLeafAvatar: React.FC<DaktariLeafAvatarProps> = ({
  mode,
  ariaLabel,
  onClick,
}) => {
  const [speechStep, setSpeechStep] = useState(0);

  useEffect(() => {
    if (mode !== 'speaking') {
      setSpeechStep(0);
      return;
    }
    const timer = window.setInterval(() => {
      setSpeechStep((prev) => (prev + 1) % SPEECH_CADENCE.length);
    }, 115);
    return () => window.clearInterval(timer);
  }, [mode]);

  const mouthFrame: 0 | 1 | 2 | 3 = mode === 'speaking' ? SPEECH_CADENCE[speechStep] : 0;

  const bodyAnimClass =
    mode === 'speaking'
      ? 'animate-daktari-speak-bob'
      : mode === 'generating'
        ? 'animate-daktari-think-nod'
        : mode === 'listening'
          ? 'animate-daktari-listen-nod'
          : 'animate-daktari-rest-nod';

  const leftHandAnimClass =
    mode === 'speaking'
      ? 'animate-daktari-hand-left-speak'
      : mode === 'generating'
        ? 'animate-daktari-hand-left-think'
        : mode === 'listening'
          ? 'animate-daktari-hand-left-listen'
          : 'animate-daktari-hand-left-rest';

  const rightHandAnimClass =
    mode === 'speaking'
      ? 'animate-daktari-hand-right-speak'
      : mode === 'generating'
        ? 'animate-daktari-hand-right-think'
        : 'animate-daktari-hand-right-rest';

  const browOffsetY = mode === 'listening' ? -2.2 : mode === 'generating' ? 1.2 : mode === 'speaking' ? -1 : 0;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className="group relative flex h-56 w-56 sm:h-60 sm:w-60 items-center justify-center rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-[#82C841]/70"
    >
      {/* Expanding Acoustic Ripple Rings */}
      <span
        className={`pointer-events-none absolute h-48 w-48 sm:h-52 sm:w-52 rounded-full border-2 border-[#82C841]/60 transition-opacity ${
          mode === 'listening' || mode === 'speaking' ? 'animate-orb-ripple opacity-100' : 'opacity-0'
        }`}
      />
      <span
        className={`pointer-events-none absolute h-48 w-48 sm:h-52 sm:w-52 rounded-full border border-[#A5E663]/50 transition-opacity ${
          mode === 'listening' || mode === 'speaking' ? 'animate-orb-ripple-delayed opacity-100' : 'opacity-0'
        }`}
      />

      {/* Soft Luminous Botanical Halo */}
      <span
        className={`pointer-events-none absolute inset-3 rounded-full blur-2xl transition-all duration-500 ${
          mode === 'listening'
            ? 'scale-115 bg-[#82C841]/55 opacity-100'
            : mode === 'speaking'
              ? 'scale-110 bg-[#A5E663]/55 opacity-100'
              : mode === 'generating'
                ? 'scale-105 bg-[#FACC15]/30 opacity-95'
                : 'scale-95 bg-[#82C841]/38 opacity-85 group-hover:scale-105'
        }`}
      />

      {/* Generating / Analyzing Subtle Orbital Ring */}
      {mode === 'generating' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-2.5 rounded-full animate-daktari-orbit"
          style={{
            background:
              'conic-gradient(from 0deg, rgba(165,230,99,0.95) 0deg, rgba(253,224,71,0.85) 85deg, rgba(165,230,99,0) 150deg, rgba(165,230,99,0) 360deg)',
            mask: 'radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px))',
            WebkitMask: 'radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px))',
          }}
        />
      )}

      {/* Main Circular Leaf Doctor Emblem */}
      <svg
        viewBox="0 0 240 240"
        className={`relative h-48 w-48 sm:h-52 sm:w-52 drop-shadow-[0_18px_36px_rgba(36,55,27,0.28)] transition-transform duration-300 ${
          mode === 'listening'
            ? 'scale-[1.04]'
            : mode === 'speaking'
              ? 'scale-[1.03]'
              : 'group-hover:scale-[1.02]'
        }`}
        role="img"
        aria-hidden="true"
      >
        <defs>
          <clipPath id="daktariEmblemClip">
            <circle cx="120" cy="120" r="106" />
          </clipPath>

          <radialGradient id="emblemBgGrad" cx="46%" cy="38%" r="65%">
            <stop offset="0%" stopColor="#86B16E" />
            <stop offset="58%" stopColor="#5D844B" />
            <stop offset="100%" stopColor="#415F35" />
          </radialGradient>

          <linearGradient id="emblemRimGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#D9F99D" />
            <stop offset="50%" stopColor="#82C841" />
            <stop offset="100%" stopColor="#BEF264" />
          </linearGradient>

          <radialGradient id="leafBodyGrad" cx="38%" cy="34%" r="72%">
            <stop offset="0%" stopColor="#B8F05C" />
            <stop offset="38%" stopColor="#77BC31" />
            <stop offset="78%" stopColor="#4F8D1E" />
            <stop offset="100%" stopColor="#356614" />
          </radialGradient>

          <linearGradient id="leafArmGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#9EE04B" />
            <stop offset="60%" stopColor="#65A826" />
            <stop offset="100%" stopColor="#427618" />
          </linearGradient>

          <radialGradient id="hatDomeGrad" cx="38%" cy="28%" r="70%">
            <stop offset="0%" stopColor="#DFBE92" />
            <stop offset="55%" stopColor="#B78F5E" />
            <stop offset="100%" stopColor="#846038" />
          </radialGradient>

          <linearGradient id="hatBrimGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#9A7247" />
            <stop offset="50%" stopColor="#D4B082" />
            <stop offset="100%" stopColor="#8A633A" />
          </linearGradient>

          <radialGradient id="cheekBlushGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#F58D6B" stopOpacity="0.62" />
            <stop offset="100%" stopColor="#F58D6B" stopOpacity="0" />
          </radialGradient>

          <radialGradient id="eyeIrisGrad" cx="42%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#86B93B" />
            <stop offset="65%" stopColor="#4E7B1C" />
            <stop offset="100%" stopColor="#2F4E10" />
          </radialGradient>

          <linearGradient id="stethMetalGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F3F4F6" />
            <stop offset="55%" stopColor="#9CA3AF" />
            <stop offset="100%" stopColor="#4B5563" />
          </linearGradient>

          <linearGradient id="wifiGlowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#A5F3FC" />
            <stop offset="100%" stopColor="#34D399" />
          </linearGradient>
        </defs>

        {/* Outer Glow Rim */}
        <circle
          cx="120"
          cy="120"
          r="111"
          fill="none"
          stroke="url(#emblemRimGrad)"
          strokeWidth={mode === 'listening' || mode === 'speaking' ? '4.5' : '3.5'}
          opacity="0.92"
        />

        {/* Clipped Scene Inside Circular Emblem */}
        <g clipPath="url(#daktariEmblemClip)">
          <circle cx="120" cy="120" r="108" fill="url(#emblemBgGrad)" />

          {/* Subtle Radial Sheen */}
          <ellipse cx="105" cy="72" rx="74" ry="52" fill="#D9F99D" opacity="0.12" />

          {/* Sparkling Tech & Botanical Bokeh Dots */}
          <g opacity="0.88">
            <circle cx="48" cy="176" r="2.2" fill="#67E8F9" />
            <circle cx="58" cy="184" r="3" fill="#FDE047" />
            <circle cx="72" cy="193" r="2" fill="#A5E663" />
            <circle cx="96" cy="204" r="2.4" fill="#67E8F9" />
            <circle cx="145" cy="203" r="2.3" fill="#FDE047" />
            <circle cx="166" cy="191" r="2.8" fill="#A5E663" />
            <circle cx="184" cy="174" r="2.1" fill="#67E8F9" />
            <circle cx="195" cy="152" r="2.6" fill="#FDE047" />
            <circle cx="187" cy="134" r="2" fill="#A5E663" />
            <circle cx="168" cy="48" r="2.1" fill="#A5E663" />
          </g>

          {/* Twinkling 4-Point Sparkles */}
          <g className="animate-daktari-sparkle" style={{ transformOrigin: '60px 44px' }}>
            <path d="M60 36 L62.2 41.8 L68 44 L62.2 46.2 L60 52 L57.8 46.2 L52 44 L57.8 41.8 Z" fill="#A5E663" />
          </g>
          <g className="animate-daktari-sparkle" style={{ transformOrigin: '180px 140px', animationDelay: '0.9s' }}>
            <path d="M180 132 L182.3 137.7 L188 140 L182.3 142.3 L180 148 L177.7 142.3 L172 140 L177.7 137.7 Z" fill="#FDE047" />
          </g>
          <g className="animate-daktari-sparkle" style={{ transformOrigin: '78px 180px', animationDelay: '1.4s' }}>
            <path d="M78 175 L79.5 178.5 L83 180 L79.5 181.5 L78 185 L76.5 181.5 L73 180 L76.5 178.5 Z" fill="#FDE047" />
          </g>

          {/* Left Top: Glowing WiFi Signal */}
          <g transform="translate(39, 62) rotate(-18)" opacity={mode === 'listening' ? 1 : 0.85}>
            <path
              d="M0 10 C8 2 22 2 30 10"
              fill="none"
              stroke="url(#wifiGlowGrad)"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <path
              d="M5 16 C11 10 19 10 25 16"
              fill="none"
              stroke="url(#wifiGlowGrad)"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <circle cx="15" cy="23" r="2.7" fill="#A5F3FC" />
          </g>

          {/* Left Mid: Floating Sprout in Soil Mound */}
          <g transform="translate(33, 102)">
            <path d="M2 16 Q13 11 24 16 C23 23 19 26 13 26 C7 26 3 23 2 16 Z" fill="#7C4D2B" />
            <path d="M13 15 L13 7" stroke="#65A826" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M13 8 C8 3 2 5 4 10 C7 12 11 11 13 8 Z" fill="#A5E663" />
            <path d="M13 8 C18 2 24 4 22 9 C19 11 15 10 13 8 Z" fill="#82C841" />
          </g>

          {/* Top Right: Mini Soil Sensor Marker */}
          <g transform="translate(166, 46)">
            <path d="M3 20 Q11 16 19 20 C18 25 15 27 11 27 C7 27 4 25 3 20 Z" fill="#7C4D2B" />
            <rect x="9.5" y="10" width="3" height="9" rx="1.2" fill="#D1D5DB" />
            <rect x="4" y="2" width="14" height="10" rx="2.5" fill="#F9FAFB" stroke="#65A826" strokeWidth="1.2" />
            <rect x="7" y="4.5" width="8" height="5" rx="1" fill="#82C841" />
          </g>

          {/* Right Mid: Cute Hovering Green Agri-Drone */}
          <g className="animate-daktari-drone" style={{ transformOrigin: '186px 96px' }}>
            <g transform="translate(166, 82)">
              {/* Arms & Rotors */}
              <path d="M6 10 L14 14 M34 10 L26 14" stroke="#3B5B23" strokeWidth="2.2" strokeLinecap="round" />
              <ellipse cx="6" cy="9" rx="7" ry="1.8" fill="#D1D5DB" opacity="0.9" />
              <ellipse cx="34" cy="9" rx="7" ry="1.8" fill="#D1D5DB" opacity="0.9" />
              {/* Landing Skids */}
              <path d="M13 22 L10 28 L16 28 M27 22 L30 28 L24 28" fill="none" stroke="#374151" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              {/* Drone Body */}
              <rect x="11" y="11" width="18" height="10" rx="5" fill="#82C841" stroke="#3C6A22" strokeWidth="1.2" />
              <circle cx="17" cy="15.5" r="1.1" fill="#182414" />
              <circle cx="23" cy="15.5" r="1.1" fill="#182414" />
              <path d="M18 18 Q20 19.8 22 18" fill="none" stroke="#182414" strokeWidth="1" strokeLinecap="round" />
              {/* Gimbal Camera */}
              <circle cx="20" cy="24" r="3.4" fill="#374151" />
              <circle cx="20" cy="24" r="1.6" fill="#67E8F9" />
            </g>
          </g>

          {/* ==================== ANIMATED LEAF DOCTOR CHARACTER ==================== */}
          <g className={bodyAnimClass} style={{ transformOrigin: '120px 194px' }}>
            {/* Brown Leaf Stem at Base */}
            <path
              d="M117 183 C117 192 115 198 112 203 C116 205 121 203 123 197 C124 191 124 185 124 183 Z"
              fill="#5D7E21"
              stroke="#3B5E12"
              strokeWidth="1.2"
            />

            {/* LEFT ARM (Waving / Presenting Palm — Animated!) */}
            <g className={leftHandAnimClass} style={{ transformOrigin: '82px 146px' }}>
              {/* Upper + Forearm */}
              <path
                d="M84 147 C72 152 63 149 58 136 C56 131 54 126 52 123"
                fill="none"
                stroke="#3E7316"
                strokeWidth="9.5"
                strokeLinecap="round"
              />
              <path
                d="M84 147 C72 152 63 149 58 136 C56 131 54 126 52 123"
                fill="none"
                stroke="url(#leafArmGrad)"
                strokeWidth="7.2"
                strokeLinecap="round"
              />
              {/* Cute Expressive Left Hand */}
              <g transform="translate(46, 114)">
                <ellipse cx="7" cy="9" rx="6" ry="5" fill="#82C841" stroke="#427618" strokeWidth="1" />
                {/* Thumb & Fingers */}
                <path
                  d="M12 7 C15 4 17 6 14 10 M3 7 C0 4 2 1 5 5 M6 5 C5 1 8 0 9 5 M9 6 C10 1 13 2 11 7"
                  fill="#94D84E"
                  stroke="#427618"
                  strokeWidth="1.1"
                  strokeLinecap="round"
                />
              </g>
            </g>

            {/* RIGHT ARM (Hip / Gesturing Hand — Animated!) */}
            <g className={rightHandAnimClass} style={{ transformOrigin: '158px 146px' }}>
              <path
                d="M156 146 C173 144 179 156 168 168 C164 172 159 172 156 170"
                fill="none"
                stroke="#3E7316"
                strokeWidth="9.5"
                strokeLinecap="round"
              />
              <path
                d="M156 146 C173 144 179 156 168 168 C164 172 159 172 156 170"
                fill="none"
                stroke="url(#leafArmGrad)"
                strokeWidth="7.2"
                strokeLinecap="round"
              />
              {/* Right Hand */}
              <circle cx="156" cy="170" r="5" fill="#82C841" stroke="#427618" strokeWidth="1.1" />
              <path
                d="M153 168 C150 167 150 171 154 172"
                fill="#94D84E"
                stroke="#427618"
                strokeWidth="1"
                strokeLinecap="round"
              />
            </g>

            {/* Leaf Body Silhouette */}
            <path
              d="M120 43 C149 61 171 95 169 131 C167 162 146 183 120 186 C94 183 73 162 71 131 C69 95 91 61 120 43 Z"
              fill="url(#leafBodyGrad)"
              stroke="#3A6D17"
              strokeWidth="1.8"
            />

            {/* Soft 3D Specular Sheen on Upper Left Leaf */}
            <path
              d="M95 70 C81 90 77 114 82 135 C84 114 91 91 107 72 Z"
              fill="#D9F99D"
              opacity="0.28"
            />

            {/* Leaf Central Rib & Diagonal Veins */}
            <g stroke="#3F7419" strokeLinecap="round" opacity="0.45">
              <path d="M120 58 L120 184" strokeWidth="2.4" />
              <path d="M120 82 Q103 75 91 69" fill="none" strokeWidth="1.6" />
              <path d="M120 82 Q137 75 149 69" fill="none" strokeWidth="1.6" />
              <path d="M120 144 Q97 137 80 123" fill="none" strokeWidth="1.6" />
              <path d="M120 144 Q143 137 160 123" fill="none" strokeWidth="1.6" />
              <path d="M120 165 Q102 159 88 148" fill="none" strokeWidth="1.5" />
              <path d="M120 165 Q138 159 152 148" fill="none" strokeWidth="1.5" />
            </g>

            {/* Safari Pith Helmet Brim Cast Shadow */}
            <path
              d="M84 62 Q120 73 156 62 Q138 69 120 69 Q102 69 84 62 Z"
              fill="#1E3410"
              opacity="0.28"
            />

            {/* Safari / Explorer Pith Helmet */}
            <g>
              {/* Helmet Top Dome */}
              <path
                d="M87 56 C87 35 101 25 120 25 C139 25 153 35 153 56 Z"
                fill="url(#hatDomeGrad)"
                stroke="#6E4E2D"
                strokeWidth="1.4"
              />
              {/* Top Knob */}
              <ellipse cx="120" cy="24.5" rx="4.5" ry="2.6" fill="#C9A270" stroke="#6E4E2D" strokeWidth="1.1" />
              {/* Center Seam Highlight */}
              <path d="M120 27 L120 50" stroke="#E9CCA2" strokeWidth="1.4" opacity="0.45" strokeLinecap="round" />
              {/* Dark Brown Band */}
              <path
                d="M86 52 Q120 59 154 52 L154 57 Q120 64 86 57 Z"
                fill="#523A24"
              />
              {/* Sweeping Front Brim */}
              <path
                d="M74 59 Q120 70 166 59 Q158 52 153 53 Q120 61 87 53 Q82 52 74 59 Z"
                fill="url(#hatBrimGrad)"
                stroke="#6E4E2D"
                strokeWidth="1.3"
              />
            </g>

            {/* ==================== EXPRESSIVE FACE ==================== */}
            {/* Rosy Cheeks */}
            <ellipse cx="86" cy="120" rx="10" ry="6.5" fill="url(#cheekBlushGrad)" />
            <ellipse cx="154" cy="120" rx="10" ry="6.5" fill="url(#cheekBlushGrad)" />

            {/* Eyebrows (Subtle Emotional Tilt by State) */}
            <g transform={`translate(0, ${browOffsetY})`}>
              <path
                d={
                  mode === 'generating'
                    ? 'M90 87 Q101 82 111 87'
                    : 'M90 86 Q101 79 112 85'
                }
                fill="none"
                stroke="#254412"
                strokeWidth="4.2"
                strokeLinecap="round"
              />
              <path
                d={
                  mode === 'generating'
                    ? 'M129 87 Q139 82 150 87'
                    : 'M128 85 Q139 79 150 86'
                }
                fill="none"
                stroke="#254412"
                strokeWidth="4.2"
                strokeLinecap="round"
              />
            </g>

            {/* Blinking Expressive Eyes */}
            <g className="animate-daktari-blink" style={{ transformOrigin: '120px 103px' }}>
              {/* Left Eye */}
              <ellipse cx="102" cy="103" rx="11.5" ry="13.2" fill="#FFFFFF" stroke="#2D5115" strokeWidth="1.4" />
              <circle cx={mode === 'generating' ? 104 : 103} cy={mode === 'generating' ? 101 : 104} r="7.2" fill="url(#eyeIrisGrad)" />
              <circle cx={mode === 'generating' ? 104 : 103} cy={mode === 'generating' ? 101 : 104} r="4.2" fill="#131B0E" />
              <circle cx={mode === 'generating' ? 101.5 : 100.5} cy={mode === 'generating' ? 98.5 : 101} r="2.3" fill="#FFFFFF" />
              <circle cx="106" cy="107" r="1" fill="#FFFFFF" opacity="0.8" />

              {/* Right Eye */}
              <ellipse cx="138" cy="103" rx="11.5" ry="13.2" fill="#FFFFFF" stroke="#2D5115" strokeWidth="1.4" />
              <circle cx={mode === 'generating' ? 140 : 137} cy={mode === 'generating' ? 101 : 104} r="7.2" fill="url(#eyeIrisGrad)" />
              <circle cx={mode === 'generating' ? 140 : 137} cy={mode === 'generating' ? 101 : 104} r="4.2" fill="#131B0E" />
              <circle cx={mode === 'generating' ? 137.5 : 134.5} cy={mode === 'generating' ? 98.5 : 101} r="2.3" fill="#FFFFFF" />
              <circle cx="140" cy="107" r="1" fill="#FFFFFF" opacity="0.8" />
            </g>

            {/* Articulated Animated Mouth */}
            <g>
              {mode === 'speaking' ? (
                mouthFrame === 0 ? (
                  /* Frame 0: Brief Closed Consonant Smile */
                  <path
                    d="M106 127 Q120 135 134 127"
                    fill="none"
                    stroke="#243D12"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                  />
                ) : mouthFrame === 1 ? (
                  /* Frame 1: Slightly Parted Smile */
                  <g>
                    <path
                      d="M105 125 Q120 128 135 125 Q132 135 120 135 Q108 135 105 125 Z"
                      fill="#421216"
                      stroke="#243D12"
                      strokeWidth="1.5"
                    />
                    <path d="M108 126 Q120 128.5 132 126 L130 129 Q120 130 110 129 Z" fill="#FFFFFF" />
                  </g>
                ) : mouthFrame === 2 ? (
                  /* Frame 2: Medium Open Conversational Mouth */
                  <g>
                    <path
                      d="M104 124 Q120 127 136 124 Q134 139 120 139 Q106 139 104 124 Z"
                      fill="#421216"
                      stroke="#243D12"
                      strokeWidth="1.6"
                    />
                    <path d="M107 125 Q120 127.5 133 125 L131 129.2 Q120 130.5 109 129.2 Z" fill="#FFFFFF" />
                    <ellipse cx="120" cy="136.5" rx="7.5" ry="2.8" fill="#E87283" />
                  </g>
                ) : (
                  /* Frame 3: Wide Expressive Vowel / Smile */
                  <g>
                    <path
                      d="M102 123 Q120 126.5 138 123 Q136 143 120 143 Q104 143 102 123 Z"
                      fill="#3B0D11"
                      stroke="#243D12"
                      strokeWidth="1.6"
                    />
                    <path d="M106 124.2 Q120 127 134 124.2 L132 129.5 Q120 131 108 129.5 Z" fill="#FFFFFF" />
                    <ellipse cx="120" cy="139" rx="9" ry="3.8" fill="#EB7B8C" />
                  </g>
                )
              ) : mode === 'listening' ? (
                /* Attentive Slightly Parted Listening Smile */
                <g>
                  <path
                    d="M106 125 Q120 128 134 125 Q131 136 120 136 Q109 136 106 125 Z"
                    fill="#471317"
                    stroke="#243D12"
                    strokeWidth="1.5"
                  />
                  <path d="M109 126 Q120 128 131 126 L129.5 129 Q120 130 110.5 129 Z" fill="#FFFFFF" />
                  <ellipse cx="120" cy="134" rx="6" ry="2" fill="#E87283" />
                </g>
              ) : mode === 'generating' ? (
                /* Thoughtful Thinking Grin While Nodding */
                <path
                  d="M108 129 Q120 134 133 128"
                  fill="none"
                  stroke="#243D12"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
              ) : (
                /* Resting / Waiting Warm Cheerful Smile */
                <g>
                  <path
                    d="M104 124 Q120 127 136 124 Q133 138 120 138 Q107 138 104 124 Z"
                    fill="#421216"
                    stroke="#243D12"
                    strokeWidth="1.5"
                  />
                  <path d="M107 125 Q120 127.5 133 125 L131 129 Q120 130 109 129 Z" fill="#FFFFFF" />
                  <ellipse cx="120" cy="135.5" rx="7.5" ry="2.4" fill="#E87283" />
                </g>
              )}
            </g>

            {/* Headset Earcup & Boom Microphone */}
            <g>
              {/* Headband Arch behind right ear */}
              <path
                d="M161 78 C168 85 170 95 168 104"
                fill="none"
                stroke="#2D352B"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              {/* Ear Pad */}
              <rect x="160" y="97" width="11" height="19" rx="5.5" fill="#2A3129" stroke="#111827" strokeWidth="1.2" />
              <circle cx="165.5" cy="106.5" r="3" fill="#6B7280" />
              {/* Boom Mic Arm */}
              <path
                d="M164 114 C162 126 151 131 139 132"
                fill="none"
                stroke="#374151"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              {/* Mic Capsule + Active Indicator */}
              <rect x="133" y="129.5" width="9" height="5.5" rx="2.7" fill="#1F2937" />
              <circle
                cx="135.5"
                cy="132.2"
                r="1.4"
                fill={
                  mode === 'listening'
                    ? '#4ADE80'
                    : mode === 'speaking'
                      ? '#A5E663'
                      : mode === 'generating'
                        ? '#FACC15'
                        : '#9CA3AF'
                }
              />
            </g>

            {/* Draped Stethoscope */}
            <g>
              {/* Main Tubing Around Shoulders */}
              <path
                d="M76 123 C73 144 86 164 103 170 C108 172 114 166 115 161"
                fill="none"
                stroke="#283026"
                strokeWidth="4.4"
                strokeLinecap="round"
              />
              <path
                d="M162 124 C165 144 156 162 145 163"
                fill="none"
                stroke="#283026"
                strokeWidth="4.4"
                strokeLinecap="round"
              />
              {/* Metal Y-Earpiece Tips on Left */}
              <path
                d="M111 163 L106 169 M116 163 L118 170"
                stroke="#9CA3AF"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <circle cx="105" cy="170" r="2" fill="#1F2937" />
              <circle cx="118.5" cy="171" r="2" fill="#1F2937" />
              {/* Shiny Chestpiece Diaphragm on Lower Right */}
              <circle cx="145" cy="161" r="9.5" fill="url(#stethMetalGrad)" stroke="#374151" strokeWidth="1.2" />
              <circle cx="145" cy="161" r="6" fill="#E5E7EB" stroke="#6B7280" strokeWidth="1" />
              <circle cx="145" cy="161" r="2.2" fill="#4B5563" />
            </g>
          </g>
        </g>
      </svg>
    </button>
  );
};
