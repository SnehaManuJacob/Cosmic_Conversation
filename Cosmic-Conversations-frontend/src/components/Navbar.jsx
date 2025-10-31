import { Link, useLocation } from "react-router-dom";
import React, { useState } from "react";

export default function Navbar() {
  const location = useLocation();
  const [open, setOpen] = useState(false); // tablet/mobile toggle

  const links = [
    { to: "/stars", label: "The Light We See" },
    { to: "/waves", label: "The Waves We Hear" },
    { to: "/worlds", label: "The Worlds We Dream Of" },
  ];

  const baseLink =
    "px-3 py-2 rounded-md transition-colors duration-150 text-sm md:text-base";
  const active = "text-indigo-300 bg-neutral-800";
  const idle = "text-neutral-300 hover:text-white hover:bg-neutral-800/60";

  return (
    <nav className="bg-neutral-900/95 backdrop-blur border-b border-neutral-800">
      {/* constrain width to match page content */}
      <div className="max-w-6xl mx-auto px-4 md:px-6">
        {/* top row */}
        <div className="flex items-center justify-between py-3 md:py-4">
          <h1 className="text-lg md:text-xl font-semibold text-white tracking-wide">
            Cosmic Conversations
          </h1>

          {/* tablet/mobile toggle */}
          <button
            className="md:hidden inline-flex items-center justify-center p-2 rounded-md text-neutral-300 hover:text-white hover:bg-neutral-800 focus:outline-none"
            aria-label="Toggle navigation"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {/* simple hamburger / close */}
            <span className={`block w-5 h-0.5 bg-current transition-all ${open ? "rotate-45 translate-y-1" : ""}`} />
            <span className={`block w-5 h-0.5 bg-current my-1 transition-opacity ${open ? "opacity-0" : "opacity-100"}`} />
            <span className={`block w-5 h-0.5 bg-current transition-all ${open ? "-rotate-45 -translate-y-1" : ""}`} />
          </button>

          {/* desktop links */}
          <ul className="hidden md:flex items-center gap-6">
            {links.map(({ to, label }) => (
              <li key={to}>
                <Link
                  to={to}
                  className={`${baseLink} ${
                    location.pathname === to ? active : idle
                  }`}
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        {/* tablet/mobile panel */}
        {open && (
          <div className="md:hidden pb-3 border-t border-neutral-800">
            <ul className="flex flex-col gap-3 pt-3">
              {links.map(({ to, label }) => (
                <li key={to}>
                  <Link
                    to={to}
                    onClick={() => setOpen(false)}
                    className={`${baseLink} block ${
                      location.pathname === to ? active : idle
                    }`}
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </nav>
  );
}
