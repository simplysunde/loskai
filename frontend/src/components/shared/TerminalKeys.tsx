import { useEffect, useRef, type ReactNode } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";

import type { TouchKey } from "../../lib/terminalKeys";

const HOLD = 400; // ms held before an arrow repeats
const REPEAT = 80; // ms between repeats

const KEYS: { key: TouchKey; name: string; face: ReactNode; repeats?: boolean }[] = [
  { key: "left", name: "Left", face: <ArrowLeft className="h-4 w-4" />, repeats: true },
  { key: "down", name: "Down", face: <ArrowDown className="h-4 w-4" />, repeats: true },
  { key: "up", name: "Up", face: <ArrowUp className="h-4 w-4" />, repeats: true },
  { key: "right", name: "Right", face: <ArrowRight className="h-4 w-4" />, repeats: true },
  { key: "esc", name: "Esc", face: "Esc" },
  { key: "tab", name: "Tab", face: "Tab" },
  { key: "ctrl", name: "Ctrl", face: "Ctrl" },
];

// The keys a phone's keyboard lacks, above a terminal — on a touch screen only. Pressing one
// leaves the focus where it is, so the phone's keyboard neither opens nor closes. Ctrl is lit
// (`ctrl`) until the key it is for.
export function TerminalKeys({ ctrl, onKey }: { ctrl: boolean; onKey: (key: TouchKey) => void }) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Held long enough to repeat: letting go isn't one press more.
  const repeated = useRef(false);
  const latest = useRef(onKey);
  latest.current = onKey;

  const release = () => clearTimeout(timer.current);
  useEffect(() => release, []);
  const hold = (key: TouchKey) => {
    release();
    repeated.current = false;
    const again = () => {
      repeated.current = true;
      latest.current(key);
      timer.current = setTimeout(again, REPEAT);
    };
    timer.current = setTimeout(again, HOLD);
  };

  return (
    <div className="hidden gap-1 pointer-coarse:flex">
      {KEYS.map(({ key, name, face, repeats }) => (
        <button
          key={key}
          type="button"
          aria-label={name}
          aria-pressed={key === "ctrl" ? ctrl : undefined}
          onMouseDown={(e) => e.preventDefault()}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={() => (repeats ? hold(key) : (repeated.current = false))}
          onPointerUp={release}
          onPointerCancel={release}
          onPointerLeave={release}
          onClick={() => {
            if (!repeated.current) onKey(key);
            repeated.current = false;
          }}
          className={`flex h-9 min-w-8 touch-none items-center justify-center rounded-md border px-1.5 text-xs select-none ${
            key === "ctrl" && ctrl
              ? "border-teal-600 bg-teal-600 text-white"
              : "border-slate-700 text-slate-300 active:bg-slate-700"
          }`}
        >
          {face}
        </button>
      ))}
    </div>
  );
}
