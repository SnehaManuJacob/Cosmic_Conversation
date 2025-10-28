import { Link, useLocation } from "react-router-dom";

export default function Navbar() {
  const location = useLocation();

  const links = [
    { to: "/stars", label: "⭐ The Light We See" },
    { to: "/waves", label: "🌊 The Waves We Hear" },
    { to: "/worlds", label: "🪐 The Worlds We Dream Of" },
  ];

  return (
    <nav className="bg-neutral-900 border-b border-neutral-800 px-4 py-3 flex items-center justify-between">
      <h1 className="text-lg font-semibold text-white tracking-wide">
        Cosmic Conversations
      </h1>
      <ul className="flex gap-4">
        {links.map(({ to, label }) => (
          <li key={to}>
            <Link
              to={to}
              className={`text-sm md:text-base ${
                location.pathname === to
                  ? "text-indigo-400 font-medium"
                  : "text-neutral-300 hover:text-white"
              }`}
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
