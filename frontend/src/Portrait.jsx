import Icon from "./Icon.jsx";

// Flat drawn portraits for the three AI rivals. Keys match OPPONENTS in backend/app.py.
const Face = ({ skin, shade }) => (
  <>
    <path d="M41 60h18v18a9 9 0 0 1-18 0z" fill={shade} />
    <ellipse cx="31" cy="47" rx="4" ry="6" fill={shade} /><ellipse cx="69" cy="47" rx="4" ry="6" fill={shade} />
    <path d="M31 38c0-13 8-20 19-20s19 7 19 20v10c0 13-9 22-19 22s-19-9-19-22z" fill={skin} />
  </>
);
const Eyes = () => (
  <g fill="#1d120c"><circle cx="42" cy="46" r="2.3" /><circle cx="58" cy="46" r="2.3" />
    <path d="M37 40q5-3 9 0M54 40q4-3 9 0" fill="none" stroke="#1d120c" strokeWidth="2" strokeLinecap="round" /></g>
);
const Nose = ({ shade }) => <path d="M50 47v6q-3 1-3 3 3 2 6 0" fill="none" stroke={shade} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />;

const ART = {
  mama: (  // Guy Man: the key keeps its old name, see OPPONENTS in backend/app.py
    <>
      <rect width="100" height="100" fill="#bfe6c9" />
      <path d="M14 100c2-18 15-26 36-26s34 8 36 26z" fill="#0b7a48" />
      <path d="M38 75l12 13 12-13 5 5-17 20-17-20z" fill="#f4f8f3" />
      <path d="M50 88v12" stroke="#0a5c38" strokeWidth="2" />
      <Face skin="#8a5636" shade="#6f4228" />
      <path d="M31 40c-2-16 7-24 19-24s21 8 19 24c-3-8-10-12-19-12s-16 4-19 12z" fill="#1d120c" />
      <path d="M38 24q12-5 24 0" fill="none" stroke="#3a2a20" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M31 47c0 14 8 24 19 24s19-10 19-24c-2 7-5 11-8 12-3-3-7-4-11-4s-8 1-11 4c-3-1-6-5-8-12z" fill="#1d120c" />
      <Eyes /><Nose shade="#6f4228" />
      <path d="M42 59q8 7 16 0z" fill="#fff" stroke="#1d120c" strokeWidth="1.5" strokeLinejoin="round" />
    </>
  ),
  area: (
    <>
      <rect width="100" height="100" fill="#a9d8b8" />
      <path d="M12 100c2-18 16-26 38-26s36 8 38 26z" fill="#17352a" />
      <path d="M37 75q13 16 26 0" fill="none" stroke="#e9c35a" strokeWidth="3" />
      <Face skin="#6d432b" shade="#54321f" />
      <path d="M30 35c-1-16 8-23 20-23s21 7 20 23z" fill="#12b76a" />
      <path d="M29 33h42c7 0 13 2 14 6H30z" fill="#0a6b40" />
      <path d="M33 43h15v5a7 7 0 0 1-15 0zM52 43h15v5a7 7 0 0 1-15 0zM47 44h6" fill="#101815" stroke="#101815" strokeWidth="2" strokeLinejoin="round" />
      <path d="M36 45l4 0M55 45l4 0" stroke="#7fae93" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M47 55q3 2 6 0" fill="none" stroke="#54321f" strokeWidth="2" strokeLinecap="round" />
      <path d="M43 62q8 4 14-2" fill="none" stroke="#2a130c" strokeWidth="2.2" strokeLinecap="round" />
    </>
  ),
  chairman: (
    <>
      <rect width="100" height="100" fill="#d3ead9" />
      <path d="M8 100c2-19 18-27 42-27s40 8 42 27z" fill="#f7faf6" />
      <path d="M38 74l12 14 12-14M50 88v12" fill="none" stroke="#0b7a48" strokeWidth="3" strokeLinejoin="round" />
      <path d="M24 82c2 6 2 12 1 18M76 82c-2 6-2 12-1 18" fill="none" stroke="#c3d6c8" strokeWidth="2" />
      <Face skin="#7a4b30" shade="#603822" />
      <path d="M30 33l3-18c9-7 30-7 38 2l-1 16c-10-5-30-5-40 0z" fill="#0a5c38" />
      <path d="M31 28c11-5 28-5 39 0" fill="none" stroke="#e9c35a" strokeWidth="2.5" />
      <Eyes />
      <g fill="none" stroke="#2a2a22" strokeWidth="1.8"><circle cx="42" cy="46" r="6.5" /><circle cx="58" cy="46" r="6.5" /><path d="M48.5 46h3" /></g>
      <Nose shade="#603822" />
      <path d="M41 60q4-4 9-2 5-2 9 2-9 2-18 0z" fill="#cfd4cf" />
      <path d="M45 64h10" stroke="#3a1b10" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
};

export default function Portrait({ who, size = 64 }) {
  if (!ART[who]) return <span className="portrait plain" style={{ width: size, height: size }}><Icon name="user" size={size * 0.55} /></span>;
  return <svg className="portrait" viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">{ART[who]}</svg>;
}
