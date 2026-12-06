import React, { useCallback, useEffect, useRef, useState } from 'react';

function WaterGlassArt({ celebrating, exiting }) {
  return (
    <div className={`little-wave__art${celebrating ? ' little-wave__art--splash' : ''}${exiting ? ' little-wave__art--exit' : ''}`} aria-hidden="true">
      <span className="little-wave__sparkle little-wave__sparkle--one" />
      <span className="little-wave__sparkle little-wave__sparkle--two" />
      <span className="little-wave__float-drop little-wave__float-drop--one" />
      <span className="little-wave__float-drop little-wave__float-drop--two" />
      <svg className="little-wave__glass" viewBox="0 0 100 120" fill="none">
        <defs>
          <linearGradient id="little-wave-water" x1="30" y1="50" x2="70" y2="100" gradientUnits="userSpaceOnUse">
            <stop stopColor="#9CEBFA" />
            <stop offset="1" stopColor="#36A9DF" />
          </linearGradient>
          <linearGradient id="little-wave-glass" x1="23" y1="22" x2="78" y2="93" gradientUnits="userSpaceOnUse">
            <stop stopColor="white" stopOpacity=".76" />
            <stop offset=".46" stopColor="#D8F7FF" stopOpacity=".16" />
            <stop offset="1" stopColor="#70C8E8" stopOpacity=".48" />
          </linearGradient>
          <clipPath id="little-wave-interior">
            <path d="M29 29 35 98c.2 2.8 2.4 4.8 5.2 4.8h19.6c2.8 0 5-2 5.2-4.8L71 29H29Z" />
          </clipPath>
        </defs>
        <ellipse cx="50" cy="27" rx="25" ry="7" fill="#F8FEFF" fillOpacity=".52" stroke="white" strokeOpacity=".92" strokeWidth="2" />
        <g clipPath="url(#little-wave-interior)">
          <path className="little-wave__water-level" d="M25 67c8-5 15 4 25 0s17-3 25 1v42H25V67Z" fill="url(#little-wave-water)" fillOpacity=".9" />
          <path className="little-wave__ripple" d="M26 67c8-5 15 4 25 0s17-3 25 1" stroke="#E8FDFF" strokeOpacity=".95" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M30 74c10-4 18 2 28 0" stroke="white" strokeOpacity=".38" strokeWidth="1.5" strokeLinecap="round" />
        </g>
        <path d="M25 28 31 98c.5 5.1 3.5 8 8.6 8h20.8c5.1 0 8.1-2.9 8.6-8l6-70" fill="url(#little-wave-glass)" stroke="#FFFFFF" strokeOpacity=".9" strokeWidth="2.6" />
        <path d="M31 34 36 88" stroke="white" strokeOpacity=".82" strokeWidth="3" strokeLinecap="round" />
        <path d="M68 39 64 72" stroke="#B8F3FF" strokeOpacity=".8" strokeWidth="2" strokeLinecap="round" />
        <path d="M40 108c6 2 14 2 20 0" stroke="#C9F6FF" strokeOpacity=".88" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <span className="little-wave__exit-drop" />
      <span className="little-wave__bubble little-wave__bubble--one" />
      <span className="little-wave__bubble little-wave__bubble--two" />
      <span className="little-wave__bubble little-wave__bubble--three" />
      {celebrating && (
        <span className="little-wave__splash" aria-hidden="true">
          <i /><i /><i /><i /><i />
        </span>
      )}
    </div>
  );
}

export default function TheLittleWaveReminder({ onDrinkWater, onClose }) {
  const [phase, setPhase] = useState('entering');
  const [hasDrunk, setHasDrunk] = useState(false);
  const autoDismissTimer = useRef(null);
  const exitTimer = useRef(null);
  const closing = useRef(false);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const close = useCallback(reason => {
    if (closing.current) return;
    closing.current = true;
    window.clearTimeout(autoDismissTimer.current);
    setPhase('exiting');
    exitTimer.current = window.setTimeout(() => onCloseRef.current(reason), 650);
  }, []);

  useEffect(() => {
    autoDismissTimer.current = window.setTimeout(() => close('timeout'), 8000);
    return () => {
      window.clearTimeout(autoDismissTimer.current);
      window.clearTimeout(exitTimer.current);
    };
  }, [close]);

  const handleDrinkWater = () => {
    if (closing.current || hasDrunk) return;
    window.clearTimeout(autoDismissTimer.current);
    onDrinkWater();
    setHasDrunk(true);
    setPhase('celebrating');
    exitTimer.current = window.setTimeout(() => close('drank'), 900);
  };

  const exiting = phase === 'exiting';
  return (
    <div className="little-wave__position">
      <section
        className={`little-wave__notice${exiting ? ' little-wave__notice--exit' : ''}`}
        role="status"
        aria-live="polite"
        aria-label="The Little Wave hydration reminder"
      >
        <WaterGlassArt celebrating={hasDrunk} exiting={exiting} />
        <div className="little-wave__copy">
          <span className="little-wave__eyebrow">The Little Wave · Your Hydration Buddy</span>
          <h2 className="little-wave__title">{hasDrunk ? 'Great! Stay refreshed! 💧' : 'Hey, Water Time! 💧'}</h2>
          {!hasDrunk && (
            <>
              <p className="little-wave__subtitle">Your little wave is here to remind you!</p>
              <p className="little-wave__mantra">Pause. Sip. Refresh. Repeat.</p>
            </>
          )}
          <div className="little-wave__actions">
            <button type="button" className="little-wave__drink" onClick={handleDrinkWater} disabled={hasDrunk || exiting}>
              I've Drank Water
            </button>
            <button type="button" className="little-wave__snooze" onClick={() => close('snooze')} disabled={hasDrunk || exiting}>
              Remind Me Later
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
