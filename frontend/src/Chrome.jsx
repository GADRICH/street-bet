import { useEffect, useRef, useState } from "react";
import Icon from "./Icon.jsx";
import { setSound, soundOn } from "./sound.js";

export const AUTHOR = {
  name: "Richard Ozoeze",
  site: "https://www.richieoz.space",
  github: "https://github.com/GADRICH",
  linkedin: "https://www.linkedin.com/in/richard-ozoeze",
};

export const Logo = () => (
  <div className="logo-mark">
    <span className="mark">5</span>
    <span>Street Bet</span>
  </div>
);

export function Credit() {
  return (
    <span className="credit">
      Built by{" "}
      <a href={AUTHOR.site} target="_blank" rel="author noopener">
        {AUTHOR.name}
      </a>{" "}
      ·{" "}
      <a href={AUTHOR.github} target="_blank" rel="noopener noreferrer">
        GitHub
      </a>{" "}
      ·{" "}
      <a href={AUTHOR.linkedin} target="_blank" rel="noopener noreferrer">
        LinkedIn
      </a>
    </span>
  );
}

export const rankTitle = (r) =>
  r < 1000
    ? "Roadside Guesser"
    : r < 1060
      ? "Area Gambler"
      : r < 1150
        ? "Table Shark"
        : r < 1300
          ? "Big Boy"
          : "Oga at the Top";

export function ThemeToggle({ theme, onToggle }) {
  const to = theme === "dark" ? "light" : "dark";
  return (
    <button
      className="icon"
      onClick={onToggle}
      aria-label={`Switch to ${to} mode`}
      title={`Switch to ${to} mode`}
    >
      <Icon name={theme === "dark" ? "sun" : "moon"} />
    </button>
  );
}

export function SoundToggle() {
  const [on, setOn] = useState(soundOn());
  return (
    <button
      className="icon"
      aria-pressed={on}
      aria-label="Sound effects"
      title={on ? "Sound on" : "Sound off"}
      onClick={() => {
        setSound(!on);
        setOn(!on);
      }}
    >
      <Icon name={on ? "soundOn" : "soundOff"} />
    </button>
  );
}

export function UserMenu({ user, onLogout, onUpgrade, onPassword }) {
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => {
      if (
        e.type === "keydown"
          ? e.key === "Escape"
          : ref.current && !ref.current.contains(e.target)
      )
        setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <div className="usermenu" ref={ref}>
      <button
        className="avatar-btn"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label="Account menu"
      >
        {user.username[0].toUpperCase()}
      </button>
      {open && (
        <div className="pop" role="menu">
          <b>{user.username}</b>
          <small>
            {user.is_guest ? "Guest account" : rankTitle(user.rating)}
          </small>
          <dl>
            <div>
              <dt>Rating</dt>
              <dd>{user.rating}</dd>
            </div>
            <div>
              <dt>Matches won</dt>
              <dd>
                {user.wins} of {user.matches}
              </dd>
            </div>
            <div>
              <dt>Best win streak</dt>
              <dd>{user.best_streak}</dd>
            </div>
          </dl>
          {Boolean(user.is_guest) && (
            <button
              className="primary small-btn"
              onClick={() => {
                setOpen(false);
                onUpgrade();
              }}
            >
              Save my progress
            </button>
          )}
          {user.is_admin && (
            <a className="btn" href="/admin">
              Admin dashboard
            </a>
          )}
          {!user.is_guest && (
            <button
              className="btn"
              onClick={() => {
                setOpen(false);
                onPassword();
              }}
            >
              Change password
            </button>
          )}
          {user.is_guest && !sure ? (
            <button className="logout" onClick={() => setSure(true)}>
              Leave
            </button>
          ) : (
            <button className="logout" onClick={onLogout}>
              {user.is_guest ? "Leave and lose this guest account" : "Log out"}
            </button>
          )}
          <div className="about">
            <Credit />
            <br />
            <a href="/privacy.html">Privacy</a>
          </div>
        </div>
      )}
    </div>
  );
}
