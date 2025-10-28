export default function ControlBar({ children }) {
  return (
    <div className="bg-neutral-900 rounded-2xl p-3 mb-4 flex flex-wrap gap-3 items-center">
      {children}
    </div>
  );
}